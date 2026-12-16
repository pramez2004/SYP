const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourceRoot = path.join(__dirname, '../src');
const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022,
  esModuleInterop: true,
};
const source = (file) => fs.readFileSync(path.join(sourceRoot, file), 'utf8');
const js = (text) => ts.transpileModule(text, { compilerOptions }).outputText;
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((accept, decline) => { resolve = accept; reject = decline; });
  return { promise, resolve, reject };
};

function load(file, modules = {}) {
  const exports = {};
  vm.runInNewContext(js(source(file)), {
    exports, URL,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected import: ${name}`);
      return modules[name];
    },
  }, { filename: file });
  return exports;
}

const key = '4f706e7f-dc63-4b80-8a67-9fd88b179409';
const otherKey = '1830b57d-2341-4701-aeae-fdc0a3bcff4d';
const revision = `v1.${key}.${otherKey}.${'a'.repeat(64)}`;
const newer = { key: otherKey, revision: revision.replace(/a{64}$/, 'b'.repeat(64)) };
const intent = { key, revision };
const payload = { payment_method: 'cod', delivery_phone: 'synthetic', delivery_city: 'Demo' };
const reply = (state, identity = key, gateway = 'khalti') => ({
  checkout_key: identity,
  payment_method: state === 'not_applicable' ? 'cod' : gateway,
  payment_state: state,
  orders: [{ id: 17, payment_method: state === 'not_applicable' ? 'cod' : gateway }],
  payment: state === 'not_applicable' ? undefined : {
    gateway, transaction_uuid: 'merchant-attempt', payment_url: null, status: 'initiated',
  },
});
const httpError = (status, data = {}) => ({ response: { status, data } });
const asPlain = (value) => JSON.parse(JSON.stringify(value));

function storedCheckout() {
  const storage = new Map();
  const io = {
    getItem: async (name) => storage.get(name) ?? null,
    setItem: async (name, value) => { storage.set(name, value); },
  };
  const api = load('utils/checkoutRecovery.ts', { '@react-native-async-storage/async-storage': io });
  return { storage, io, api };
}

const extracted = new Set([
  'checkoutError', 'requireMatchingCheckout', 'checkoutPayment', 'rememberCheckoutResult',
  'openPurchases', 'finishCheckoutIntent', 'submitCheckoutIntent', 'checkCheckoutStatus',
  'discardCheckoutIntent', 'continueCheckoutPayment',
]);
const tree = ts.createSourceFile('CartScreen.tsx', source('screens/CartScreen.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const functions = [];
function visit(node) {
  if (ts.isFunctionDeclaration(node) && extracted.has(node.name?.text)) functions.push(node.getText(tree));
  ts.forEachChild(node, visit);
}
visit(tree);
assert.equal(functions.length, extracted.size);
const program = new vm.Script(js(`${functions.join('\n')}\n({ ${[...extracted].join(', ')} });`));

async function cartHarness({
  stored = storedCheckout(), role = 'customer', user = 9, session = 12, checkoutCart = async () => reply('not_applicable'),
  getCheckout = async () => { throw httpError(404); }, discardCheckout = async () => ({ code: 'checkout_abandoned' }),
  initializeCheckoutPayment = async () => ({ payment_state: 'ready' }),
  records = [],
} = {}) {
  let current = true;
  let busy = false;
  const events = { post: [], lookup: [], discard: [], initialize: [], notice: [], result: [], nav: [], wallet: [], open: [] };
  const checkoutJournalRef = { current: await stored.api.loadCheckoutJournal(user, () => true) };
  const code = program.runInNewContext({
    ...stored.api,
    ...load('utils/paymentRecovery.ts'),
    user: { id: user, role }, authSession: session,
    checkoutJournalRef, paymentStorageState: 'ready', checkoutStorageError: false,
    cartRevisionRef: { current: revision }, confirmedCheckoutForm: { current: null },
    paymentRecordsRef: { current: records }, confirmedReceiptsRef: { current: new Set() },
    beginPaymentOperation() {
      if (busy || !current) return null;
      busy = true;
      return { isCurrent: () => current, finish: () => { busy = false; } };
    },
    async checkoutCart(...args) { events.post.push(args); return checkoutCart(...args); },
    async getCheckout(...args) { events.lookup.push(args); return getCheckout(...args); },
    async discardCheckout(...args) { events.discard.push(args); return discardCheckout(...args); },
    async initializeCheckoutPayment(...args) {
      events.initialize.push(args);
      return initializeCheckoutPayment(...args);
    },
    axios: { isAxiosError: (error) => Boolean(error.response) },
    t: { cart: {
      checkoutUnknown: 'unknown', checkoutDiscarded: 'discarded', checkoutDiscardUnknown: 'discard unknown',
      checkoutCartChanged: 'cart changed', checkoutDetailsChanged: 'details changed',
    }, common: { networkError: 'offline' } },
    extractReadableError: () => 'error',
    setCheckoutNotice: (notice) => events.notice.push(notice),
    setRecoveredCheckout: (response) => events.result.push(response),
    setCheckoutStorageError: (error) => events.notice.push(error ? 'storage error' : ''),
    setActionError: () => {},
    loadCart: () => { events.reloaded = true; },
    updateCheckoutJournal: (value) => { checkoutJournalRef.current = value; },
    displayPayment: (payment) => events.wallet.push(payment),
    savePaymentRecord: async (payment) => {
      const existing = records.findIndex((record) => record.transactionUuid === payment.transactionUuid);
      if (existing >= 0) records[existing] = payment;
      else records.push(payment);
      return true;
    },
    setPaymentModalNotice: (notice) => events.notice.push(notice),
    openKhaltiPayment: async (payment) => events.open.push(payment.transactionUuid),
    Linking: { openURL: async (url) => events.open.push(url) },
    navigation: { replace: (...args) => events.nav.push(args), navigate: (...args) => events.nav.push(args) },
  });
  return { ...code, events, stored, records, checkoutJournalRef, invalidate: () => { current = false; } };
}

test('duplicate taps while storage and purchase are pending dispatch a single reviewed identity', async () => {
  const stored = storedCheckout();
  const releaseWrite = deferred();
  const releasePost = deferred();
  const writeEntered = deferred();
  const postEntered = deferred();
  const write = stored.io.setItem;
  stored.io.setItem = async (name, value) => {
    writeEntered.resolve();
    await releaseWrite.promise;
    await write(name, value);
  };
  const cart = await cartHarness({
    stored,
    checkoutCart: async () => {
      postEntered.resolve();
      assert.deepEqual(JSON.parse(stored.storage.get('checkout-recovery:9')).pending, intent);
      return releasePost.promise;
    },
  });
  const first = cart.submitCheckoutIntent(intent, payload);
  await writeEntered.promise;
  await cart.submitCheckoutIntent(intent, payload);
  assert.equal(cart.events.post.length, 0);
  releaseWrite.resolve();
  await postEntered.promise;
  await cart.submitCheckoutIntent(intent, payload);
  releasePost.resolve(reply('not_applicable'));
  await first;
  assert.deepEqual(cart.events.post, [[intent, payload, 12]]);
  assert.equal(cart.events.nav.length, 1);
  assert.equal(cart.checkoutJournalRef.current.pending, null);
});

test('failed persistence makes zero purchase requests', async () => {
  const stored = storedCheckout();
  stored.io.setItem = async () => { throw new Error('storage unavailable'); };
  const cart = await cartHarness({ stored });
  await cart.submitCheckoutIntent(intent, payload);
  assert.deepEqual(cart.events.post, []);
  assert.ok(cart.events.notice.includes('storage error'));
});

test('lost response and delayed 404 survive restart, then original committed wallet is recovered passively', async () => {
  const stored = storedCheckout();
  const first = await cartHarness({
    stored,
    checkoutCart: async () => { throw new Error('synthetic transport failure'); },
  });
  await first.submitCheckoutIntent(intent, { ...payload, payment_method: 'khalti' });
  const restart = await cartHarness({ stored });
  await restart.checkCheckoutStatus(key, restart.checkoutJournalRef.current.pending);
  assert.deepEqual(asPlain(restart.checkoutJournalRef.current.pending), intent);
  assert.equal(restart.events.post.length, 0);
  const recovered = await cartHarness({ stored, getCheckout: async () => reply('not_started') });
  await recovered.checkCheckoutStatus(key, recovered.checkoutJournalRef.current.pending);
  assert.deepEqual(asPlain(recovered.checkoutJournalRef.current), { pending: null, walletKeys: [key] });
  assert.equal(recovered.events.result[0].orders[0].id, 17);
  assert.equal(recovered.events.open.length, 0);
  assert.equal(recovered.events.initialize.length, 0);
  assert.equal(recovered.events.reloaded, true);
});

test('intentional retry reuses the exact key and revision and durable discard fences replacement', async () => {
  const stored = storedCheckout();
  const first = await cartHarness({ stored, checkoutCart: async () => { throw Error('offline'); } });
  await first.submitCheckoutIntent(intent, payload);
  const retry = await cartHarness({ stored, checkoutCart: async () => { throw httpError(409, { code: 'cart_changed' }); } });
  await retry.submitCheckoutIntent(retry.checkoutJournalRef.current.pending, payload);
  assert.deepEqual(asPlain(retry.events.post[0][0]), intent);
  const unknown = await cartHarness({ stored, discardCheckout: async () => { throw Error('offline'); } });
  await unknown.discardCheckoutIntent(intent);
  assert.deepEqual(asPlain(unknown.checkoutJournalRef.current.pending), intent);
  await retry.discardCheckoutIntent(intent);
  assert.equal(retry.checkoutJournalRef.current.pending, null);
  await retry.submitCheckoutIntent(newer, payload);
  assert.deepEqual(retry.events.post[1][0], newer);
});

test('both committed conflict and discard recover the authoritative winning purchase', async () => {
  const run = await cartHarness({
    checkoutCart: async () => { throw httpError(409, { code: 'cart_already_consumed', checkout_key: otherKey }); },
    getCheckout: async () => reply('ready', otherKey, 'esewa'),
  });
  await run.submitCheckoutIntent(intent, payload);
  assert.deepEqual(run.events.lookup, [[otherKey, 12]]);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.walletKeys), [otherKey]);
  const inside = await cartHarness({
    checkoutCart: async () => { throw Error('offline'); },
    discardCheckout: async () => reply('ready', otherKey, 'esewa'),
  });
  await inside.submitCheckoutIntent(intent, payload);
  await inside.discardCheckoutIntent(intent);
  assert.deepEqual(asPlain(inside.checkoutJournalRef.current), { pending: null, walletKeys: [otherKey] });
});

test('stale POST completion cannot discard the intent or open a wallet after account switch', async () => {
  const stored = storedCheckout();
  const entered = deferred();
  const result = deferred();
  const a = await cartHarness({
    stored, checkoutCart: async () => { entered.resolve(); return result.promise; },
  });
  const posting = a.submitCheckoutIntent(intent, payload);
  await entered.promise;
  a.invalidate();
  const b = await cartHarness({ stored, user: 10, session: 13 });
  result.resolve(reply('ready'));
  await posting;
  assert.deepEqual(asPlain(await stored.api.loadCheckoutJournal(9, () => true)), { pending: intent, walletKeys: [] });
  assert.deepEqual(asPlain(b.checkoutJournalRef.current), { pending: null, walletKeys: [] });
  assert.deepEqual(a.events.nav, []);
  assert.deepEqual(a.events.open, []);
  assert.equal([...stored.storage.values()].some((raw) => raw.includes('delivery_phone')), false);
});

test('a verified receipt remains held across a stale ready reply and still permits a separate purchase', async () => {
  const stored = storedCheckout();
  const run = await cartHarness({
    stored,
    checkoutCart: async (purchase) => purchase.key === key ? reply('reconciliation_required') : reply('not_applicable', otherKey),
    getCheckout: async () => reply('ready'),
  });
  await run.submitCheckoutIntent(intent, { ...payload, payment_method: 'khalti' });
  await run.continueCheckoutPayment(key);
  assert.equal(run.records[0].restriction, 'reconciliation_required');
  assert.equal(run.events.open.length, 0);
  assert.equal(run.events.initialize.length, 0);
  await run.submitCheckoutIntent(newer, payload);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.walletKeys), [key]);
  assert.equal(run.events.nav.length, 1);
});

test('ambiguous Khalti setup becomes distinct held state and never initializes again while held', async () => {
  let state = 'not_started';
  const run = await cartHarness({
    getCheckout: async () => reply(state),
    initializeCheckoutPayment: async () => {
      state = 'uncertain';
      throw httpError(409, { code: 'payment_initialization_uncertain' });
    },
  });
  await run.continueCheckoutPayment(key);
  await run.continueCheckoutPayment(key);
  assert.deepEqual(run.events.initialize, [[key, 12]]);
  assert.equal(run.events.result.at(-1).payment_state, 'uncertain');
  assert.deepEqual(run.events.open, []);
  assert.deepEqual(run.records, []);
});

test('wallet continuation requires a fresh eligible checkout and only opens its merchant bridge', async () => {
  const ready = reply('ready', key, 'esewa');
  const bridge = 'http://fixture.invalid:8000/api/orders/payments/esewa/pay/merchant-attempt/';
  ready.payment.payment_url = bridge;
  const run = await cartHarness({ getCheckout: async () => ready });
  await run.checkCheckoutStatus(key);
  assert.deepEqual(run.events.open, []);
  await run.continueCheckoutPayment(key);
  assert.deepEqual(run.events.open, [bridge]);
  const invalid = await cartHarness({
    getCheckout: async () => ({
      ...ready, payment: { ...ready.payment, payment_url: 'https://fixture.invalid/unrelated' },
    }),
  });
  await invalid.continueCheckoutPayment(key);
  assert.deepEqual(invalid.events.open, []);
});

test('order service sends reviewed revision, key and originating session on each checkout path', async () => {
  const requests = [];
  const analytics = load('services/orderService.ts', {
    './apiClient': {
      post: async (...args) => { requests.push(args); return { data: {} }; },
      get: async (...args) => { requests.push(args); return { data: {} }; },
    },
    '../constants/config': {
      API_ENDPOINTS: { ORDERS_CART_CHECKOUT: '/cart/checkout/', checkoutIntent: (id) => `/intents/${id}/` },
    },
  });
  await analytics.checkoutCart(intent, payload, 9);
  await analytics.getCheckout(key, 9);
  await analytics.discardCheckout(intent, 9);
  await analytics.initializeCheckoutPayment(key, 9);
  assert.deepEqual(asPlain(requests.slice(0, 3)), [
    ['/cart/checkout/', { ...payload, cart_revision: revision }, { authSession: 9, headers: { 'Idempotency-Key': key } }],
    [`/intents/${key}/`, { authSession: 9 }],
    [`/intents/${key}/abandon/`, { cart_revision: revision }, { authSession: 9 }],
  ]);
  assert.equal(requests[3][0], `/intents/${key}/initialize/`);
  assert.equal(requests[3][2].authSession, 9);
});

function authHarness({ dispatch = () => ({ ok: true }), refreshReply } = {}) {
  let token = 'account-a';
  let requestHook;
  let onSuccess;
  let onError;
  let adapter;
  const sent = [];
  const calls = [];
  const logout = [];
  function headers(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
      get: (name) => map.get(name),
      set: (name, value) => map.set(name, value),
      delete: (name) => map.delete(name),
    };
  }
  function client(options) {
    const config = requestHook({ ...options, headers: options.headers?.get ? options.headers : headers(options.headers) });
    return adapter(config).then(onSuccess, onError);
  }
  client.interceptors = {
    request: { use: (hook, _, options) => { assert.equal(options.synchronous, true); requestHook = hook; } },
    response: { use: (ok, err) => { onSuccess = ok; onError = err; } },
  };
  const io = {
    getAccessToken: async () => token,
    getRefreshToken: async () => `refresh-${token}`,
    clearTokens: async () => { calls.push('clear'); token = null; },
    setTokens: async (access) => { calls.push(access); token = access; },
  };
  const api = load('services/apiClient.ts', {
    axios: {
      defaults: { adapter: 'fixture' },
      getAdapter: () => async (config) => {
        sent.push(config.headers.get('Authorization'));
        const data = await dispatch(config);
        if (data?.unauthorized) throw { ...httpError(401), config };
        return { config, data };
      },
      create: (config) => { adapter = config.adapter; return client; },
      post: (url, data, config) => {
        if (url.endsWith('/logout/')) {
          logout.push({ data, config });
          return Promise.resolve({});
        }
        assert.ok(url.endsWith('/refresh/'));
        return refreshReply();
      },
      CanceledError: Error,
    },
    '../constants/config': { API_BASE_URL: 'https://api.invalid', API_ENDPOINTS: {
      TOKEN: '/token/', TOKEN_REFRESH: '/refresh/', LOGOUT: '/logout/',
    } },
    '../utils/secureTokenStorage': io,
  });
  return { api, io, sent, calls, logout };
}

test('account change during token lookup cannot attach the new account to the old purchase', async () => {
  const run = authHarness();
  const entered = deferred();
  const access = deferred();
  run.io.getAccessToken = () => { entered.resolve(); return access.promise; };
  const old = run.api.default({ url: '/checkout/' });
  const rejection = assert.rejects(old, /session changed/);
  await entered.promise;
  const b = run.api.startAuthSession();
  await run.api.writeSessionTokens(b, { access: 'account-b' });
  access.resolve('account-b');
  await rejection;
  assert.deepEqual(run.sent, []);
});

test('old refresh results cannot overwrite a new account or retry its purchase', async () => {
  for (const succeeds of [true, false]) {
    const entered = deferred();
    const completion = deferred();
    const run = authHarness({
      dispatch: async () => ({ unauthorized: true }),
      refreshReply: () => { entered.resolve(); return completion.promise; },
    });
    let callbacks = 0;
    run.api.setOnUnauthorizedCallback(() => { callbacks += 1; });
    const old = run.api.default({ url: '/checkout/' });
    const rejection = assert.rejects(old);
    await entered.promise;
    const b = run.api.startAuthSession();
    await run.api.writeSessionTokens(b, { access: 'account-b' });
    if (succeeds) completion.resolve({ data: { access: 'refreshed-account-a' } });
    else completion.reject(Error('synthetic refresh failure'));
    await rejection;
    assert.deepEqual(run.sent, ['Bearer account-a']);
    assert.deepEqual(run.calls, ['account-b']);
    assert.equal(callbacks, 0);
  }
});

test('same-session refresh retries with the new bearer once and session clearing is serialized', async () => {
  const run = authHarness({
    dispatch: async (config) => ({ unauthorized: config.headers.get('Authorization') === 'Bearer account-a' }),
    refreshReply: async () => ({ data: { access: 'refreshed-account-a' } }),
  });
  await run.api.default({ url: '/checkout/' });
  assert.deepEqual(run.sent, ['Bearer account-a', 'Bearer refreshed-account-a']);
  const next = run.api.startAuthSession();
  const clearing = run.api.endAuthSession(next);
  await clearing;
  assert.equal(run.logout[0].config.headers.Authorization, 'Bearer refreshed-account-a');
  await run.api.default({ url: '/profile/' });
  assert.equal(run.sent.at(-1), undefined);
});

test('COD confirmation opens personal receipts and preserves the customer tab', async () => {
  const { canShop } = load('utils/shopping.ts');
  assert.equal(canShop('admin'), false);
  assert.equal(canShop(undefined), false);
  for (const role of ['customer', 'seller', 'delivery', 'pandit']) {
    assert.equal(canShop(role), true);
    const run = await cartHarness({ role });
    await run.submitCheckoutIntent(intent, payload);
    const [[route, params]] = run.events.nav;
    if (role === 'customer') {
      assert.equal(route, 'MainTabs');
      assert.equal(params.screen, 'OrdersTab');
      assert.equal(params.params.justPlacedCount, 1);
    } else {
      assert.equal(route, 'PersonalPurchases');
      assert.equal(params.justPlacedCount, 1);
    }
  }
});

test('marketplace stays available alongside each role’s original orders tab in both locales', () => {
  const file = ts.createSourceFile('AppNavigator.tsx', source('navigation/AppNavigator.tsx'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tabs = file.statements.find(node => ts.isFunctionDeclaration(node) && node.name.text === 'MainTabNavigator');
  const program = new vm.Script(ts.transpileModule(tabs.getText(file) + '\nMainTabNavigator();', {
    compilerOptions: { ...compilerOptions, jsx: ts.JsxEmit.React },
  }).outputText);
  const theme = load('constants/theme.ts', { 'react-native': { Easing: { bezier() {} } } });
  const dashboards = {
    customer: 'OrdersScreen', seller: 'SellerOrdersScreen',
    delivery: 'RiderDashboardScreen', pandit: 'PanditDashboardScreen',
  };
  for (const locale of ['en', 'ne']) {
    const t = load('i18n/' + locale + '.ts')[locale];
    for (const colors of Object.values(theme.THEMES)) {
      for (const [role, dashboard] of Object.entries(dashboards)) {
        const screens = program.runInNewContext({
          ...theme, TAB_LABEL_MAX_SCALE: 1.3, PixelRatio: { getFontScale: () => 1 },
          React: { createElement: (_, props, ...children) => children.length ? children : props },
          Tab: {}, HomeScreen: 'home', CalendarScreen: 'calendar', MarketplaceScreen: 'market',
          ...Object.fromEntries(Object.values(dashboards).map(name => [name, name])),
          useSafeAreaInsets: () => ({ bottom: 0 }), useMemo: () => ({}),
          useAuth: () => ({ user: { role } }), useTheme: () => ({ colors }), useLanguage: () => ({ t }),
        });
        assert.equal(screens.find(s => s.name === 'MarketplaceTab').component, 'market');
        assert.equal(screens.find(s => s.name === 'OrdersTab').component, dashboard);
      }
    }
  }
});
