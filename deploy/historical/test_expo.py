"""Offline regressions. No Docker client, network listener or application needed."""
import io
import json
import runpy
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

gateway = runpy.run_path(str(Path(__file__).with_name('expo.py')))
Handler = gateway['Handler']
HOST = gateway['HOST']


def invoke(line, headers='', body=b'', closing=False, failed=False):
    backend = Mock()
    backend.request.return_value = (200, b'{}')
    if failed:
        backend.request.side_effect = TimeoutError
    server = SimpleNamespace(backend=backend, closing=closing, handle_error=Mock())
    request = Mock()
    request.makefile.return_value = io.BytesIO(
        f'{line} HTTP/1.1\r\nHost: {HOST}\r\n{headers}\r\n'.encode() + body
    )
    Handler(request, ('127.0.0.1', 1), server)
    return server


class GatewayTests(unittest.TestCase):
    def test_reject_before_forwarding(self):
        for path in ('/admin/', '/api/orders/', '/media/a', '/api/health/?next=a',
                     '//api/health/', '/api/%68ealth/', 'http://localhost/api/health/'):
            with self.subTest(path=path):
                invoke('GET ' + path).backend.request.assert_not_called()
        for header in ('Host: localhost', 'Origin: null', 'Referer: x', 'Sec-Fetch-Site: same-site',
                       'X-Forwarded-Host: x', 'Cookie: x', 'Transfer-Encoding: chunked',
                       'Content-Length: 0\r\nContent-Length: 0', 'Content-Length: 1'):
            with self.subTest(header=header):
                invoke('GET /api/health/', header + '\r\n').backend.request.assert_not_called()
        for size, data in [(2, b'{'), (8193, b''), (2, b'[]')]:
            h = f'Content-Length: {size}\r\nContent-Type: application/json\r\n'
            invoke('POST /api/token/', h, data).backend.request.assert_not_called()

    def test_rebuild_and_fence(self):
        server = invoke('GET /api/auth/profile/', 'Authorization: Bearer a.b.c\r\nX-Test: ignored\r\n')
        server.backend.request.assert_called_once_with('GET', '/api/auth/profile/', {
            'Host': HOST, 'Accept': 'application/json', 'Connection': 'close',
            'Authorization': 'Bearer a.b.c',
        }, '')
        invoke('GET /api/health/', closing=True).backend.request.assert_not_called()
        invoke('GET /api/health/', failed=True).handle_error.assert_called_once()

    def test_pinned_target(self):
        backend = gateway['Backend']('unused', 'a'*64, 'cbrun-'+'b'*24,
                                     'cbhist-'+'c'*24, '1'*19, 'd'*64, 'start')
        config = dict(User='10001:999', Env=list(backend.expected),
                      Entrypoint=['python', '-I', '-B', '/stage/runtime.py'],
                      Labels={'com.docker.compose.project': backend.runtime,
                              'com.docker.compose.service': 'backend'})
        host = dict(NetworkMode='none', PortBindings={}, ReadonlyRootfs=True, Privileged=False,
                    CapDrop=['ALL'], LogConfig={'Type': 'none'})
        state = dict(Status='running', Health={'Status': 'healthy'}, StartedAt='start')
        item = dict(Id=backend.cid, Image=gateway['IMAGE'], RestartCount=0, Config=config,
                    HostConfig=host, State=state)
        backend.docker = Mock(side_effect=lambda *args: json.dumps([item]))
        backend.verify()
        for obj, key, bad in [(item, 'Id', 'other'), (item, 'Image', 'other'), (config, 'Env', []),
                              (host, 'NetworkMode', 'bridge'), (state, 'StartedAt', 'restart'),
                              (state, 'Health', {'Status': 'starting'})]:
            old = obj[key]
            obj[key] = bad
            with self.assertRaises(ValueError):
                backend.verify()
            obj[key] = old


if __name__ == '__main__':
    unittest.main()
