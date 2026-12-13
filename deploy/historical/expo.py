"""Opt-in simulator access. Run in the foreground on the sole operator's Mac."""
import json
import re
import signal
import socket
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ADDRESS = ('127.0.0.1', 18080)
HOST = '127.0.0.1:18080'
IMAGE = 'sha256:d7bbd6acbf48bed3d0e8e4808913918be5ea063d77f2cb0b9cbf8819481f25b9'
ROUTES = {
    'GET': {'/api/health/', '/api/auth/profile/', '/api/festivals/', '/api/festivals/today/'},
    'POST': {'/api/token/', '/api/token/refresh/', '/api/auth/logout/'},
}

# Only this fixed program enters the container. Request data travels on stdin.
FORWARD = """
import http.client, json, sys
method, path, headers, body = json.load(sys.stdin)
client = http.client.HTTPConnection('127.0.0.1', 8000, timeout=5)
client.request(method, path, body.encode(), headers)
response = client.getresponse()
data = response.read(1048577)
if len(data) > 1048576 or response.headers.get_content_type() != 'application/json':
    sys.exit(1)
json.loads(data)
sys.stdout.buffer.write(str(response.status).encode() + b'\\n' + data)
"""


def require(condition):
    if not condition:
        raise ValueError


class Backend:
    def __init__(self, config, cid, runtime, candidate, system, pair, started):
        require(re.fullmatch('[0-9a-f]{64}', cid) and re.fullmatch('cbrun-[0-9a-f]{24}', runtime))
        require(re.fullmatch('cbhist-[0-9a-f]{24}', candidate) and re.fullmatch('[1-9][0-9]{18}', system))
        require(re.fullmatch('[0-9a-f]{64}', pair) and started)
        self.cid, self.runtime, self.started = cid, runtime, started
        self.expected = {f'CB_CLUSTER={candidate}', f'CB_SYSTEM={system}', f'CB_PAIR={pair}'}
        home = Path.home()
        self.cli = [str(home / '.docker/bin/docker'), '--config', config,
                    '--host', 'unix://' + str(home / '.docker/run/docker.sock')]

    def docker(self, *arguments, data=b'', timeout=2):
        return subprocess.run(
            [*self.cli, *arguments], input=data, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, env={'PATH': '/usr/bin:/bin', 'LC_ALL': 'C'},
            check=True, timeout=timeout,
        ).stdout

    def verify(self):
        item, = json.loads(self.docker('container', 'inspect', self.cid))
        config, host, state = item['Config'], item['HostConfig'], item['State']
        labels = config['Labels']
        require(item['Id'] == self.cid and item['Image'] == IMAGE and item['RestartCount'] == 0)
        require(labels['com.docker.compose.project'] == self.runtime
                and labels['com.docker.compose.service'] == 'backend')
        require(config['User'] == '10001:999' and sorted(self.expected) == sorted(
                    value for value in config['Env'] if value.startswith('CB_')
                )
                and config['Entrypoint'] == ['python', '-I', '-B', '/stage/runtime.py'])
        require(host['NetworkMode'] == 'none' and not host['PortBindings']
                and host['ReadonlyRootfs'] and not host['Privileged']
                and host['CapDrop'] == ['ALL'] and host['LogConfig']['Type'] == 'none')
        require(state['Status'] == 'running' and state['Health']['Status'] == 'healthy'
                and state['StartedAt'] == self.started)

    def request(self, method, path, headers, body):
        self.verify()
        output = self.docker('exec', '-i', '--user', '10001:999', self.cid,
                             'python', '-I', '-B', '-c', FORWARD, timeout=7,
                             data=json.dumps([method, path, headers, body]).encode())
        status, data = output.split(b'\n', 1)
        require(int(status) in {200, 400, 401, 403, 404, 429})
        return int(status), data


class Gateway(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = False

    def __init__(self, backend):
        self.backend = backend
        self.closing = False
        self.uncertain = threading.Event()
        self.slots = threading.BoundedSemaphore(4)
        super().__init__(ADDRESS, Handler)
        self.timeout = 0.1

    def server_bind(self):
        # The only supported address is numeric. Avoid reverse lookups.
        self.socket.bind(self.server_address)

    def process_request(self, request, address):
        if self.closing or not self.slots.acquire(False):
            self.shutdown_request(request)
            return
        super().process_request(request, address)

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()

    def handle_error(self, request, address):
        self.uncertain.set()
        self.closing = True


class Handler(BaseHTTPRequestHandler):
    timeout = 3

    def log_message(self, *args):
        pass

    def send_error(self, code, message=None, explain=None):
        self.reply(code)

    def handle(self):
        # Even a trickling client must finish its entire input within three seconds.
        def expire():
            try:
                self.connection.shutdown(socket.SHUT_RD)
            except OSError:
                pass

        self.timer = threading.Timer(self.timeout, expire)
        self.timer.start()
        try:
            self.handle_one_request()
        finally:
            self.timer.cancel()

    def prepare(self):
        require(self.requestline == f'{self.command} {self.path} HTTP/1.1')
        require(self.path in ROUTES[self.command])
        h = self.headers
        require(not h.defects and h.get_all('Host') == [HOST])
        names = [key.lower() for key in h]
        require(len(names) == len(set(names)))
        require(not any(name.startswith(('sec-fetch-', 'x-forwarded-', 'proxy-')) for name in names))
        require(not set(names).intersection({
            'origin', 'referer', 'cookie', 'forwarded', 'transfer-encoding', 'expect',
            'upgrade', 'trailer', 'content-encoding',
        }))
        require(re.fullmatch('0|[1-9][0-9]{0,4}', h.get('Content-Length', '0')))
        size = int(h.get('Content-Length', '0'))
        headers = {'Host': HOST, 'Accept': 'application/json', 'Connection': 'close'}
        if 'Authorization' in h:
            require(re.fullmatch(r'Bearer [a-zA-Z0-9_.-]{1,4096}', h['Authorization']))
            headers['Authorization'] = h['Authorization']
        if self.command == 'GET':
            require(size == 0)
            return headers, ''
        require(0 < size <= 8192 and h.get_content_type() == 'application/json')
        headers['Content-Type'] = 'application/json'
        body = self.rfile.read(size)
        require(len(body) == size and isinstance(json.loads(body.decode()), dict))
        return headers, body.decode()

    def reply(self, status, data=b''):
        self.send_response_only(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        try:
            headers, body = self.prepare()
        except (ValueError, RecursionError, OSError):
            self.reply(400)
            return
        self.timer.cancel()
        if self.server.closing:
            self.reply(503)
            return
        try:
            self.reply(*self.server.backend.request(self.command, self.path, headers, body))
        except Exception:
            # Lost responses and exec timeouts can conceal a committed token rotation.
            self.server.handle_error(self.connection, self.client_address)

    do_POST = do_GET


def main():
    require(len(sys.argv) == 8 and sys.argv[1] == 'open-local')
    with tempfile.TemporaryDirectory() as config:
        backend = Backend(config, *sys.argv[2:])
        backend.verify()
        with Gateway(backend) as server:
            def close(signum, frame):
                server.closing = True

            for sig in (signal.SIGTERM, signal.SIGINT):
                signal.signal(sig, close)
            print('Simulator gateway ready', flush=True)
            while not server.closing:
                server.handle_request()
        require(not server.uncertain.is_set())


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.exit('Gateway closed or refused. Keep ingress closed and reconcile before retry.')
