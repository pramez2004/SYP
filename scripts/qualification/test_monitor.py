"""Offline synthetic events and subscriber doubles only."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from threading import Event
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from monitor import Monitor, Refusal


CID, NONE, PROTECTED = 'a' * 64, 'b' * 64, 'c' * 64
VOLUMES = ['data', 'socket']
OWNER = dict(cid=CID, name='fixture')
STOP = dict(op='stop', volumes=VOLUMES, **OWNER)


def container(action, code=None, sig=None, cid=CID):
    return ['container', action, cid, None, 'fixture', code, 1, None, sig]


def volume(action, name):
    peer = CID if action in ('mount', 'unmount') else None
    return ['volume', action, name, peer, None, None, 1, None, None]


def network(action):
    return ['network', action, NONE, CID, 'none', None, 1, None, None]


def shutdown(sig='2'):
    return [container('kill', sig=sig), network('disconnect'),
            *(volume('unmount', v) for v in VOLUMES), container('stop'), container('die', '0')]


def fresh():
    return Monitor(NONE, protected_ids=[PROTECTED], protected_names=['original'],
                   protected_volumes=['protected'])


def live():
    pass


def worker():
    thread = Mock()
    thread.is_alive.side_effect = [True, False]
    return thread


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.monitor = fresh()
        self.events = []
        self.records = []
        self.process = Mock(returncode=-15)
        self.process.poll.return_value = None
        self.process.wait.return_value = -15
        self.args = dict(process=self.process, active=Event(), closing=Event(), broken=Event(),
                         reader=worker(), sampler=worker(), inventory_restored=True)
        self.args['active'].set()

    def record(self, kind, **fields):
        self.records.append(dict(kind=kind, **fields))

    def send(self, plan, batch):
        self.events.extend(batch)
        return self.monitor.finish(plan, self.events, live, self.record)

    def start(self):
        self.send(dict(op='create', name='fixture', volumes=VOLUMES),
                  [*(volume('create', v) for v in VOLUMES), container('create')])
        self.send(dict(STOP, op='start'),
                  [network('connect'), *(volume('mount', v) for v in VOLUMES), container('start')])

    def close(self):
        self.args.setdefault('persisted', list(self.events))
        self.monitor.close(events=self.events, write=self.record, **self.args)

    def refused(self, predicate):
        with self.assertRaisesRegex(Refusal, predicate):
            self.close()
        self.assertEqual(self.records[-1]['kind'], 'closed')
        self.assertFalse(self.records[-1]['checks'][predicate])

    def test_r2_order_and_complete_cleanup(self):
        self.start()
        self.assertEqual(self.send(STOP, shutdown()), CID)
        self.send(dict(op='remove', **OWNER), [container('destroy')])
        for v in VOLUMES:
            self.send(dict(op='drop', volumes=[v]), [volume('destroy', v)])
        self.close()
        self.assertTrue(all(self.records[-1]['checks'].values()))
        self.assertEqual(self.records[-1]['cursor'], 16)
        self.process.terminate.assert_called_once_with()

    def test_die_before_stop_and_sigterm(self):
        self.start()
        batch = shutdown('15')
        batch[1:4] = reversed(batch[1:4])
        batch[-2:] = reversed(batch[-2:])
        self.send(STOP, batch)

    def test_delayed_die_is_awaited(self):
        self.start()
        batch = shutdown()
        last = batch.pop()
        with patch('monitor.time.sleep', side_effect=lambda _: self.events.append(last)) as pause:
            self.send(STOP, batch)
        pause.assert_called_once()
        self.assertEqual(self.monitor.cursor, len(self.events))

    def reject_batch(self, batch, plan=STOP):
        self.monitor, self.events = fresh(), []
        self.start()
        cursor = self.monitor.cursor
        with patch('monitor.time.monotonic', side_effect=[0, 4]), self.assertRaises(Refusal):
            self.send(plan, batch)
        self.assertEqual(self.monitor.cursor, cursor)
        self.assertTrue(self.monitor.failed)
        with self.assertRaisesRegex(Refusal, 'interval unavailable'):
            self.send(STOP, shutdown())

    def test_each_missing_or_duplicate_event(self):
        batch = shutdown()
        for i in range(len(batch)):
            with self.subTest(index=i):
                self.reject_batch(batch[:i] + batch[i+1:])
                self.reject_batch(batch[:i+1] + batch[i:])

    def test_foreign_actor_peer_name_or_volume(self):
        for i, field, wrong in [(0, 2, PROTECTED), (1, 2, PROTECTED), (1, 3, PROTECTED),
                                (1, 4, 'bridge'), (2, 2, 'protected'), (3, 3, PROTECTED),
                                (4, 4, 'original'), (5, 2, CID[:12]), (5, 6, False)]:
            with self.subTest(event=i, field=field):
                batch = shutdown()
                batch[i][field] = wrong
                self.reject_batch(batch)
        self.reject_batch(shutdown(), dict(STOP, volumes=['socket']))

    def test_forced_or_unclean_exit(self):
        for sig in ('9', '3', None, 2):
            self.reject_batch(shutdown(sig))
        for code in ('137', '1', '-1', None, False):
            self.reject_batch(shutdown()[:-1] + [container('die', code)])
        self.reject_batch(shutdown()[:-1] + [container('die', '137')], dict(STOP, rc=137))

    def test_unexpected_or_misplaced_activity(self):
        for action in ('restart', 'oom', 'destroy', 'pause', 'exec_start'):
            self.reject_batch(shutdown() + [container(action)])
        batch = shutdown()
        batch[3], batch[4] = batch[4], batch[3]
        self.reject_batch(batch)

    def test_protected_creation_and_replayed_id(self):
        with self.assertRaisesRegex(Refusal, 'identity'):
            self.send(dict(op='create', name='fixture'), [container('create', cid=PROTECTED)])
        self.monitor, self.events = fresh(), []
        with self.assertRaisesRegex(Refusal, 'protected'):
            self.send(dict(op='volume', volumes=['protected']), [volume('create', 'protected')])
        self.monitor, self.events = fresh(), []
        plan = dict(op='run', name='fixture', rc=0)
        batch = [container('create'), container('attach'), network('connect'), container('start'),
                 network('disconnect'), container('die', '0'), container('destroy')]
        self.send(plan, batch)
        with self.assertRaisesRegex(Refusal, 'identity'):
            self.send(plan, batch)

    def test_stopped_is_not_removed(self):
        self.start()
        self.send(STOP, shutdown())
        self.refused('cleaned')
        self.assertEqual(self.records[-1]['remaining_ids'], [CID])
        self.assertEqual(self.records[-1]['remaining_volumes'], VOLUMES)

    def test_incomplete_volume_cleanup(self):
        self.start()
        self.send(STOP, shutdown())
        self.send(dict(op='remove', **OWNER), [container('destroy')])
        self.send(dict(op='drop', volumes=['data']), [volume('destroy', 'data')])
        self.refused('cleaned')
        self.assertEqual(self.records[-1]['remaining_volumes'], ['socket'])

    def test_missing_final_inventory(self):
        self.args['inventory_restored'] = None
        self.refused('inventory_restored')

    def test_late_event_even_if_persisted(self):
        self.events.append(container('restart'))
        self.refused('drained')

    def test_idle_activity_latches_failure(self):
        self.monitor.idle(self.events, live)
        self.events.append(container('start'))
        with self.assertRaisesRegex(Refusal, 'unsolicited'):
            self.monitor.idle(self.events, live)
        self.refused('operations_ok')

    def test_exec_identity_and_result(self):
        self.start()
        plan = dict(op='exec', result=2, **OWNER)
        batch = [container('exec_create'), container('exec_start'), container('exec_die', '2')]
        for row in batch:
            row[7] = 'd' * 64
        self.send(plan, batch)
        with self.assertRaisesRegex(Refusal, 'exec identity'):
            self.send(plan, batch)
        self.reject_batch(batch, dict(plan, result=0))
        batch[-1][7] = 'e' * 64
        self.reject_batch(batch, plan)

    def test_early_drop_or_removal(self):
        self.start()
        self.send(STOP, shutdown())
        with self.assertRaisesRegex(Refusal, 'still referenced'):
            self.send(dict(op='drop', volumes=['data']), [volume('destroy', 'data')])
        self.reject_batch(shutdown(), dict(op='remove', **OWNER))

    def test_missing_destroy(self):
        self.start()
        self.send(STOP, shutdown())
        with patch('monitor.time.monotonic', side_effect=[0, 4]), self.assertRaises(Refusal):
            self.send(dict(op='remove', **OWNER), [])
        self.refused('cleaned')

    def test_failed_persistence(self):
        self.start()
        self.args['persisted'] = self.events[:-1]
        self.refused('drained')

    def test_stream_ended_before_close(self):
        self.process.poll.return_value = -15
        self.refused('healthy')
        self.process.terminate.assert_not_called()
        self.assertFalse(self.records[-1]['checks']['intentional'])

    def test_fault_during_drain(self):
        self.args['reader'].join.side_effect = lambda _: self.args['broken'].set()
        self.refused('no_fault')
        self.assertFalse(self.records[-1]['before']['broken'])
        self.assertTrue(self.records[-1]['after']['broken'])

    def test_sampler_lost_and_reader_stuck(self):
        self.args['sampler'].is_alive.side_effect = [False, False]
        self.args['reader'].is_alive.side_effect = [True, True]
        self.refused('healthy')
        self.assertFalse(self.records[-1]['checks']['joined'])

    def test_interrupt_during_wait(self):
        self.process.wait.side_effect = KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):
            self.close()
        self.assertEqual(self.records[-1]['errors'], {'wait': 'KeyboardInterrupt'})

    def test_timeout_and_signal_failure_are_recorded_without_arguments(self):
        self.process.terminate.side_effect = OSError('sensitive')
        self.process.wait.side_effect = TimeoutError('sensitive')
        self.process.returncode = None
        self.refused('no_errors')
        row = self.records[-1]
        self.assertEqual(row['errors'], {'terminate': 'OSError', 'wait': 'TimeoutError'})
        self.assertNotIn('sensitive', json.dumps(row))
        self.assertFalse(row['checks']['intentional'])

    def test_wrong_status_persisted_before_refusal(self):
        self.process.wait.return_value = self.process.returncode = 0
        with tempfile.TemporaryFile(mode='w+') as audit:
            def write(kind, **row):
                json.dump(dict(kind=kind, **row), audit)
                audit.flush()
                os.fsync(audit.fileno())

            with self.assertRaisesRegex(Refusal, 'signal_exit'):
                self.monitor.close(events=[], persisted=[], write=write, **self.args)
            audit.seek(0)
            row = json.load(audit)
        self.assertEqual(row['after']['returncode'], 0)
        self.assertEqual(row['expected_returncode'], -15)
        self.assertEqual([k for k, ok in row['checks'].items() if not ok], ['signal_exit'])


if __name__ == '__main__':
    unittest.main()
