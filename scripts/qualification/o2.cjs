// O2 offline fixture only. No operational keys, authority, time or custody assertions.
'use strict';
const assert = require('node:assert/strict');
const { createHash, createPublicKey, generateKeyPairSync, sign, verify } = require('node:crypto');
const { readFileSync } = require('node:fs');

const MiB = 2 ** 20;
const docker = 14 * 512 + 1024;
const host = 3 * 448 + 8 * 512 + 6 * 448 + docker + 2 * 2560 + 1024 + 512 + 5120;
assert.equal(host, 28096);
const fits = (available, guest) => available >= host * MiB && guest >= docker * MiB;
assert(fits(29 * 1024 * MiB, docker * MiB));
assert(!fits(host * MiB - 1, docker * MiB));
assert(!fits(host * MiB, docker * MiB - 1));

const bytes = value => Buffer.from(JSON.stringify(value));
const hash = data => createHash('sha256').update(data).digest('hex');
const digest = value => hash(bytes(value));
const scope = {
  run: 'O2-SYNTHETIC-ONLY', exception: 'ADR-002-demo', witness: 'unavailable',
  revision: '1a9bdbc01938a949ded402bd0297960d5da70ba5',
  recorder: hash(readFileSync(__filename)),
  checklist: hash(readFileSync('docs/tasks/CB-INT-002C-O2-operational-prerequisites.md')),
};
const phases = [
  'fence', 'cutoff', 'cold-copy', 'export', 'independent-recovery',
  'candidate-check', 'migration', 'grant', 'enrollment', 'socket',
  'private-start', 'holds-and-callbacks', 'possible-write', 'route',
  'writer', 'recovery-decision', 'recovery-proof', 'reopening-review',
];
// Fixed synthetic signals let the verifier reconstruct every expected field.
// The operator, reviewer and external store below are simulated in one process.
const owner = generateKeyPairSync('ed25519');
const anchor = generateKeyPairSync('ed25519');
const start = Date.UTC(2026, 11, 13);
function checkpoint(i, previous) {
  const operation = phases[i];
  const second = i * 10;
  const authorization = {
    ...scope, operation, previous, sequence: i + 1, role: 'demo-owner',
    decision: 'GO', issued: second, expires: second + 8, resource: 'fixture-A',
  };
  const result = {
    authorization: digest(authorization), operation, monotonic: second + 2,
    utc: new Date(start + (second + 2) * 1000).toISOString(),
    input: digest([previous, operation]), output: digest([operation, 'fixture-result']),
    heartbeat: [second, second + 1, second + 2], exceptions: [], exit: 0,
    remainingSeconds: 7200 - second - 2, holds: ['stock-held', 'initiated-held'],
    unresolvedSyntheticEvents: 0,
  };
  return { authorization, result };
}
function signed(data, key) {
  return { data, signature: sign(null, bytes(data), key.privateKey).toString('base64') };
}
function checkSignature(record, key) {
  assert(verify(null, bytes(record.data), key.publicKey, Buffer.from(record.signature, 'base64')));
}
function record(change = () => {}) {
  const events = [];
  const receipts = [];
  let previous = digest(scope);
  for (const [i, phase] of phases.entries()) {
    const { authorization, result } = checkpoint(i, previous);
    change(phase, authorization, result);
    result.authorization = digest(authorization);
    const event = { go: signed(authorization, owner), seal: signed(result, owner) };
    events.push(event);
    previous = digest(event);
    receipts.push(signed({ phase, previous, received: i * 10 + 3 }, anchor));
  }
  return { events, receipts };
}
function inspect({ events, receipts }, signer = owner, store = anchor) {
  assert.equal(events.length, phases.length);
  assert.equal(receipts.length, phases.length);
  let previous = digest(scope);
  for (const [i, phase] of phases.entries()) {
    const { go, seal } = events[i];
    checkSignature(go, signer);
    checkSignature(seal, signer);
    const expected = checkpoint(i, previous);
    assert.deepEqual(go.data, expected.authorization);
    assert.deepEqual(seal.data, expected.result);
    previous = digest(events[i]);
    checkSignature(receipts[i], store);
    assert.deepEqual(receipts[i].data, { phase, previous, received: i * 10 + 3 });
  }
}
// Pin the entire synthetic transcript independently before accepting its public keys.
if (process.argv[2] === '--verify-demo') {
  const raw = readFileSync(0);
  assert.equal(hash(raw), process.argv[3]);
  const demo = JSON.parse(raw);
  const publicOnly = pem => ({ publicKey: createPublicKey(pem) });
  assert.notEqual(demo.owner, demo.anchor);
  inspect(demo, publicOnly(demo.owner), publicOnly(demo.anchor));
  console.log('Verified %d synthetic checkpoints', phases.length);
  process.exit(0);
}
assert.equal(process.argv.length, 2);
const good = record();
inspect(good);
const rejected = [];
function refuse(name, sample) {
  assert.throws(() => inspect(sample), { code: 'ERR_ASSERTION' });
  rejected.push(name);
}
for (const [name, change] of Object.entries({
  edited: x => { x.events[0].seal.data.exit = 1; },
  reordered: x => x.events.reverse(),
  truncated: x => x.events.pop(),
  replay: x => { x.events[2] = x.events[1]; },
  unanchored: x => x.receipts.pop(),
  substituted: x => { x.receipts[0] = signed(x.receipts[0].data, owner); },
  delayed: x => { x.receipts[0] = signed({ ...x.receipts[0].data, received: 99 }, anchor); },
})) {
  const sample = structuredClone(good);
  change(sample);
  refuse(name, sample);
}
// Reject invalid decisions and observations even with valid fixture signatures.
for (const [name, change] of Object.entries({
  stop: a => { a.decision = 'STOP'; },
  expiry: a => { a.expires = a.issued + 1; },
  scope: a => { a.run = 'other'; },
  drift: a => { a.resource = 'fixture-B'; },
  checklist: a => { a.checklist = digest('other'); },
  chain: a => { a.previous = digest('other'); },
  gap: (a, r) => r.heartbeat.pop(),
  hold: (a, r) => r.holds.pop(),
  callback: (a, r) => { r.unresolvedSyntheticEvents = 1; },
  exhausted: (a, r) => { r.remainingSeconds = 0; },
})) {
  refuse(name, record((phase, a, r) => {
    if (phase === 'possible-write') change(a, r);
  }));
}
const pem = key => key.publicKey.export({ type: 'spki', format: 'pem' });
console.log(JSON.stringify({ ...good, owner: pem(owner), anchor: pem(anchor) }));
console.error(JSON.stringify({ scope, hostMiB: host, dockerMiB: docker,
  capacityCases: 3, signedCheckpoints: phases.length, rejected }, null, 2));
