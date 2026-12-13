"""Offline and live-consumer checks for the nine-field O3 custody event format.

No Docker access. The caller owns admission, command intents, continuous sampling,
durable event collection, post-stop inspection and independent inventory checks.
"""
import re
import signal
import time


class Refusal(RuntimeError):
    pass


def require(ok, reason):
    if not ok:
        raise Refusal(reason)


def full_id(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value)


TERMINALS = {
    'run': {'destroy'}, 'create': {'create'}, 'start': {'start'},
    'exec': {'exec_die'}, 'stop': {'stop', 'die'}, 'remove': {'destroy'},
    'volume': {'create'}, 'drop': {'destroy'}, 'read': set(),
}


class Monitor:
    """One fresh interval. Only a fully validated batch advances the cursor."""

    def __init__(self, none_id, *, protected_ids, protected_names, protected_volumes):
        require(full_id(none_id), 'invalid none network')
        self.none_id = none_id
        self.ids = set(protected_ids)
        self.names = set(protected_names)
        self.volume_names = set(protected_volumes)
        self.volumes = set()
        self.containers = {}
        self.execs = set()
        self.cursor = 0
        self.failed = False
        self.closed = False

    def idle(self, events, live):
        """Check before issuing any intent and at every idle checkpoint."""
        require(not self.failed and not self.closed, 'interval unavailable')
        self.failed = True
        live()
        require(len(events) == self.cursor, 'unsolicited activity')
        self.failed = False

    def finish(self, plan, events, live, write):
        """After one synchronous command, wait for all terminal events, never retry."""
        require(not self.failed and not self.closed, 'interval unavailable')
        self.failed = True
        op = plan['op']
        require(op in TERMINALS, 'unknown operation')
        category = 'volume' if op in ('volume', 'drop') else 'container'
        deadline = time.monotonic() + 3
        while True:
            live()
            batch = events[self.cursor:]
            seen = {e[1] for e in batch if e[0] == category}
            if TERMINALS[op] <= seen or time.monotonic() >= deadline:
                break
            time.sleep(.02)
        if batch or op != 'read':
            write('operation', expected=plan, observed=batch)
        cid = self._consume(plan, batch)
        live()
        require(self.cursor + len(batch) == len(events), 'unsolicited activity')
        self.cursor += len(batch)
        self.failed = False
        return cid

    def _consume(self, plan, batch):
        op = plan['op']
        volumes = plan.get('volumes', [])
        require(isinstance(volumes, list) and all(isinstance(v, str) and v for v in volumes)
                and len(set(volumes)) == len(volumes), 'invalid volume plan')
        mounts = set(volumes)
        cid, name = plan.get('cid'), plan.get('name')
        if op in ('create', 'run'):
            actors = [e[2] for e in batch if tuple(e[:2]) == ('container', 'create')]
            require(len(actors) == 1 and full_id(actors[0]) and actors[0] not in self.ids
                    and isinstance(name, str) and name and name not in self.names
                    and cid in (None, actors[0]), 'new container identity')
            cid = actors[0]
        elif op in ('start', 'stop', 'exec', 'remove'):
            state = {'start': 'created', 'stop': 'running', 'exec': 'running', 'remove': 'exited'}
            require(cid in self.containers, 'unowned container')
            owner, attached, status = self.containers[cid]
            require(name == owner and status == state[op], 'container identity or state')
            require(mounts == (attached if op in ('start', 'stop') else set()), 'attachment plan')
        else:
            require(cid is None and name is None, 'unexpected container plan')
            require(len(volumes) == (0 if op == 'read' else 1), 'volume count')

        if op in ('create', 'volume'):
            require(mounts.isdisjoint(self.volume_names), 'protected or reused volume')
        else:
            require(mounts <= self.volumes, 'unowned volume')
        if op == 'drop':
            require(all(mounts.isdisjoint(v) for _, v, _ in self.containers.values()),
                    'volume still referenced')

        xid = self._match(plan, batch, cid, name, volumes)
        if op in ('create', 'run'):
            self.ids.add(cid)
            self.names.add(name)
        if op in ('create', 'volume'):
            self.volume_names.update(mounts)
            self.volumes.update(mounts)
        if op in ('create', 'start', 'stop'):
            status = {'create': 'created', 'start': 'running', 'stop': 'exited'}[op]
            self.containers[cid] = (name, mounts, status)
        elif op == 'exec':
            self.execs.add(xid)
        elif op == 'remove':
            del self.containers[cid]
        elif op == 'drop':
            self.volumes.remove(volumes[0])
        return cid

    def _match(self, plan, batch, cid, name, volumes):
        op = plan['op']
        # Match each event exactly, permitting independent attachment order only
        # within its phase. No sorting of the stream or tolerance for extra events.
        rows = []
        for kind, action, actor, peer, label, code, stamp, xid, sig in batch:
            require(type(stamp) is int and stamp > 0, 'event clock')
            rows.append((kind, action, actor, peer, label, code, xid, sig))

        def container(action, code=None, xid=None, sig=None):
            return ('container', action, cid, None, name, code, xid, sig)

        def volume(action, v):
            peer = cid if action in ('mount', 'unmount') else None
            return ('volume', action, v, peer, None, None, None, None)

        def links(connect):
            net = ('network', 'connect' if connect else 'disconnect', self.none_id,
                   cid, 'none', None, None, None)
            return [net, *(volume('mount' if connect else 'unmount', v) for v in volumes)]

        def phase(expected):
            count = len(expected)
            require(len(rows) >= count and set(rows[:count]) == set(expected),
                    f'{op} attachment mismatch')
            del rows[:count]

        xid = None
        if op == 'create':
            for v in volumes:
                actions = [r for r in rows if r[0] == 'volume' and r[2] == v]
                created = [volume('create', v)]
                require(actions in (created, created + [volume('mount', v), volume('unmount', v)]),
                        'creation volume lifecycle')
            require(all(r[0] == 'volume' and r[2] in volumes for r in rows[:-1]),
                    'unexpected creation event')
            expected = [container('create')]
            rows = rows[-1:]
        elif op == 'run':
            require(type(plan['rc']) is int and 0 <= plan['rc'] < 128, 'invalid client exit')
            require(rows[:2] == [container('create'), container('attach')], 'run attachment')
            del rows[:2]
            phase(links(True))
            require(rows and rows.pop(0) == container('start'), 'run start')
            phase(links(False))
            expected = [container('die', str(plan['rc'])), container('destroy')]
        elif op == 'start':
            phase(links(True))
            expected = [container('start')]
        elif op == 'stop':
            require(plan.get('rc', 0) == 0, 'stop requires exit zero')
            require(rows and rows.pop(0) in (container('kill', sig='2'), container('kill', sig='15')),
                    'missing or unauthorized stop signal')
            phase(links(False))
            expected = [container('die', '0'), container('stop')]
            if rows[:1] == [container('stop')]:
                expected.reverse()
        elif op == 'exec':
            xid = rows[0][6] if rows else None
            require(full_id(xid) and xid not in self.execs, 'exec identity')
            expected = [container('exec_create', xid=xid), container('exec_start', xid=xid),
                        container('exec_die', str(plan['result']), xid)]
        elif op == 'remove':
            expected = [container('destroy')]
        elif op in ('volume', 'drop'):
            expected = [volume('create' if op == 'volume' else 'destroy', volumes[0])]
        else:
            expected = []
        require(rows == expected, f'{op} lifecycle mismatch')

        return xid

    def close(self, *, process, reader, sampler, active, closing, broken, events,
              persisted, inventory_restored, write):
        """Close only the subscriber. write must flush and fsync before returning."""
        errors = {}
        interrupts = []

        def attempt(key, action):
            try:
                return action()
            except (Exception, KeyboardInterrupt, SystemExit) as exc:
                errors[key] = type(exc).__name__  # Never serialize command text.
                if not isinstance(exc, Exception):
                    interrupts.append(exc)
                return None

        before = dict(poll=attempt('poll', process.poll),
                      reader_alive=attempt('reader_before', reader.is_alive),
                      sampler_alive=attempt('sampler_before', sampler.is_alive), broken=broken.is_set(),
                      active=active.is_set(), closing=closing.is_set(), closed=self.closed)
        self.closed = True
        closing.set()
        requested = before['poll'] is None and 'poll' not in errors and not before['closing']
        if requested:
            attempt('terminate', process.terminate)
        active.clear()
        attempt('sampler_join', lambda: sampler.join(2))
        result = attempt('wait', lambda: process.wait(timeout=5))
        attempt('reader_join', lambda: reader.join(3))
        after = dict(returncode=process.returncode, waited=result,
                     reader_alive=attempt('reader_after', reader.is_alive),
                     sampler_alive=attempt('sampler_after', sampler.is_alive), broken=broken.is_set(),
                     active=active.is_set(), closing=closing.is_set())
        count, saved = len(events), len(persisted)
        checks = dict(
            healthy='poll' not in errors and before['poll'] is None
                    and before['reader_alive'] is True and before['sampler_alive'] is True
                    and before['active'] and not before['broken'] and not before['closed'],
            intentional=requested and 'terminate' not in errors and after['closing'],
            operations_ok=not self.failed,
            no_errors=not errors,
            no_fault=not after['broken'],
            signal_exit=result == after['returncode'] == -signal.SIGTERM,
            joined=after['reader_alive'] is False and after['sampler_alive'] is False and not after['active'],
            drained=count == saved == self.cursor,
            cleaned=not self.containers and not self.volumes,
            inventory_restored=inventory_restored is True,
        )
        write('closed', before=before, after=after, requested=requested, errors=errors,
              expected_returncode=-signal.SIGTERM, count=count, persisted=saved,
              cursor=self.cursor, remaining_ids=sorted(self.containers),
              remaining_volumes=sorted(self.volumes), checks=checks)
        if interrupts:
            raise interrupts[0]
        failed = [key for key, ok in checks.items() if not ok]
        require(not failed, 'closure refused: ' + ', '.join(failed))
