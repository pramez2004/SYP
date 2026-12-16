'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const test = require('node:test');
const vm = require('node:vm');

const mobile = path.resolve(__dirname, '..');
const ts = createRequire(path.join(mobile, 'package.json'))('typescript');
const screen = path.join(mobile, 'src/screens/CartScreen.tsx');
const source = ts.createSourceFile(screen, fs.readFileSync(screen, 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = new Set(['openPurchases', 'verifyActivePayment', 'finishPayment', 'openKhaltiPayment']);
const functions = [];
function visit(node) {
  if (ts.isFunctionDeclaration(node) && names.has(node.name?.text)) {
    functions.push(node.getText(source));
  }
  ts.forEachChild(node, visit);
}
visit(source);
assert.equal(functions.length, names.size);

const settings = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS };
const screenProgram = new vm.Script(ts.transpileModule(
  functions.join('\n') + '\n({ verifyActivePayment, openKhaltiPayment });\n',
  { compilerOptions: settings },
).outputText, { filename: 'CartScreen payment workflow' });

const recovery = {};
const recoveryModule = path.join(mobile, 'src/utils/paymentRecovery.ts');
vm.runInNewContext(ts.transpileModule(fs.readFileSync(recoveryModule, 'utf8'),
  { compilerOptions: settings }).outputText, { exports: recovery });

const held = 'reconciliation_required';
const attempt = 'merchant-attempt';
const other = { transactionUuid: 'other-attempt', restriction: 'none' };
const paidOrder = { payment_method: 'khalti', is_paid: true, payment_status: 'paid' };
const settled = {
  transaction_uuid: attempt, gateway: 'khalti', status: 'completed',
  amount: '700.01', gateway_ref_id: 'fixture-reference', orders: [paidOrder],
};

function fixture({ role = 'customer', response = settled, verifiedOnScreen = false, failure, stale = false, gateway } = {}) {
  const payment = { transactionUuid: attempt, restriction: held, verifiedState: 'unknown',
    receiptConfirmed: verifiedOnScreen, gateway };
  const records = [{ transactionUuid: attempt, restriction: held }, other];
  const confirmed = new Set(verifiedOnScreen ? [attempt] : []);
  const active = { current: payment };
  const stored = { current: records };
  const effects = { notices: [], alerts: [], navigation: [], writes: [], links: [] };

  const app = screenProgram.runInNewContext({
    ...recovery, user: { role },
    activePaymentRef: active, paymentRecordsRef: stored, confirmedReceiptsRef: { current: confirmed },
    verifyPayment: async (id) => {
      assert.equal(id, attempt);
      if (failure) throw failure;
      return response;
    },
    resumePayment: async () => ({ status: 'completed' }),
    rememberRestriction: async () => {
      confirmed.add(attempt);
      active.current = { ...active.current, receiptConfirmed: true };
    },
    savePaymentRecords: async (updated) => {
      effects.writes.push(Array.from(updated));
      stored.current = updated;
      return true;
    },
    displayPayment: (value) => { active.current = value; },
    loadCart: () => {},
    Alert: { alert: (...args) => effects.alerts.push(args) },
    navigation: { replace: (...args) => effects.navigation.push(args), navigate: (...args) => effects.navigation.push(args) },
    Linking: { openURL: (url) => effects.links.push(url) },
    getPaymentMethodLabel: (method) => method,
    reportReceiptStatusProblem: (copy) => effects.notices.push(copy),
    reportPaymentError: () => effects.notices.push('generic-error'),
    setPaymentModalNotice: (copy) => effects.notices.push(copy),
    setPaymentModalNoticeTone: () => {},
    axios: { isAxiosError: (error) => Boolean(error.response) },
    t: { cart: {
      paymentReceiptRefreshFailed: 'refresh-failed',
      paymentReceiptStatusConflict: 'conflict',
      paymentSuccessTitle: 'settled',
      paymentSuccessMessage: 'Payment on {gateway}',
    }},
  });
  const current = () => !stale;
  return {
    active, confirmed, effects, stored,
    verify: () => app.verifyActivePayment(payment, current),
    resume: () => app.openKhaltiPayment(payment, current),
  };
}

for (const verifiedOnScreen of [false, true]) {
  test('a current verified settlement supersedes the ' +
    (verifiedOnScreen ? 'same-screen held acknowledgement' : 'persisted historical hold'), async () => {
    const run = fixture({ verifiedOnScreen });
    await run.verify();
    assert.equal(run.active.current, null);
    assert.deepEqual(run.effects.writes, [[other]]);
    assert.equal(run.confirmed.has(attempt), false);
    assert.equal(run.effects.alerts[0]?.[0], 'settled');
    assert.equal(run.effects.navigation[0]?.[1].screen, 'OrdersTab');
  });
}

test('stale settlement and status-only resume cannot clear or open a held payment', async () => {
  const staleRun = fixture({ stale: true, verifiedOnScreen: true });
  await staleRun.verify();
  const heldRun = fixture({ verifiedOnScreen: true });
  await heldRun.resume();
  for (const run of [staleRun, heldRun]) {
    assert.equal(run.active.current.restriction, held);
    assert.equal(run.confirmed.has(attempt), true);
    assert.deepEqual(run.effects.writes, []);
    assert.deepEqual(run.effects.navigation, []);
    assert.deepEqual(run.effects.links, []);
  }
});

test('pending status, timeout and explicit receipt keep safe guidance', async () => {
  const cases = [
    [fixture({ response: { ...settled, status: 'initiated' } }), 'conflict'],
    [fixture({ failure: Error('socket timeout') }), 'refresh-failed'],
    [fixture({ failure: { response: { status: 409, data: { detail: 'other conflict' } } } }), 'refresh-failed'],
    [fixture({ failure: { response: { status: 409, data: { code: 'payment_reconciliation_required' } } } }), undefined],
  ];
  for (const [run, expectedNotice] of cases) {
    await run.verify();
    assert.equal(run.active.current.restriction, held);
    assert.equal(run.effects.notices.at(-1), expectedNotice);
    assert.deepEqual(run.effects.writes, []);
    assert.deepEqual(run.effects.links, []);
  }
});

test('malformed or mismatched settlement cannot clear a held receipt', async () => {
  const replies = [
    { transaction_uuid: 'other-attempt' },
    { gateway: 'esewa', orders: [{ ...paidOrder, payment_method: 'esewa' }] },
    { orders: [] },
    { orders: [{ ...paidOrder, is_paid: false }] },
    { orders: [{ ...paidOrder, payment_status: 'pending' }] },
    { orders: [null] },
    { orders: [paidOrder, { ...paidOrder, payment_method: 'esewa' }] },
    { gateway_ref_id: ' ' },
  ];
  for (const fields of replies) {
    const run = fixture({ response: { ...settled, ...fields }, gateway: 'khalti', verifiedOnScreen: true });
    await run.verify();
    assert.equal(run.active.current.restriction, held, JSON.stringify(fields));
    assert.equal(run.confirmed.has(attempt), true);
    assert.deepEqual(run.effects.writes, []);
    assert.deepEqual(run.effects.navigation, []);
  }
});

test('verified wallet settlement takes each professional role to personal purchases', async () => {
  for (const role of ['seller', 'delivery', 'pandit']) {
    const run = fixture({ role });
    await run.verify();
    assert.equal(run.effects.navigation[0][0], 'PersonalPurchases');
  }
});
