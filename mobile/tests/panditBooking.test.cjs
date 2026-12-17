const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = (file) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
const compile = (text) => ts.transpileModule(text, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
    jsx: ts.JsxEmit.React,
  },
}).outputText;
const plain = (data) => JSON.parse(JSON.stringify(data));
const key = '90ad0163-d7e8-4c44-a2fc-ab846566a934';

function createService(availability = true) {
  const exports = {};
  const calls = [];
  const actionPath = (action) => (id) => `/bookings/${id}/${action}/`;
  const endpoints = {
    panditDetail: (id) => `/pandits/${id}/`,
    PANDIT_BOOKINGS: '/bookings/',
    panditBookingPropose: actionPath('propose'),
    panditBookingConfirm: actionPath('confirm'),
    panditBookingComplete: actionPath('complete'),
    panditBookingAcknowledge: actionPath('acknowledge'),
    panditBookingCancel: actionPath('cancel'),
    panditBookingDecline: actionPath('decline'),
  };
  const client = {
    async get(url, options) {
      calls.push({ url, options });
      return { data: { is_available: true, is_verified: true, interval_available: availability } };
    },
    async post(url, body, options) {
      calls.push({ url, body, options });
      return { data: { id: 42 } };
    },
  };
  vm.runInNewContext(compile(source('services/panditService.ts')), {
    exports,
    require(name) {
      if (name === './apiClient') return client;
      if (name === '../constants/config') return { API_ENDPOINTS: endpoints };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return { service: exports, calls };
}

test('scheduling sends exact Nepal-local input with the current session and request key', async () => {
  const { service, calls } = createService();
  const input = {
    pandit: 4, booking_type: 'ceremony', service_mode: 'home_visit',
    preferred_date_ad: '2027-04-14', start_time: '07:30', end_time: '08:30',
  };
  assert.equal((await service.createPanditBooking(input, key, 16)).id, 42);
  assert.deepEqual(plain(calls), [{
    url: '/bookings/', body: input, options: { authSession: 16, headers: { 'Idempotency-Key': key } },
  }]);
});

test('confirmation, declaration, acknowledgement and cancellation send only scheduling actions', async () => {
  const { service, calls } = createService();
  for (const action of ['confirm', 'complete', 'acknowledge', 'cancel', 'decline']) {
    await service.performPanditBookingAction(42, action, 16);
  }
  const quote = { quoted_fee: '3200.00', confirmed_sait_note: 'Synthetic note' };
  await service.performPanditBookingAction(42, 'propose', 16, quote);
  assert.deepEqual(plain(calls), [
    ...['confirm', 'complete', 'acknowledge', 'cancel', 'decline'].map((action) => ({
      url: `/bookings/42/${action}/`, body: {}, options: { authSession: 16 },
    })),
    { url: '/bookings/42/propose/', body: quote, options: { authSession: 16 } },
  ]);
  assert.match(source('constants/config.ts'), /panditBookingAcknowledge: .*\/acknowledge\//);
});

test('pending confirmation and acknowledgement come from the server and review takes precedence', () => {
  const { service } = createService();
  for (const state of ['requested', 'accepted', 'confirmed', 'expired', 'awaiting_acknowledgement', 'completed']) {
    assert.equal(service.getPanditBookingDisplayState({ lifecycle_state: state, review_required: false }), state);
  }
  assert.equal(service.getPanditBookingDisplayState({ lifecycle_state: 'accepted', review_required: true }), 'review');
  assert.equal(service.getPanditBookingDisplayState({ status: 'confirmed', is_paid: true }), 'review');
});

test('the appointment date and 24-hour local interval are validated without device-timezone conversion', () => {
  const { service } = createService();
  const valid = service.isValidKathmanduBookingInterval;
  assert.equal(valid('2028-02-29', '00:00', '00:45'), true);
  assert.equal(valid('2027-02-29', '00:00', '00:45'), false);
  assert.equal(valid('2027-04-14', '7:00', '08:00'), false);
  assert.equal(valid('2027-04-14', '07:00', '07:00'), false);
  assert.equal(valid('2027-04-14', '23:45', '00:00'), false);
  assert.equal(valid('2027-04-14', '09:00+05:45', '10:00'), false);
  assert.match(service.formatKathmanduBookingInterval(
    '2027-04-13T18:15:00Z', '2027-04-13T19:00:00Z',
  ), /14 Apr 2027, 00:00 – 00:45/);
});

function screenHandler(file, name) {
  const tree = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name) {
      handler = node.initializer.getText(tree);
    } else {
      ts.forEachChild(node, visit);
    }
  }
  visit(tree);
  assert.ok(handler, `Missing screen handler: ${name}`);
  return new vm.Script(compile(`(${handler})`));
}

test('availability checks send only the selected interval, session and abort signal', async () => {
  const params = { preferred_date_ad: '2027-04-14', start_time: '07:30', end_time: '08:30' };
  const signal = new AbortController().signal;
  for (const flag of [true, false, null]) {
    const { service, calls } = createService(flag);
    const result = service.checkPanditInterval(4, params, 16, signal);
    if (flag === null) await assert.rejects(result);
    else assert.equal(await result, flag ? 'open' : 'busy');
    assert.deepEqual(plain(calls), [{ url: '/pandits/4/', options: { authSession: 16, params, signal: {} } }]);
    assert.equal(calls[0].options.signal, signal);
  }
});

test('pending, failed, conflicting or closed intervals never submit a booking', async () => {
  for (const state of ['checking', 'failed', 'busy', 'closed']) {
    const ui = requestHarness(() => ({ id: 42 }), state);
    await ui.handler();
    assert.equal(ui.calls.length, 0);
    assert.equal(ui.identities(), 0);
  }
});

function requestHarness(submit, availability = 'open') {
  let current = true;
  let identities = 0;
  const calls = [];
  const navigation = [];
  const context = {
    availability, canRequest: () => true,
    pandit: { id: 4 }, user: { role: 'customer' }, authSession: 16, preferredDateAd: '2027-04-14',
    startTime: '07:30', endTime: '08:30', city: 'Kathmandu',
    address: '', customerPhone: '', notes: '', customRitualName: '',
    selectedRitualId: null, bookingType: 'ceremony', serviceMode: 'home_visit',
    isAuthSessionCurrent: (session) => current && session === 16,
    getKathmanduTodayIso: () => '2027-04-14',
    isValidKathmanduBookingInterval: createService().service.isValidKathmanduBookingInterval,
    submittingRef: { current: false }, requestRef: { current: null },
    uuid: { v4: () => { identities += 1; return key; } },
    async createPanditBooking(...args) { calls.push(args); return submit(); },
    navigation: { isFocused: () => true, navigate: (...args) => navigation.push(args) },
    setSubmitting() {}, setFormError() {}, setModalVisible() {},
    extractReadableError: () => 'Offline',
    t: { common: {} },
  };
  return {
    handler: screenHandler('screens/PanditDetailScreen.tsx', 'handleSubmitBooking').runInNewContext(context),
    calls, navigation, identities: () => identities, switchAccount: () => { current = false; },
  };
}

test('a retry after a lost result reuses the same request identity', async () => {
  let attempts = 0;
  const ui = requestHarness(() => {
    attempts += 1;
    if (attempts === 1) throw new Error('Response lost');
    return { id: 42 };
  });
  await ui.handler();
  await ui.handler();
  assert.equal(ui.identities(), 1);
  assert.deepEqual(plain(ui.calls[0]), plain(ui.calls[1]));
  assert.deepEqual(plain(ui.navigation), [['PanditBookingDetail', { bookingId: 42 }]]);
});

test('an in-flight request cannot navigate the next account and rapid taps share one attempt', async () => {
  let resolve;
  const ui = requestHarness(() => new Promise((finish) => { resolve = finish; }));
  const first = ui.handler();
  await ui.handler();
  assert.equal(ui.calls.length, 1);
  ui.switchAccount();
  resolve({ id: 42 });
  await first;
  assert.deepEqual(ui.navigation, []);
  await ui.handler();
  assert.equal(ui.calls.length, 1);
});

test('an action needs server permission and the original account', async () => {
  const handlerName = 'runBookingAction';
  const handler = screenHandler('screens/PanditBookingDetailScreen.tsx', handlerName);
  const calls = [];
  const context = {
    booking: { id: 42, allowed_actions: ['acknowledge'] },
    authSession: 16,
    isAuthSessionCurrent: () => false,
    mutationInFlight: { current: false }, loadVersion: { current: 0 },
    setRefreshing() {}, setMutating() {}, setActionError() {}, setActionSuccess() {},
    setBooking() {}, setErrorMessage() {}, loadBooking() {},
    performPanditBookingAction: async (...args) => { calls.push(args); return { id: 42 }; },
  };
  const act = handler.runInNewContext(context);
  await act('acknowledge');
  context.isAuthSessionCurrent = () => true;
  await act('complete');
  await act('acknowledge');
  assert.deepEqual(plain(calls), [[42, 'acknowledge', 16, null]]);
});

test('both dashboards render unavailable for unverified collections and actual payouts', () => {
  for (const file of ['screens/PanditDashboardScreen.tsx', 'screens/AdminDashboardScreen.tsx']) {
    const tree = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let callback;
    function visit(node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
          && node.expression.name.text === 'map'
          && node.expression.expression.getText(tree).includes('verified_collections')) {
        assert.match(node.expression.expression.getText(tree), /actual_payouts/);
        callback = node.arguments[0].getText(tree);
      } else {
        ts.forEachChild(node, visit);
      }
    }
    visit(tree);
    assert.ok(callback, `Missing financial rows in ${file}`);
    const formatCalls = [];
    const render = new vm.Script(compile(`(${callback})`)).runInNewContext({
      View: 'View', Text: 'Text', styles: {}, language: 'en',
      React: { createElement: (tag, props, ...children) => ({ tag, props, children }) },
      t: { pandits: { unavailableValue: 'Unavailable' }, marketplace: { currencyPrefix: 'Rs.' } },
      formatCurrencyNPR(amount) { formatCalls.push(amount); return `Rs. ${amount}`; },
    });
    for (const label of ['Verified collections', 'Actual payouts']) {
      assert.deepEqual(render([label, null]).children.map((element) => element.children[0]), [label, 'Unavailable']);
    }
    assert.deepEqual(formatCalls, []);
    assert.equal(render(['Estimated Pandit share', '2880.00']).children[1].children[0], 'Rs. 2880.00');
    assert.deepEqual(formatCalls, ['2880.00']);
  }
  const detail = source('screens/PanditBookingDetailScreen.tsx');
  assert.match(detail, /financial_status === 'unverified_legacy'[\s\S]*unverifiedLegacyPayment[\s\S]*bookingOnlyPaymentNote/);
  assert.doesNotMatch(detail, /booking\.(is_paid|payment_method|advance_amount)|choosePayment|payKhalti|payEsewa/);
});

test('rebooking only navigates, falls back to discovery and requires the expired booking owner', () => {
  const navigations = [];
  const record = (...args) => navigations.push(args);
  const booking = { can_rebook: true, pandit_summary: { id: 7 }, life_ritual: 3 };
  const context = {
    booking, authSession: 16, isAuthSessionCurrent: (id) => id === 16,
    isCustomerOwner: true, displayState: 'expired', navigation: { navigate: record, push: record },
  };
  const start = screenHandler('screens/PanditBookingDetailScreen.tsx', 'startRebooking').runInNewContext(context);
  start();
  booking.can_rebook = false;
  start();
  context.isCustomerOwner = false;
  start();
  context.isCustomerOwner = true;
  context.displayState = 'confirmed';
  start();
  assert.deepEqual(plain(navigations), [
    ['PanditDetail', { panditId: 7, preselectedRitualId: 3 }], ['Pandits'],
  ]);
});
