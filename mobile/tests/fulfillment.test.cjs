'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const test = require('node:test');
const vm = require('node:vm');

const mobile = path.resolve(__dirname, '..');
const ts = createRequire(path.join(mobile, 'package.json'))('typescript');
const options = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React };

function translations() {
  const exported = {};
  const locale = path.join(mobile, 'src/i18n/en.ts');
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(locale, 'utf8'), { compilerOptions: options }).outputText, { exports: exported });
  return exported.en;
}

function transcode(screen) {
  const filename = path.join(mobile, 'src/screens', screen + '.tsx');
  const raw = fs.readFileSync(filename, 'utf8');
  const transformer = (context) => {
    const { factory } = context;
    function visit(node) {
      if (ts.isVariableDeclaration(node) && ts.isArrayBindingPattern(node.name) &&
          ts.isCallExpression(node.initializer) && node.initializer.expression.getText() === 'useState') {
        const first = node.name.elements[0].name.getText();
        return factory.updateVariableDeclaration(node, node.name, node.exclamationToken, node.type,
          factory.createCallExpression(factory.createIdentifier('__namedState'), undefined,
            [factory.createStringLiteral(first), ...node.initializer.arguments]));
      }
      return ts.visitEachChild(node, visit, context);
    }
    return (root) => ts.visitNode(root, visit);
  };
  return ts.transpileModule(raw, { fileName: filename, compilerOptions: options,
    transformers: { before: [transformer] } }).outputText;
}

const enumProxy = new Proxy(Object.create(null), {
  get: (_, key) => key === Symbol.toPrimitive ? () => 0 :
    typeof key === 'symbol' ? undefined : enumProxy,
});
const native = new Proxy({
  Alert: { alert() {} },
  AppState: { currentState: 'active' },
  Platform: { OS: 'ios', select: ({ ios }) => ios },
  StyleSheet: { create: (styles) => styles, absoluteFillObject: {} },
}, { get: (target, key) => target[key] ?? key });

const components = new Proxy({ ALL_ORDER_STATUS_FILTERS: [] }, {
  get: (target, key) => target[key] ?? key,
});

const react = {
  Fragment: 'Fragment',
  createElement: (tag, props, ...children) => ({ tag, props: props ?? {}, children }),
  useMemo: (fn) => fn(), useCallback: (fn) => fn, useEffect() {},
  useRef: (current) => ({ current }),
  useLayoutEffect: (fn, deps) => { if (deps.length === 0) fn(); },
};
react.default = react;

function orderService(client) {
  const exported = {};
  const filename = path.join(mobile, 'src/services/orderService.ts');
  const moduleText = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {fileName: filename, compilerOptions: options});
  vm.runInNewContext(moduleText.outputText, {
    exports: exported,
    require: (module) => {
      if (module === './apiClient') return { __esModule: true, default: client };
      assert.equal(module, '../constants/config');
      return { API_ENDPOINTS: { orderDetail: (id) => '/orders/' + id + '/' } };
    },
  });
  return exported;
}

function trackingEligibility() {
  const exports = {};
  const filename = path.join(mobile, 'src/components/orders/useRiderGps.ts');
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: options });
  vm.runInNewContext(output.outputText, { exports, require: () => ({}) });
  return exports.riderTrackingContext;
}

function screen(name, states, injected = {}) {
  const exported = {};
  const set = {};
  const t = translations();
  const gps = {
    getState: () => 'idle', stateFor: () => ({ status: 'idle' }),
    getMode: () => 'idle', status: {}, setPermissionWait() {},
    start() {}, stop() {}, startIndoorSimulation() {}, simulationEnabled: true,
  };
  const deps = {
    react, axios: { isAxiosError: (error) => Boolean(error?.response) }, 'react-native': injected.alert ? new Proxy(native, {
      get: (target, key) => key === 'Alert' ? { alert: injected.alert } : Reflect.get(target, key),
    }) : native,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../constants/theme': enumProxy,
    '../context/LanguageContext': { useLanguage: () => ({ t, language: 'en' }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: enumProxy, isDark: false }) },
    '@react-navigation/native': { useIsFocused: () => true },
    '../context/AuthContext': { useAuth: () => ({ user: { id: 31, role: 'delivery' }, authSession: 3 }) },
    '../services/apiClient': { isAuthSessionCurrent: injected.isAuthSessionCurrent ?? ((session) => session === 3) },
    '../components/orders/useRiderGps': {
      useRiderGps: () => ({ ...gps, ...injected.gps }),
      useTrackingForeground: () => true,
      riderTrackingContext: trackingEligibility(),
    },
    '../components/orders/OrderCards': components,
    '../components/auth/AuthChrome': components,
    '../components/ui': components,
    '../components/ui/PaginationFooter': { __esModule: true, default: 'PaginationFooter' },
    '../constants/config': { API_ENDPOINTS: { ORDERS: '/orders/', ORDERS_SELLER: '/orders/seller-orders/' } },
    '../hooks/usePagedCollection': {
      usePagedCollection: () => ({
        items: states.orders || [],
        loading: states.loading,
        refreshing: states.refreshing,
        refresh: async () => {},
        refreshAfterMutation: async () => {
          await injected.service?.getSellerOrdersWithDetails?.();
        },
      }),
    },
    '../services/fetchPage': {},
    '../utils/bsCalendar': { toNepaliDigits: (v) => v },
    '../utils/marketplaceUtils': { formatCurrencyNPR: (v) => String(v), localizeCity: (v) => v },
    '../services/orderService': { ...orderService(), ...injected.service },
    '../utils/errorMessages': { extractReadableError: (err) => err.message },
  };
  vm.runInNewContext(transcode(name), {
    exports: exported, AbortController, Date: injected.Date ?? Date,
    require: (module) => {
      assert.ok(module in deps, module);
      return deps[module];
    },
    __namedState: (state, original) => [Object.hasOwn(states, state) ? states[state] : original,
      (value) => { set[state] = value; }],
  });
  const root = exported.default({ navigation: { navigate() {}, goBack() {} }, route: {} });
  const view = name === 'RiderDashboardScreen' ? root.tag(root.props) : root;
  return { view, set, t };
}

function elements(tree, predicate, output = []) {
  if (Array.isArray(tree)) {
    for (const each of tree) elements(each, predicate, output);
  } else if (tree?.tag) {
    if (predicate(tree)) output.push(tree);
    for (const each of tree.children) elements(each, predicate, output);
  }
  return output;
}

function card(view, row) {
  const list = elements(view, (node) => node.tag === 'FlatList').find((node) => node.props.renderItem);
  assert.ok(list, 'screen renders its order list');
  return list.props.renderItem({ item: row });
}

function buttons(tree) {
  return elements(tree, (node) => node.tag === 'Button');
}

const base = {
  id: 12, status: 'placed', shop: 2, shop_name: 'Synthetic shop',
  shop_location: { city: '' }, city: '', delivery_city: '',
  placed_at: '2026-12-10T00:00:00.000Z', items: [], customer_name: 'Synthetic buyer',
  total: '200.00', payment_method: 'cod', payment_status: 'pending', fulfillment_type: 'delivery',
  allowed_actions: [], action_hold: null, is_paid: false,
};

test('buyer cancellation requires the server cancel action even when the order is placed', () => {
  const { view, t } = screen('OrdersScreen', { orders: [base], loading: false });
  const visible = (row) => buttons(card(view, row)).some((button) => button.props.title === t.orders.cancelOrder);
  assert.equal(visible(base), false);
  assert.equal(visible({ ...base, is_paid: true, payment_method: 'khalti' }), false);
  assert.equal(visible({ ...base, action_hold: 'reconciliation_required' }), false);
  assert.equal(visible({ ...base, allowed_actions: ['cancel'] }), true);
});

test('seller fulfillment only renders backend-authorized actions and never offers direct rider delivery', () => {
  const { view, t } = screen('SellerOrdersScreen', { orders: [base], loading: false });
  const titles = (row) => buttons(card(view, row)).map((button) => button.props.title);
  assert.deepEqual(titles({ ...base, action_hold: 'review_required' }).filter((title) =>
    [t.orders.cancelOrder, t.orders.markPacked].includes(title)), []);
  assert.ok(titles({ ...base, allowed_actions: ['cancel'] }).includes(t.orders.cancelOrder));
  const dispatched = { ...base, status: 'out_for_delivery' };
  assert.ok(!titles(dispatched).includes(t.orders.markDelivered));
  assert.ok(!titles(dispatched).includes(t.orders.markDeliveredPrepaid));
  const pickup = { ...base, status: 'packed', fulfillment_type: 'pickup', allowed_actions: ['complete_pickup'] };
  assert.ok(titles(pickup).length > titles({ ...pickup, allowed_actions: [] }).length);
});

test('rider action gating keeps the active GPS demo available and requires server delivery eligibility', async () => {
  const toggles = [];
  const row = {
    ...base, status: 'out_for_delivery', action_hold: 'review_required',
    assigned_at: '2026-12-09T23:50:00Z', picked_up_at: '2026-12-10T00:00:00Z',
    tracking_context: 'a'.repeat(43),
  };
  const { view, t } = screen('RiderDashboardScreen', { deliveries: [row], loading: false }, {
    gps: { toggle: (order, mode) => toggles.push([order.id, mode]) },
  });
  const disabledDelivery = buttons(card(view, row));
  assert.ok(!disabledDelivery.some((button) => button.props.title === t.delivery.completeDeliveryPin));
  assert.ok(!disabledDelivery.some((button) => button.props.title === t.delivery.simulateLiveRide));
  const eligible = { ...row, allowed_actions: ['deliver'], action_hold: null };
  const canDeliver = buttons(card(view, eligible));
  assert.ok(canDeliver.some((button) => button.props.title === t.delivery.completeDeliveryPin));
  assert.ok(!buttons(card(view, { ...eligible, tracking_context: null }))
    .some((button) => button.props.title === t.delivery.simulateLiveRide));
  const demo = canDeliver.find((button) => button.props.title === t.delivery.simulateLiveRide);
  assert.ok(demo, 'indoor simulation is available with a current eligible tracking context');
  await demo.props.onPress();
  assert.deepEqual(toggles, [[row.id, 'demo']]);
});

test('rider completion sends four PIN digits and requires explicit COD collection only for cash orders', async () => {
  const syntheticPin = ['0','1','2','3'].join('');
  const active = { ...base, status: 'out_for_delivery', allowed_actions: ['deliver'] };
  const submissions = [];
  async function submit(order, codCollected) {
    const { view, t } = screen('RiderDashboardScreen', {
      deliveries: [order], loading: false, deliverOrderId: order.id,
      pinInput: syntheticPin, codCollected,
    }, { service: {
      riderDeliverOrder: async (id, payload) => { submissions.push([id, { ...payload }]); },
      fetchRiderProfile: async () => null,
      fetchRiderDeliveries: async () => [],
    } });
    const button = buttons(view).find((node) => node.props.title === t.delivery.confirmDeliveryCta);
    assert.ok(button);
    await button.props.onPress();
  }
  await submit(active, false);
  assert.equal(submissions.length, 0);
  await submit(active, true);
  assert.deepEqual(submissions, [[base.id, { otp: syntheticPin, cod_collected: true }]]);
  const wallet = { ...active, payment_method: 'khalti', payment_status: 'paid', is_paid: true };
  await submit(wallet, false);
  assert.deepEqual(submissions[1], [base.id, { otp: syntheticPin }]);
});

test('delivery PIN throttle defers only the affected order and suppresses duplicate submissions', async () => {
  const active = { ...base, status: 'out_for_delivery', allowed_actions: ['deliver'] };
  const other = { ...active, id: active.id + 1 };
  const syntheticPin = ['0', '1', '2', '3'].join('');
  let now = 100000;
  const Clock = class extends Date { static now() { return now; } };
  const defaults = { deliveries: [active, other], loading: false, pinInput: syntheticPin, codCollected: true };
  const calls = [];
  let reject;
  const service = {
    riderDeliverOrder(id) { calls.push(id); return new Promise((_resolve, rejectRequest) => { reject = rejectRequest; }); },
    fetchRiderProfile: async () => null,
    fetchRiderDeliveries: async () => [active, other],
  };
  const open = (id, retry = {}) => screen('RiderDashboardScreen', {
    ...defaults, deliverOrderId: id, pinRetryByOrder: retry, pinNow: now,
  }, { service, Date: Clock });
  const confirm = ({ view, t }) => buttons(view).find((node) => node.props.title === t.delivery.confirmDeliveryCta);

  const first = open(active.id);
  const press = confirm(first).props.onPress;
  const attempted = press();
  await press();
  assert.deepEqual(calls, [active.id]);
  reject({ response: { status: 429, headers: { 'retry-after': '7' } } });
  await attempted;
  assert.equal(first.set.pinInput, '');
  assert.equal(first.set.pinRetryByOrder({})[active.id], 107000);
  const retry = first.set.pinRetryByOrder({});

  const waiting = open(active.id, retry);
  assert.equal(confirm(waiting).props.disabled, true);
  assert.ok(elements(waiting.view, ({ children }) => children.includes('Try again in 7 seconds')).length);
  await confirm(waiting).props.onPress();
  assert.deepEqual(calls, [active.id]);

  const available = open(other.id, retry);
  assert.equal(confirm(available).props.disabled, false);
  now = 107000;
  const expired = open(active.id, retry);
  assert.equal(confirm(expired).props.disabled, false);
});

test('delivery PIN responses from a previous account do not set a cooldown and dismissal clears the proof', async () => {
  const active = { ...base, status: 'out_for_delivery', allowed_actions: ['deliver'] };
  let sessionActive = true;
  let reject;
  const { view, set, t } = screen('RiderDashboardScreen', {
    deliveries: [active], deliverOrderId: active.id, loading: false,
    pinInput: ['0', '1', '2', '3'].join(''), codCollected: true,
  }, {
    isAuthSessionCurrent: () => sessionActive,
    service: { riderDeliverOrder: () => new Promise((_resolve, rejectRequest) => { reject = rejectRequest; }) },
  });
  const submit = buttons(view).find((node) => node.props.title === t.delivery.confirmDeliveryCta);
  const attempted = submit.props.onPress();
  sessionActive = false;
  reject({ response: { status: 429, headers: { 'retry-after': '20' } } });
  await attempted;
  assert.equal(set.pinRetryByOrder, undefined);
  assert.equal(set.deliverModalError, '');
  const deliveryModal = elements(view, (node) => node.tag === 'Modal')
    .find((modal) => buttons(modal).some((button) => button.props.title === t.delivery.confirmDeliveryCta));
  buttons(deliveryModal).find((node) => node.props.title === t.common.cancel).props.onPress();
  assert.equal(set.pinInput, '');
  assert.equal(set.codCollected, false);
  assert.equal(set.deliverOrderId, null);
});

test('seller shop pickup uses its dedicated route and an explicit COD cash action', async () => {
  const posts = [];
  const client = { post: async (url, payload) => {
    posts.push([url, { ...payload }]);
    return { data: {} };
  }};
  const service = orderService(client);

  async function complete(row, expectedConfirm) {
    const alerts = [];
    const { view, t } = screen('SellerOrdersScreen', { orders: [row], loading: false }, {
      service: { ...service, getSellerOrdersWithDetails: async () => [] },
      alert: (...args) => alerts.push(args),
    });
    const pickup = buttons(card(view, row)).find((node) => node.props.title === t.orders.completeShopPickup);
    assert.ok(pickup, 'shop pickup action is visible');
    const existingPosts = posts.length;
    pickup.props.onPress();
    assert.equal(posts.length, existingPosts, 'opening the confirmation sends no request');
    assert.equal(alerts.length, 1);
    const choice = alerts[0][2].find((action) => action.text === t.orders[expectedConfirm]);
    assert.ok(choice, 'completion is a clearly labeled explicit confirmation');
    await choice.onPress();
    assert.equal(posts.length, existingPosts + 1);
  }

  const pickup = { ...base, fulfillment_type: 'pickup', status: 'packed', allowed_actions: ['complete_pickup'] };
  await complete(pickup, 'confirmPickupCashAndHandoff');
  assert.deepEqual(posts[0], ['/orders/12/complete-pickup/', { cod_collected: true }]);
  const wallet = { ...pickup, payment_method: 'khalti', payment_status: 'paid', is_paid: true };
  await complete(wallet, 'confirmPickupHandoff');
  assert.deepEqual(posts[1], ['/orders/12/complete-pickup/', {}]);
});
