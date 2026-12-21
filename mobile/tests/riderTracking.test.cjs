const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = (file) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
const compiled = new Map();
function load(file, imports, globals = {}) {
  if (!compiled.has(file)) {
    const js = ts.transpileModule(source(file), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    }).outputText;
    compiled.set(file, new vm.Script(js, { filename: file }));
  }
  const exports = {};
  compiled.get(file).runInNewContext({
    exports, AbortController, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
  });
  return exports;
}

const theme = load('constants/theme.ts', { 'react-native': { Easing: { bezier: () => null } } });
const i18n = load('i18n/en.ts', {}).en;

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const isAxiosError = (error) => Boolean(error?.response);
const httpError = (status) => ({ response: { status } });
const baseTime = Date.parse('2026-03-01T12:00:00.000Z');
const iso = (ms) => new Date(baseTime + ms).toISOString();
const markerType = 'LiveRiderMap';

function clock() {
  let now = 0;
  let next = 0;
  const timers = new Map();
  const schedule = (run, delay, interval) => {
    const id = ++next;
    timers.set(id, { id, run, due: now + delay, delay, interval });
    return id;
  };
  return {
    performance: { now: () => now },
    Date: class extends Date { static now() { return baseTime + now; } },
    setInterval: (run, delay) => schedule(run, delay, true),
    setTimeout: (run, delay) => schedule(run, delay, false),
    clearInterval: (id) => timers.delete(id),
    clearTimeout: (id) => timers.delete(id),
    moveTo(until) {
      for (;;) {
        const upcoming = [...timers.values()].filter((timer) => timer.due <= until)
          .sort((a, b) => a.due - b.due || a.id - b.id)[0];
        if (!upcoming) break;
        now = upcoming.due;
        if (upcoming.interval) upcoming.due += upcoming.delay;
        else timers.delete(upcoming.id);
        upcoming.run();
      }
      now = until;
    },
  };
}

function hookHost() {
  let index = 0;
  let effects;
  const hooks = [];
  const sameDeps = (left, right) => left && right && left.length === right.length
    && left.every((value, i) => Object.is(value, right[i]));
  const mountEffect = (effect, deps) => {
    const position = index++;
    if (sameDeps(hooks[position]?.deps, deps)) return;
    effects.push(() => {
      hooks[position]?.cleanup?.();
      hooks[position] = { deps, cleanup: effect() };
    });
  };
  const react = {
    createElement: (type, props = {}, ...children) => ({ type, props: props || {}, children }),
    useRef(initial) {
      const position = index++;
      return hooks[position] ||= { current: initial };
    },
    useState(initial) {
      const position = index++;
      if (!(position in hooks)) hooks[position] = typeof initial === 'function' ? initial() : initial;
      return [hooks[position], (value) => {
        hooks[position] = typeof value === 'function' ? value(hooks[position]) : value;
      }];
    },
    useEffect: mountEffect,
    useLayoutEffect: mountEffect,
    useMemo: (factory) => factory(),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  };
  react.useCallback = (callback, deps) => {
    const position = index++;
    if (!sameDeps(hooks[position]?.deps, deps)) hooks[position] = { deps, callback };
    return hooks[position].callback;
  };
  return {
    react,
    render(component, ...args) {
      index = 0;
      effects = [];
      const result = component(...args);
      effects.forEach((effect) => effect());
      return result;
    },
    unmount() {
      hooks.forEach((hook) => hook?.cleanup?.());
      hooks.length = 0;
    },
  };
}

function find(node, predicate) {
  if (!node || typeof node !== 'object') return undefined;
  if (predicate(node)) return node;
  for (const child of Array.isArray(node) ? node : node.children || []) {
    const result = find(child, predicate);
    if (result) return result;
  }
  return undefined;
}

const appState = () => {
  const observers = new Set();
  return {
    currentState: 'active',
    addEventListener(_name, listener) {
      observers.add(listener);
      return { remove: () => observers.delete(listener) };
    },
    move(state) {
      this.currentState = state;
      for (const listener of observers) listener(state);
    },
  };
};
const fixture = (id = 7, more = {}) => ({
  order_id: id, status: 'out_for_delivery', fulfillment_type: 'delivery',
  allowed_actions: [], action_hold: null, payment_method: 'cod', payment_status: 'pending',
  delivery_otp: null, tracking_events: [], assigned_at: iso(-60000), picked_up_at: iso(-45000),
  delivered_at: null, tracking_state: 'live', server_time: iso(0),
  location: {
    latitude: '26.663', longitude: '87.274', sampled_at: iso(0), received_at: iso(0),
    expires_at: iso(30000), source: 'device',
  },
  ...more,
});

function buyerHarness(role = 'customer', personal) {
  const host = hookHost();
  const timer = clock();
  const requests = [];
  const phoneUrls = [];
  const AppState = appState();
  const auth = { user: { id: 31, role }, authSession: 3 };
  let currentSession = 3;
  let focused = true;
  const ui = Object.fromEntries(['AppIcon', 'Button', 'Card', 'EmptyState', 'ErrorState', 'SkeletonCard'].map((key) => [key, key]));
  const screen = load('screens/OrderTrackingScreen.tsx', {
    react: host.react,
    axios: { isAxiosError },
    'react-native': {
      AppState, Linking: { openURL: async (url) => { phoneUrls.push(url); } },
      RefreshControl: 'RefreshControl', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
      StyleSheet: { create: (styles) => styles },
    },
    '@react-navigation/native': { useIsFocused: () => focused },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    '../components/auth/AuthChrome': { FeedbackBanner: 'FeedbackBanner' },
    '../components/orders/LiveRiderMap': { LiveRiderMap: markerType },
    '../components/orders/useRiderGps': { useTrackingForeground: () => AppState.currentState === 'active' },
    '../components/orders/OrderCards': {
      OrderProgressTracker: 'OrderProgressTracker',
      OrderPaymentBadge: 'OrderPaymentBadge', OrderStatusBadge: 'OrderStatusBadge',
    },
    '../components/ui': ui, '../constants/theme': theme,
    '../context/AuthContext': { useAuth: () => auth },
    '../context/LanguageContext': { useLanguage: () => ({ t: i18n, language: 'en' }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES.crimson, isDark: false }) },
    '../services/apiClient': { isAuthSessionCurrent: (expected) => expected === currentSession },
    '../services/orderService': {
      fetchOrderTracking(orderId, scope) {
        const response = deferred();
        requests.push({ orderId, scope, ...response });
        return response.promise;
      },
    },
    '../utils/bsCalendar': { toNepaliDigits: String },
    '../utils/errorMessages': { extractReadableError: (_error, fallback) => fallback },
  }, timer).default;
  const wrapper = (orderId = 7) => screen({ route: { params: { orderId, personal } } });
  const view = wrapper();
  const hasMarker = (tree) => Boolean(find(tree, (node) => node.type === markerType));
  const render = () => host.render(view.type, view.props);
  render();
  return {
    timer, requests, phoneUrls, AppState, auth, wrapper, render, hasMarker,
    unmount: host.unmount,
    setFocused: (value) => { focused = value; },
    setSession: (value) => { currentSession = value; },
    refresh(tree) {
      const scroll = find(tree, (node) => node.type === 'ScrollView');
      scroll.props.refreshControl.props.onRefresh();
    },
  };
}

test('buyer marker expires independently while polls fail or hang', async () => {
  const buyer = buyerHarness();
  buyer.requests[0].resolve(fixture());
  await flush();
  assert.equal(buyer.hasMarker(buyer.render()), true);
  buyer.timer.moveTo(5000);
  buyer.requests[1].reject(new Error('offline'));
  await flush();
  buyer.timer.moveTo(29998);
  assert.equal(buyer.hasMarker(buyer.render()), true);
  assert.equal(buyer.requests.length, 3, 'a hanging poll is not overlapped');
  buyer.timer.moveTo(30000);
  assert.equal(buyer.hasMarker(buyer.render()), false);
  buyer.unmount();
});

test('a late poll cannot replace an ended response or restart polling', async () => {
  const buyer = buyerHarness();
  buyer.requests[0].resolve(fixture());
  await flush();
  const live = buyer.render();
  buyer.timer.moveTo(5000);
  buyer.refresh(live);
  assert.equal(buyer.requests[1].scope.signal.aborted, true);
  buyer.requests[2].resolve(fixture(7, { status: 'delivered', tracking_state: 'ended' }));
  await flush();
  buyer.requests[1].resolve(fixture(7, { server_time: iso(5000) }));
  await flush();
  assert.equal(buyer.hasMarker(buyer.render()), false);
  buyer.timer.moveTo(60000);
  assert.equal(buyer.requests.length, 3);
  buyer.unmount();
});

test('route, account, role, logout, focus and background retire the scope of an old response', async () => {
  const buyer = buyerHarness();
  const originalKey = buyer.wrapper().props.key;
  assert.notEqual(buyer.wrapper(8).props.key, originalKey);
  buyer.auth.user = { id: 32, role: 'customer' };
  assert.notEqual(buyer.wrapper().props.key, originalKey);
  buyer.auth.user = { id: 31, role: 'seller' };
  assert.notEqual(buyer.wrapper().props.key, originalKey);
  buyer.auth.user = null;
  assert.equal(buyer.wrapper(), null);
  buyer.auth.user = { id: 31, role: 'customer' };
  buyer.setFocused(false);
  assert.equal(buyer.wrapper(), null);
  buyer.setFocused(true);
  buyer.AppState.move('background');
  assert.equal(buyer.wrapper(), null);
  buyer.AppState.move('active');
  buyer.setSession(4);
  assert.equal(buyer.wrapper(), null);
  buyer.unmount();
  assert.equal(buyer.requests[0].scope.signal.aborted, true);
  buyer.requests[0].resolve(fixture());
  await flush();
  assert.equal(buyer.hasMarker(buyer.render()), false);
});

test('buyer ignores cross-order, held, terminal, pickup and legacy location payloads', async () => {
  const denied = [
    fixture(8),
    fixture(7, { action_hold: 'review_required' }),
    fixture(7, { status: 'delivered' }),
    fixture(7, { fulfillment_type: 'pickup' }),
    fixture(7, { location: undefined, delivery_partner: { current_lat: '26', current_lng: '87' } }),
  ];
  for (const data of denied) {
    const buyer = buyerHarness();
    buyer.requests[0].resolve(data);
    await flush();
    assert.equal(buyer.hasMarker(buyer.render()), false);
    buyer.unmount();
  }
});

test('authorization denial clears a fresh marker and stops requests', async () => {
  const buyer = buyerHarness();
  buyer.requests[0].resolve(fixture());
  await flush();
  assert.equal(buyer.hasMarker(buyer.render()), true);
  buyer.timer.moveTo(5000);
  buyer.requests[1].reject(httpError(403));
  await flush();
  assert.equal(buyer.hasMarker(buyer.render()), false);
  buyer.timer.moveTo(60000);
  assert.equal(buyer.requests.length, 2);
  buyer.unmount();
});

const assignment = 'a'.repeat(43);
const riderJob = (more = {}) => ({
  id: 7, status: 'out_for_delivery', fulfillment_type: 'delivery',
  tracking_context: assignment, assigned_at: iso(-60000), picked_up_at: iso(-45000),
  shop_location: { latitude: 26.66, longitude: 87.27 }, ...more,
});

function riderHarness() {
  const host = hookHost();
  const timer = clock();
  const AppState = appState();
  const posts = [];
  const calls = { permissions: 0, watches: 0, removed: 0, refreshes: 0 };
  let authorized = [riderJob()];
  let currentSession = 3;
  const scenario = {
    permission: async () => ({ granted: true }),
    permissionStatus: async () => ({ granted: true }),
    watch: async () => ({ remove() { calls.removed++; } }),
    refresh: async () => authorized,
    send: async () => ({ received_at: iso(0) }),
  };
  const orderService = load('services/orderService.ts', {
    './apiClient': {
      async post(url, payload, scope) {
        posts.push({ url, payload, scope });
        return { data: await scenario.send() };
      },
    },
    '../constants/config': { API_ENDPOINTS: {
      orderRiderGps: (id) => `/api/orders/${id}/rider-gps/`,
      orderRiderLocation: (id) => `/api/orders/${id}/rider-location/`,
    } },
  });
  const { useRiderGps } = load('components/orders/useRiderGps.ts', {
    react: host.react,
    axios: { isAxiosError },
    'react-native': { AppState },
    'expo-location': {
      Accuracy: { Balanced: 3 },
      requestForegroundPermissionsAsync() { calls.permissions++; return scenario.permission(); },
      getForegroundPermissionsAsync() { return scenario.permissionStatus(); },
      watchPositionAsync(_options, next) {
        calls.watches++;
        calls.position = next;
        return scenario.watch();
      },
    },
    '../../services/apiClient': { isAuthSessionCurrent: (expected) => currentSession === expected },
    '../../services/orderService': orderService,
  }, timer);
  const refresh = (signal) => { calls.refreshes++; return scenario.refresh(signal); };
  return {
    render: () => host.render(useRiderGps, authorized, 3, refresh),
    unmount: host.unmount, posts, calls, scenario, timer, AppState, orderService,
    setDeliveries: (next) => { authorized = next; },
    switchAccount: () => { currentSession++; },
  };
}

test('foreground GPS checks current assignment before requesting permission and handles denial', async () => {
  const rider = riderHarness();
  const job = riderJob();
  rider.scenario.refresh = async () => [riderJob({ tracking_context: null })];
  await rider.render().toggle(job, 'gps');
  assert.equal(rider.calls.permissions, 0);
  assert.equal(rider.render().error.reason, 'ineligible');
  rider.scenario.refresh = async () => [job];
  rider.scenario.permission = async () => ({ granted: false });
  await rider.render().toggle(job, 'gps');
  assert.equal(rider.calls.permissions, 1);
  assert.equal(rider.calls.watches, 0);
  assert.equal(rider.render().error.reason, 'permission');
  rider.unmount();
});

test('a native watch resolving after stop is removed and late callbacks cannot upload', async () => {
  const rider = riderHarness();
  const watch = deferred();
  rider.scenario.watch = () => watch.promise;
  const starting = rider.render().toggle(riderJob(), 'gps');
  await flush();
  assert.equal(rider.calls.watches, 1);
  rider.render().stop(7);
  watch.resolve({ remove() { rider.calls.removed++; } });
  await starting;
  rider.calls.position({ timestamp: baseTime + 5000, coords: { latitude: 26, longitude: 87 } });
  assert.equal(rider.calls.removed, 1);
  assert.deepEqual(rider.posts, []);
  rider.unmount();
});

test('device GPS submits capture time and scoped order context, then stops after account switch', async () => {
  const rider = riderHarness();
  await rider.render().toggle(riderJob(), 'gps');
  rider.calls.position({ timestamp: baseTime - 2000, coords: { latitude: 26.1234567, longitude: 87, accuracy: 12 } });
  await flush();
  assert.equal(rider.posts[0].url, '/api/orders/7/rider-gps/');
  assert.deepEqual(JSON.parse(JSON.stringify(rider.posts[0].payload)), {
    latitude: '26.123457', longitude: '87.000000', sampled_at: iso(-2000),
    source: 'device', tracking_context: assignment,
  });
  assert.equal(rider.posts[0].scope.authSession, 3);
  rider.switchAccount();
  rider.calls.position({ timestamp: baseTime + 4000, coords: { latitude: 27, longitude: 88 } });
  assert.equal(rider.posts.length, 1);
  rider.unmount();
  assert.equal(rider.posts[0].scope.signal.aborted, true);
  assert.equal(rider.calls.removed, 1);
});

test('demo uses the same order-scoped request, then reassignment prevents further sends', async () => {
  const rider = riderHarness();
  await rider.render().toggle(riderJob(), 'demo');
  await flush();
  assert.equal(rider.calls.permissions, 0);
  assert.equal(rider.posts[0].url, '/api/orders/7/rider-gps/');
  assert.equal(rider.posts[0].payload.source, 'demo');
  assert.equal(rider.posts[0].payload.tracking_context, assignment);
  assert.equal(rider.posts[0].scope.authSession, 3);
  rider.setDeliveries([riderJob({ tracking_context: 'b'.repeat(43) })]);
  rider.render();
  rider.timer.moveTo(16000);
  assert.equal(rider.posts.length, 1);
  assert.equal(rider.posts[0].scope.signal.aborted, true);
  assert.equal(rider.render().sharing, null);
  rider.unmount();
});

test('an expired authorization check and backgrounding close timers and in-flight sends', async () => {
  const rider = riderHarness();
  await rider.render().toggle(riderJob(), 'demo');
  await flush();
  rider.scenario.refresh = () => deferred().promise;
  rider.timer.moveTo(15000);
  assert.equal(rider.render().sharing, null);
  assert.equal(rider.posts[0].scope.signal.aborted, true);
  rider.scenario.refresh = async () => [riderJob()];
  await rider.render().toggle(riderJob(), 'gps');
  rider.AppState.move('background');
  assert.equal(rider.render().sharing, null);
  assert.equal(rider.calls.removed, 1);
  rider.unmount();
});

test('the local rider view updates markers without calling an external service', () => {
  const { react } = hookHost();
  const outbound = [];
  const attempted = (...values) => { outbound.push(values); };
  const { LiveRiderMap } = load('components/orders/LiveRiderMap.tsx', {
    react,
    'react-native': { StyleSheet: { create: (styles) => styles }, Text: 'Text', View: 'View', Linking: { openURL: attempted } },
    '../../constants/theme': theme,
    '../../context/LanguageContext': { useLanguage: () => ({ t: i18n }) },
    '../../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES.crimson }) },
    '../ui': { AppIcon: 'AppIcon', Card: 'Card' },
  }, { fetch: attempted, XMLHttpRequest: attempted, WebSocket: attempted });
  const render = (latitude) => LiveRiderMap({
    latitude, longitude: 87.27, source: 'demo',
    shopLocation: { latitude: 26.66, longitude: 87.27 },
  });
  const riderMarker = (tree) => find(tree, (node) => Array.isArray(node.props?.style)
    && node.props.style[1]?.top !== undefined
    && node.children.some((child) => child?.props?.name === 'motorbike'));
  const start = riderMarker(render(26.66));
  const next = riderMarker(render(26.662));
  assert.notEqual(start.props.style[1].top, next.props.style[1].top);
  assert.deepEqual(outbound, []);
  assert.ok(find(render(26.661), (node) => node.children?.includes('Simulated rider location')));
});

function dashboardHarness({ available = true } = {}) {
  const host = hookHost();
  const AppState = appState();
  const timer = clock();
  const calls = [];
  const gpsPosts = [];
  const listRequests = [];
  const publishedResult = { status: 'delivered', tracking_context: null, allowed_actions: [] };
  const rider = riderJob({
    shop_name: 'Synthetic shop', shop_city: 'Demo city', shop_phone: '5550101',
    customer_name: 'Synthetic buyer', delivery_address: 'Synthetic street', delivery_phone: '5550102',
    items: [], payment_method: 'cod', payment_status: 'pending',
    allowed_actions: ['deliver'], total: '200.00',
    placed_at: iso(-60000), is_paid: false,
  });
  const finished = { ...rider, id: 8, ...publishedResult };
  let rows = [rider, finished];
  let focused = true;
  let currentSession = 3;
  const scenario = {
    async list() { return rows; },
    async profile() { return { is_available: available }; },
    async complete(id, payload, scope) {
      calls.push({ id, payload: { ...payload }, session: scope.authSession });
      const next = { ...rider, ...publishedResult };
      rows = rows.map((order) => order.id === id ? next : order);
      return next;
    },
  };
  const service = {
    fetchRiderDeliveries(scope) {
      listRequests.push(scope);
      return scenario.list();
    },
    fetchRiderProfile: () => scenario.profile(),
    requiresCodCollection: (order) => order.payment_method === 'cod',
    riderDeliverOrder: (...args) => scenario.complete(...args),
    riderSendGps: async (id, payload, scope) => { gpsPosts.push({ id, payload, scope }); },
  };
  const session = { isAuthSessionCurrent: (expected) => expected === currentSession };
  const ui = Object.fromEntries(
    ['AppIcon', 'Button', 'Card', 'EmptyState', 'ErrorState', 'ProfileAvatarButton', 'ScreenHeader',
      'SkeletonCard', 'TextInput'].map((key) => [key, key]),
  );
  const tracking = load('components/orders/useRiderGps.ts', {
    react: host.react, 'react-native': { AppState }, axios: { isAxiosError }, 'expo-location': {},
    '../../services/apiClient': session, '../../services/orderService': service,
  }, timer);
  const dashboardScreen = load('screens/RiderDashboardScreen.tsx', {
    react: host.react,
    axios: { isAxiosError },
    'react-native': {
      AppState, Platform: { OS: 'ios' }, StyleSheet: { create: (styles) => styles },
      FlatList: 'FlatList', Pressable: 'Pressable', Modal: 'Modal', View: 'View', Text: 'Text',
    },
    '@react-navigation/native': { useIsFocused: () => focused },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    '../components/auth/AuthChrome': { FeedbackBanner: 'FeedbackBanner' },
    '../components/orders/OrderCards': {
      OrderItemsSummary: 'OrderItemsSummary', OrderPaymentBadge: 'OrderPaymentBadge', OrderStatusBadge: 'OrderStatusBadge',
    },
    '../components/orders/useRiderGps': tracking,
    '../components/ui': ui,
    '../constants/theme': theme,
    '../context/AuthContext': { useAuth: () => ({ user: { id: 17, role: 'delivery' }, authSession: 3 }) },
    '../context/LanguageContext': { useLanguage: () => ({ t: i18n, language: 'en' }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES.crimson }) },
    '../services/apiClient': session,
    '../services/orderService': service,
    '../utils/bsCalendar': { toNepaliDigits: String },
    '../utils/errorMessages': { extractReadableError: (_error, fallback) => fallback },
    '../utils/marketplaceUtils': { formatCurrencyNPR: String, localizeCity: (value) => value || '' },
  }, timer).default;
  let mounted;
  const render = () => {
    const dashboard = dashboardScreen();
    if (!dashboard) {
      if (mounted) host.unmount();
      mounted = false;
      return null;
    }
    mounted = true;
    return host.render(dashboard.type, dashboard.props);
  };
  const button = (tree, title) => find(tree, (node) => node.type === 'Button' && node.props.title === title);
  const list = (tree) => find(tree, (node) => node.type === 'FlatList');
  const fillPin = (order, input = '0123') => {
    button(list(render()).props.renderItem({ item: order }), i18n.delivery.completeDeliveryPin).props.onPress();
    find(render(), (node) => node.type === 'TextInput' && node.props.label === i18n.delivery.enterPinLabel)
      .props.onChangeText(input);
  };
  return {
    render, timer, calls, gpsPosts, listRequests, scenario, rider, finished, fillPin, button, list,
    unmount: host.unmount,
    AppState,
    setFocused: (value) => { focused = value; },
    revokeSession: () => { currentSession++; },
    setRows: (next) => { rows = next; },
    getRows: () => rows,
  };
}

test('rider dashboard hides legacy recipient details in history and preserves the PIN and COD checks', async () => {
  const { render, calls, rider, finished, button, unmount } = dashboardHarness();
  render();
  await flush();
  let screen = render();
  const list = find(screen, (node) => node.type === 'FlatList');
  const historical = list.props.renderItem({ item: finished });
  assert.equal(find(historical, (node) => node.children?.includes('Synthetic street')), undefined);
  assert.equal(find(historical, (node) => node.props?.accessibilityLabel === i18n.delivery.callCustomer), undefined);

  const row = list.props.renderItem({ item: rider });
  assert.ok(find(row, (node) => node.children?.includes('Synthetic street')));
  button(row, i18n.delivery.completeDeliveryPin).props.onPress();
  screen = render();
  find(screen, (node) => node.type === 'TextInput' && node.props.label === i18n.delivery.enterPinLabel)
    .props.onChangeText('0123');
  screen = render();
  await button(screen, i18n.delivery.confirmDeliveryCta).props.onPress();
  assert.deepEqual(calls, []);
  find(screen, (node) => node.props?.accessibilityRole === 'checkbox').props.onPress();
  screen = render();
  await button(screen, i18n.delivery.confirmDeliveryCta).props.onPress();
  assert.deepEqual(calls, [{ id: 7, payload: { otp: '0123', cod_collected: true }, session: 3 }]);
  unmount();
});

test('completion and manual refresh supersede a pending check without stopping another eligible share', async (t) => {
  for (const action of ['completion', 'refresh']) {
    await t.test(action, async () => {
      const dashboard = dashboardHarness();
      const tracked = { ...dashboard.rider, id: 9, tracking_context: 'b'.repeat(43) };
      const initialRows = [dashboard.rider, tracked];
      dashboard.setRows(initialRows);
      dashboard.render();
      await flush();
      const currentList = () => dashboard.list(dashboard.render());
      const demoControl = () => dashboard.button(
        currentList().props.renderItem({ item: tracked }), i18n.delivery.stopDemoRide,
      );
      dashboard.button(currentList().props.renderItem({ item: tracked }), i18n.delivery.simulateLiveRide).props.onPress();
      await flush();
      assert.ok(demoControl());
      assert.equal(dashboard.gpsPosts[0].id, tracked.id);

      if (action === 'completion') {
        dashboard.fillPin(dashboard.rider);
        find(dashboard.render(), (node) => node.props?.accessibilityRole === 'checkbox').props.onPress();
      }

      const stale = deferred();
      const latest = deferred();
      let requests = 0;
      dashboard.scenario.list = () => {
        requests++;
        if (requests === 1) return stale.promise;
        if (requests === 2) return latest.promise;
        return dashboard.getRows();
      };

      dashboard.timer.moveTo(8000);
      const oldCheck = dashboard.listRequests.at(-1);
      assert.equal(requests, 1);
      let finish;
      if (action === 'completion') {
        finish = dashboard.button(dashboard.render(), i18n.delivery.confirmDeliveryCta).props.onPress();
      } else {
        currentList().props.refreshControl.props.onRefresh();
      }
      await flush();
      assert.equal(oldCheck.signal.aborted, true);
      assert.equal(requests, 2);

      if (action === 'completion') {
        stale.resolve(initialRows.filter((order) => order.id !== tracked.id));
      } else {
        stale.reject(new Error('request aborted'));
      }
      await flush();
      assert.ok(demoControl(), 'superseded list cannot stop the eligible order');
      dashboard.timer.moveTo(9000);
      assert.equal(requests, 2, 'GPS retry does not abort a pending dashboard refresh');

      latest.resolve(dashboard.getRows());
      await finish;
      await flush();
      dashboard.timer.moveTo(10000);
      await flush();
      assert.equal(requests, 3);
      dashboard.timer.moveTo(16000);
      await flush();
      assert.ok(demoControl(), 'a successful recheck extends the original eligibility window');
      assert.equal(dashboard.gpsPosts.at(-1).id, tracked.id);
      if (action === 'completion') {
        assert.ok(currentList().props.data.every((order) => order.id !== dashboard.rider.id),
          'a late pre-completion list cannot restore the completed order to the active tab');
      }
      dashboard.unmount();
    });
  }
});

test('superseded initial checks cannot collect and superseded renewals cannot extend the current deadline', async () => {
  const rider = riderHarness();
  let calls = 0;
  rider.scenario.refresh = async () => ++calls === 2 ? [riderJob()] : 'superseded';
  await rider.render().toggle(riderJob(), 'gps');
  assert.equal(rider.calls.permissions, 0);
  assert.equal(rider.calls.watches, 0);
  assert.equal(rider.render().sharing, null);

  await rider.render().toggle(riderJob(), 'demo');
  await flush();
  assert.equal(rider.posts.length, 1);
  rider.timer.moveTo(8000);
  await flush();
  rider.timer.moveTo(14000);
  await flush();
  assert.equal(rider.render().sharing?.orderId, 7);
  rider.timer.moveTo(15000);
  assert.equal(rider.render().sharing, null);
  assert.equal(rider.posts[0].scope.signal.aborted, true);
  rider.unmount();
});

test('an authoritative missing assignment or request failure ends the current share', async () => {
  for (const latest of [async () => [], async () => { throw new Error('offline'); }]) {
    const rider = riderHarness();
    await rider.render().toggle(riderJob(), 'demo');
    await flush();
    rider.scenario.refresh = latest;
    rider.timer.moveTo(8000);
    await flush();
    assert.equal(rider.render().sharing, null);
    assert.equal(rider.posts[0].scope.signal.aborted, true);
    rider.unmount();
  }
});

test('professional purchase tracking uses buyer scope and the seller work view stays separate', async () => {
  for (const role of ['seller', 'delivery', 'pandit']) {
    const buyer = buyerHarness(role, true);
    assert.equal(buyer.requests[0].scope.params.scope, 'personal');
    buyer.requests[0].resolve(fixture());
    await flush();
    assert.equal(buyer.hasMarker(buyer.render()), true);
    buyer.unmount();
  }
  const seller = buyerHarness('seller');
  assert.equal(seller.requests[0].scope.params, undefined);
  seller.requests[0].resolve(fixture());
  await flush();
  assert.equal(seller.hasMarker(seller.render()), false);
  seller.unmount();
});

test('foreground Deliveries discovers assignments and clears them on reassignment', async () => {
  const dashboard = dashboardHarness();
  dashboard.setRows([]);
  dashboard.render();
  await flush();
  assert.equal(dashboard.list(dashboard.render()).props.data.length, 0);
  dashboard.setRows([dashboard.rider]);
  dashboard.timer.moveTo(29_999);
  assert.equal(dashboard.listRequests.length, 1);
  dashboard.timer.moveTo(30_000);
  await flush();
  assert.equal(dashboard.listRequests.length, 2);
  assert.equal(dashboard.list(dashboard.render()).props.data[0]?.id, dashboard.rider.id);
  dashboard.setRows([]);
  dashboard.timer.moveTo(60_000);
  await flush();
  assert.equal(dashboard.list(dashboard.render()).props.data.length, 0);
  dashboard.unmount();
});

test('assignment polling aborts on background, blur and session loss, and loads on reentry', async () => {
  const dashboard = dashboardHarness();
  dashboard.render();
  await flush();
  dashboard.render();
  const pending = deferred();
  dashboard.scenario.list = () => pending.promise;
  dashboard.timer.moveTo(30_000);
  const oldRequest = dashboard.listRequests.at(-1);
  dashboard.AppState.move('background');
  assert.equal(dashboard.render(), null);
  assert.equal(oldRequest.signal.aborted, true);
  dashboard.timer.moveTo(90_000);
  assert.equal(dashboard.listRequests.length, 2);
  dashboard.scenario.list = async () => [];
  dashboard.AppState.move('active');
  dashboard.render();
  await flush();
  pending.resolve([dashboard.rider]);
  await flush();
  assert.equal(dashboard.listRequests.length, 3);
  assert.equal(dashboard.list(dashboard.render()).props.data.length, 0);
  dashboard.setFocused(false);
  assert.equal(dashboard.render(), null);
  dashboard.timer.moveTo(150_000);
  assert.equal(dashboard.listRequests.length, 3);
  dashboard.setFocused(true);
  dashboard.render();
  await flush();
  assert.equal(dashboard.listRequests.length, 4);
  dashboard.render();
  dashboard.revokeSession();
  assert.equal(dashboard.render(), null);
  dashboard.timer.moveTo(210_000);
  assert.equal(dashboard.listRequests.length, 4);
});

test('unavailable riders use a slower poll and temporary failures back off without clearing the list', async () => {
  const offline = dashboardHarness({ available: false });
  offline.setRows([]);
  offline.render();
  await flush();
  offline.render();
  offline.timer.moveTo(119_999);
  assert.equal(offline.listRequests.length, 1);
  offline.setRows([offline.rider]);
  offline.timer.moveTo(120_000);
  await flush();
  assert.equal(offline.list(offline.render()).props.data[0]?.id, offline.rider.id);
  offline.unmount();

  const dashboard = dashboardHarness();
  dashboard.render();
  await flush();
  dashboard.render();
  dashboard.scenario.list = async () => { throw new Error('offline'); };
  dashboard.timer.moveTo(30_000);
  await flush();
  assert.equal(dashboard.list(dashboard.render()).props.data[0]?.id, dashboard.rider.id);
  dashboard.timer.moveTo(89_999);
  assert.equal(dashboard.listRequests.length, 2);
  dashboard.scenario.list = async () => { throw httpError(403); };
  dashboard.timer.moveTo(90_000);
  await flush();
  assert.equal(dashboard.list(dashboard.render()).props.data.length, 0);
  dashboard.timer.moveTo(300_000);
  assert.equal(dashboard.listRequests.length, 3);
  dashboard.unmount();
});

test('pasted Nepali and mixed PINs preserve a leading zero and submit only four ASCII digits', async () => {
  for (const input of ['०१२३', '०1२3']) {
    const dashboard = dashboardHarness();
    dashboard.render();
    await flush();
    dashboard.fillPin(dashboard.rider, '०१');
    find(dashboard.render(), (node) => node.props?.accessibilityRole === 'checkbox').props.onPress();
    await dashboard.button(dashboard.render(), i18n.delivery.confirmDeliveryCta).props.onPress();
    assert.deepEqual(dashboard.calls, []);
    find(dashboard.render(), (node) => node.type === 'TextInput' && node.props.label === i18n.delivery.enterPinLabel)
      .props.onChangeText(input);
    await dashboard.button(dashboard.render(), i18n.delivery.confirmDeliveryCta).props.onPress();
    assert.deepEqual(dashboard.calls, [{ id: 7, payload: { otp: '0123', cod_collected: true }, session: 3 }]);
    dashboard.unmount();
  }
});

test('tracking marks only evidenced rider milestones and uses shop pickup completion', () => {
  const host = hookHost();
  const { OrderProgressTracker } = load('components/orders/OrderCards.tsx', {
    react: host.react,
    'react-native': { StyleSheet: { create: (styles) => styles }, Text: 'Text', View: 'View' },
    '../ui/AppIcon': { AppIcon: 'AppIcon' },
    '../../constants/theme': theme,
    '../../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES.crimson, isDark: false }) },
    '../../utils/bsCalendar': { toNepaliDigits: String },
    '../../utils/marketplaceUtils': {},
  });
  const { orders: { statuses: statusLabels, progress: labels } } = i18n;
  const progress = (fields) => Array.from(host.render(OrderProgressTracker, {
    order: { fulfillment_type: 'delivery', status: 'packed', ...fields }, labels, statusLabels,
  }).children[0], ({ props }) => props.accessibilityLabel);
  assert.deepEqual(progress({}).slice(2, 6), [
    'Packed, Current step', 'Rider assigned, Upcoming',
    'Rider pickup confirmed, Upcoming', 'Out for Delivery, Upcoming',
  ]);
  assert.deepEqual(progress({ assigned_at: iso(0) }).slice(3, 6), [
    'Rider assigned, Current step', 'Rider pickup confirmed, Upcoming', 'Out for Delivery, Upcoming',
  ]);
  const pickedUp = { assigned_at: iso(0), picked_up_at: iso(1000) };
  assert.deepEqual(progress({ ...pickedUp, status: 'out_for_delivery' }).slice(3), [
    'Rider assigned, Completed', 'Rider pickup confirmed, Completed',
    'Out for Delivery, Current step', 'Delivered, Upcoming',
  ]);
  assert.equal(progress({ ...pickedUp, status: 'delivered' }).at(-1), 'Delivered, Current step');
  assert.deepEqual(progress({ status: 'delivered' }).slice(2), ['Packed, Completed', 'Delivered, Current step']);
  assert.deepEqual(progress({ fulfillment_type: 'pickup', status: 'delivered' }).slice(2), [
    'Ready for pickup, Completed', 'Pickup completed, Current step',
  ]);
});

test('idle polling yields to manual refresh and to GPS eligibility polling', async () => {
  const dashboard = dashboardHarness();
  dashboard.render();
  await flush();
  dashboard.render();
  const pending = deferred();
  dashboard.scenario.list = () => pending.promise;
  dashboard.timer.moveTo(30_000);
  const idleRequest = dashboard.listRequests.at(-1);
  dashboard.timer.moveTo(35_000);
  assert.equal(dashboard.listRequests.length, 2);
  dashboard.scenario.list = async () => dashboard.getRows();
  dashboard.list(dashboard.render()).props.refreshControl.props.onRefresh();
  await flush();
  assert.equal(idleRequest.signal.aborted, true);
  pending.resolve([]);
  await flush();

  const list = dashboard.list(dashboard.render());
  assert.equal(list.props.data[0]?.id, dashboard.rider.id);
  dashboard.button(list.props.renderItem({ item: dashboard.rider }), i18n.delivery.simulateLiveRide).props.onPress();
  await flush();
  dashboard.render();
  const sharingStarted = dashboard.listRequests.length;
  for (const elapsed of [8000, 16000, 24000, 32000, 40000]) {
    dashboard.timer.moveTo(35_000 + elapsed);
    await flush();
    dashboard.render();
  }
  assert.equal(dashboard.listRequests.length, sharingStarted + 5);
  dashboard.unmount();
});

test('starting GPS sharing takes priority over an in-flight idle poll', async () => {
  const dashboard = dashboardHarness();
  dashboard.render();
  await flush();
  dashboard.render();
  const pending = deferred();
  dashboard.scenario.list = () => pending.promise;
  dashboard.timer.moveTo(30_000);
  const idleRequest = dashboard.listRequests.at(-1);
  dashboard.scenario.list = async () => dashboard.getRows();
  const list = dashboard.list(dashboard.render());
  dashboard.button(list.props.renderItem({ item: dashboard.rider }), i18n.delivery.simulateLiveRide).props.onPress();
  await flush();
  assert.equal(idleRequest.signal.aborted, true);
  assert.equal(dashboard.gpsPosts.length, 1);
  pending.resolve([]);
  await flush();
  assert.equal(dashboard.list(dashboard.render()).props.data[0]?.id, dashboard.rider.id);
  dashboard.unmount();
});

test('a transient initial or manual failure retries the full load with bounded delays', async () => {
  const dashboard = dashboardHarness();
  let profileRequests = 0;
  dashboard.scenario.profile = async () => {
    profileRequests++;
    if (profileRequests <= 3) throw httpError(503);
    return { is_available: true };
  };
  dashboard.setRows([]);
  dashboard.render();
  await flush();
  dashboard.render();
  for (const [deadline, requests] of [[30_000, 2], [90_000, 3], [210_000, 4]]) {
    dashboard.timer.moveTo(deadline - 1);
    assert.equal(profileRequests, requests - 1);
    dashboard.timer.moveTo(deadline);
    await flush();
    dashboard.render();
    assert.equal(profileRequests, requests);
  }
  assert.equal(dashboard.list(dashboard.render()).props.data.length, 0);
  dashboard.setRows([dashboard.rider]);
  dashboard.scenario.list = async () => { throw new Error('offline'); };
  dashboard.list(dashboard.render()).props.refreshControl.props.onRefresh();
  await flush();
  dashboard.render();
  dashboard.scenario.list = async () => dashboard.getRows();
  dashboard.timer.moveTo(240_000);
  await flush();
  assert.equal(profileRequests, 6);
  assert.equal(dashboard.list(dashboard.render()).props.data[0]?.id, dashboard.rider.id);
  dashboard.unmount();
});

test('an initial authorization denial does not schedule automatic requests', async () => {
  const dashboard = dashboardHarness();
  dashboard.scenario.list = async () => { throw httpError(403); };
  dashboard.render();
  await flush();
  dashboard.render();
  dashboard.timer.moveTo(240_000);
  assert.equal(dashboard.listRequests.length, 1);
  dashboard.unmount();
});

test('an idle list response cannot displace PIN completion feedback', async () => {
  const dashboard = dashboardHarness();
  dashboard.render();
  await flush();
  dashboard.render();
  dashboard.fillPin(dashboard.rider);
  find(dashboard.render(), (node) => node.props?.accessibilityRole === 'checkbox').props.onPress();
  const get = deferred();
  const complete = deferred();
  dashboard.scenario.list = () => get.promise;
  dashboard.scenario.complete = () => complete.promise;
  dashboard.timer.moveTo(30_000);
  const idleRequest = dashboard.listRequests.at(-1);
  const finish = dashboard.button(dashboard.render(), i18n.delivery.confirmDeliveryCta).props.onPress();
  assert.equal(idleRequest.signal.aborted, true);
  dashboard.render();
  const delivered = { ...dashboard.rider, status: 'delivered', allowed_actions: [] };
  dashboard.scenario.list = async () => [delivered];
  get.resolve([delivered]);
  await flush();
  dashboard.render();
  complete.resolve(delivered);
  await finish;
  const success = i18n.delivery.deliveryCompletedSuccess.replace('{id}', String(delivered.id));
  const header = dashboard.list(dashboard.render()).props.ListHeaderComponent;
  assert.ok(find(header, (node) => node.props?.message === success));
  dashboard.unmount();
});

test('legacy shop pickup status is presented as ready for pickup and is still refreshed', async () => {
  const buyer = buyerHarness();
  const legacy = fixture(7, {
    fulfillment_type: 'pickup', assigned_at: null, picked_up_at: null,
    delivery_otp: null, tracking_state: 'inactive',
    tracking_events: [{ id: 2, event_type: 'out_for_delivery', title: 'Out for Delivery' }],
  });
  buyer.requests[0].resolve(legacy);
  await flush();
  const view = buyer.render();
  assert.equal(find(view, (node) => node.type === 'OrderStatusBadge').props.label, 'Ready for pickup');
  assert.equal(find(view, (node) => node.children?.includes('Out for Delivery')), undefined);
  buyer.timer.moveTo(15_000);
  assert.equal(buyer.requests.length, 2);
  buyer.requests[1].resolve({ ...legacy, status: 'delivered', delivered_at: iso(15_000) });
  await flush();
  assert.equal(find(buyer.render(), (node) => node.type === 'OrderStatusBadge').props.label, 'Pickup completed');
  buyer.unmount();
});

test('a scope denial wins over a temporary full-load error in either order', async () => {
  for (const failures of [
    [{ endpoint: 'profile', status: 503 }, { endpoint: 'list', status: 403 }],
    [{ endpoint: 'profile', status: 403 }, { endpoint: 'list', status: 503 }],
  ]) {
    for (const completionOrder of [failures, [...failures].reverse()]) {
      const dashboard = dashboardHarness();
      const responses = { profile: deferred(), list: deferred() };
      dashboard.scenario.profile = () => responses.profile.promise;
      dashboard.scenario.list = () => responses.list.promise;
      dashboard.render();
      for (const { endpoint, status } of completionOrder) {
        responses[endpoint].reject(httpError(status));
        await flush();
        dashboard.render();
      }
      dashboard.timer.moveTo(240_000);
      assert.equal(dashboard.listRequests.length, 1);
      assert.equal(dashboard.list(dashboard.render()).props.data.length, 0);
      dashboard.unmount();
    }
  }
});
