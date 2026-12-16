const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const axios = require('axios');

function load(file, imports, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, AbortController, URLSearchParams, setTimeout, clearTimeout, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import in ${file}: ${name}`);
      return imports[name];
    },
  });
  return exports;
}

const base = 'http://192.0.2.8:8000';
const endpoint = '/api/marketplace/products/';
const alternate = '/api/marketplace/shops/';
const orderEndpoint = '/api/orders/seller-orders/';
const ids = (rows) => Array.from(rows, (row) => row.id);
const rows = (...values) => values.map((id) => ({ id }));
const page = (count, results, next = null, previous = null) => ({ count, results, next, previous });
const next = (url, number, params = {}) => `${base}${url}?${new URLSearchParams({ ...params, page: number })}`;

function reader(apiClient, getOrderDetail = () => assert.fail('unexpected order detail request'), globals = {}) {
  return load('services/fetchPage.ts', {
    './apiClient': apiClient,
    './orderService': { getOrderDetail },
    '../constants/config': { API_BASE_URL: base },
  }, globals);
}

const request = (page = 1) => ({
  page, authSession: 3, signal: new AbortController().signal,
});

test('reader preserves DRF fields and pins the request to the configured relative endpoint', async () => {
  const params = { search: 'पूजा + = & %', city: 'Itahari', in_stock: false, category: 2, unused: undefined };
  const link = next(endpoint, 2, {
    search: params.search, city: params.city, in_stock: params.in_stock, category: params.category,
  });
  const previous = next(endpoint, 1, { search: params.search });
  const first = page(41, rows(...Array.from({ length: 20 }, (_, i) => i + 1)), link, previous);
  const { fetchPage } = reader({
    async get(url, config) {
      assert.equal(url, endpoint);
      assert.equal(config.authSession, 3);
      const sent = new URL(axios.getUri({ baseURL: base, url, params: config.params }));
      const linked = new URL(link);
      for (const [key, value] of sent.searchParams) {
        assert.equal(value, key === 'page' ? '1' : linked.searchParams.get(key));
      }
      return { data: first };
    },
  });
  const result = await fetchPage(endpoint, params, request());
  assert.deepEqual(ids(result.results), ids(first.results));
  assert.equal(result.count, 41);
  assert.equal(result.next, link);
  assert.equal(result.previous, previous);
  assert.equal(result.nextPage, 2);
});

test('reader rejects malformed, repeated, wrong-context and untrusted continuations', async () => {
  const candidates = [
    'https://other.invalid/api/marketplace/products/?city=Itahari&page=2',
    '//192.0.2.8:8000/api/marketplace/products/?city=Itahari&page=2',
    'http://192.0.2.8:8000@other.invalid/api/marketplace/products/?city=Itahari&page=2',
    `${base}${alternate}?city=Itahari&page=2`,
    `${base}${endpoint}?city=Itahari&page=1`,
    `${base}${endpoint}?city=Itahari&page=3`,
    `${base}${endpoint}?city=Itahari&page=2&page=2`,
    `${base}${endpoint}?city=Damak&page=2`,
    `${base}${endpoint}?city=Itahari&page_size=100&page=2`,
    `${base}${endpoint}?city=%&page=2`,
    `${base}${endpoint}?city=Itahari&page=2#fragment`,
    '',
  ];
  const calls = [];
  let continuation;
  const { fetchPage } = reader({
    async get(url, config) {
      calls.push({ url, config });
      return { data: page(25, rows(1), continuation) };
    },
  });
  for (continuation of candidates) {
    await assert.rejects(fetchPage(endpoint, { city: 'Itahari' }, request()));
  }
  assert.equal(calls.length, candidates.length);
  assert.ok(calls.every(({ url, config }) => url === endpoint && config.params.page === 1));
  continuation = `${endpoint}?city=Itahari&page=2`;
  assert.equal((await fetchPage(endpoint, { city: 'Itahari' }, request())).nextPage, 2);
});

test('reader rejects an extra raw equals even when the native query parser truncates it', async () => {
  class NativeLikeURLSearchParams extends URLSearchParams {
    constructor(query) {
      super(query.split('&').map((pair) => pair.split('=').slice(0, 2).join('=')).join('&'));
    }
  }
  const params = { search: 'पूजा + = & %' };
  const valid = next(endpoint, 2, params);
  let link = valid + '=extra';
  assert.equal(new NativeLikeURLSearchParams(link.split('?')[1]).get('page'), '2');
  const { fetchPage } = reader({
    get: async () => ({ data: page(21, rows(1), link) }),
  }, undefined, { URLSearchParams: NativeLikeURLSearchParams });
  await assert.rejects(fetchPage(endpoint, params, request()), /Invalid page continuation/);
  link = valid;
  assert.equal((await fetchPage(endpoint, params, request())).nextPage, 2);
});

test('order enrichment retains count and pagination and reads only each unique current page ID with the same session and signal', async () => {
  const attempted = [];
  const params = { status: 'packed' };
  const sent = request(2);
  const nextLink = next(orderEndpoint, 3, params);
  const { fetchOrderDetailPage } = reader(
    { get: async () => ({ data: page(45, rows(21, 21, 22), nextLink) }) },
    async (id, scope) => {
      attempted.push({ id, ...scope });
      return { id, allowed_actions: ['assign_rider'] };
    },
  );
  const result = await fetchOrderDetailPage(orderEndpoint, params, sent);
  assert.deepEqual(ids(result.results), [21, 22]);
  assert.deepEqual(attempted, [21, 22].map((id) => ({ id, signal: sent.signal, authSession: 3 })));
  assert.equal(result.count, 45);
  assert.equal(result.nextPage, 3);
});

function reactHost() {
  let index = 0;
  let effects;
  const hooks = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  function useEffect(effect, deps) {
    const at = index++;
    if (same(hooks[at]?.deps, deps)) return;
    effects.push(() => {
      hooks[at]?.cleanup?.();
      hooks[at] = { deps, cleanup: effect() };
    });
  }
  return {
    react: {
      createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
      useRef(initial) { return hooks[index++] ??= { current: initial }; },
      useState(initial) {
        const at = index++;
        if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial;
        return [hooks[at], (value) => { hooks[at] = value; }];
      },
      useCallback(fn, deps) {
        const at = index++;
        if (!same(hooks[at]?.deps, deps)) hooks[at] = { fn, deps };
        return hooks[at].fn;
      },
      useEffect,
      useLayoutEffect: useEffect,
      useMemo: (factory) => factory(),
    },
    render(component) {
      index = 0;
      effects = [];
      const result = component();
      effects.forEach((effect) => effect());
      return result;
    },
    unmount() { hooks.forEach((slot) => slot?.cleanup?.()); },
  };
}

function harness() {
  const host = reactHost();
  let focused = true;
  let currentSession = 3;
  let timerId = 0;
  const timers = new Map();
  const auth = { authSession: 3, user: { id: 40, role: 'customer' } };
  const calls = [];
  const loaded = reader({
    get(url, config) {
      return new Promise((resolve, reject) => {
        calls.push({ url, config, resolve: (data) => resolve({ data }), reject });
      });
    },
  });
  const { usePagedCollection } = load('hooks/usePagedCollection.ts', {
    axios,
    react: host.react,
    '@react-navigation/native': { useIsFocused: () => focused },
    '../context/AuthContext': { useAuth: () => auth },
    '../services/apiClient': { isAuthSessionCurrent: (expected) => expected === currentSession },
    '../services/fetchPage': loaded,
  }, {
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  let inputs = [endpoint, {}, { protected: true }];
  return {
    ...host, usePagedCollection, auth, calls,
    show: (...args) => {
      if (args.length > 0) inputs = args;
      return host.render(() => usePagedCollection(...inputs));
    },
    focus: (value) => { focused = value; },
    session: (value) => { currentSession = value; },
    flushTimers() {
      for (const [id, run] of [...timers]) { timers.delete(id); run(); }
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const fullPage = Array.from({ length: 20 }, (_, i) => i + 1);

test('more pages are explicit, deduplicated, filter-scoped, and end at the last partial page', async () => {
  const h = harness();
  const params = { city: 'Damak', search: 'पूजा', ordering: 'price' };
  assert.equal(h.show(endpoint, params, { protected: true }).loading, true);
  h.calls[0].resolve(page(41, rows(...fullPage), next(endpoint, 2, params)));
  await flush();
  let list = h.show();
  assert.equal(list.count, 41);
  assert.deepEqual(ids(list.items), fullPage);
  void list.loadMore();
  void list.loadMore();
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[1].config.params.page, 2);
  assert.deepEqual({ ...h.calls[1].config.params }, { ...params, page: 2 });
  assert.equal(h.show().loadingMore, true);
  assert.deepEqual(ids(h.show().items), fullPage);
  h.calls[1].resolve(page(41, rows(20, ...Array.from({ length: 19 }, (_, i) => i + 21)), next(endpoint, 3, params)));
  await flush();
  void h.show().loadMore();
  h.calls[2].resolve(page(41, rows(40, 41)));
  await flush();
  list = h.show();
  assert.equal(list.hasMore, false);
  assert.equal(list.count, 41);
  assert.deepEqual(ids(list.items), Array.from({ length: 41 }, (_, i) => i + 1));
  await list.loadMore();
  assert.equal(h.calls.length, 3);
});

test('malformed continuation and retry keep valid data, including refreshing a changed collection', async () => {
  const h = harness();
  h.show();
  h.calls[0].resolve(page(23, rows(...fullPage), next(endpoint, 2)));
  await flush();
  void h.show().loadMore();
  h.calls[1].resolve(page(23, rows(21, 22), next(endpoint, 2)));
  await flush();
  assert.ok(h.show().incrementalError);
  assert.deepEqual(ids(h.show().items), fullPage);
  void h.show().loadMore();
  assert.equal(h.calls[2].config.params.page, 2);
  h.calls[2].resolve(page(23, rows(21, 22, 23)));
  await flush();
  assert.equal(h.show().items.length, 23);
  void h.show().refresh();
  h.calls[3].reject(new Error('offline'));
  await flush();
  assert.ok(h.show().refreshError);
  assert.equal(h.show().items.length, 23);
  void h.show().refresh();
  assert.equal(h.calls[4].config.params.page, 1);
  h.calls[4].resolve(page(0, []));
  await flush();
  assert.equal(h.show().count, 0);
  assert.equal(h.show().hasMore, false);
});

test('debounce invalidates older searches and filters, clearing search restores page 1', async () => {
  const h = harness();
  const options = { delay: 250, protected: true };
  h.show(endpoint, { search: 'old' }, options);
  h.flushTimers();
  const old = h.calls[0];
  h.show(endpoint, { search: 'middle' }, options);
  h.show(endpoint, { search: 'latest', city: 'Damak' }, options);
  h.flushTimers();
  assert.equal(h.calls.length, 2);
  assert.equal(old.config.signal.aborted, true);
  h.calls[1].resolve(page(1, rows(25)));
  old.resolve(page(99, rows(11)));
  await flush();
  assert.deepEqual(ids(h.show().items), [25]);
  h.show(endpoint, { search: undefined, city: 'Damak' }, { protected: true });
  const { params } = h.calls[2].config;
  assert.equal(params.search, undefined);
  assert.equal(params.city, 'Damak');
  assert.equal(params.page, 1);
  h.calls[2].resolve(page(0, []));
  await flush();
  assert.deepEqual(ids(h.show().items), []);
});

test('refresh supersedes load-more and a one-page failure retries the exact first page', async () => {
  const h = harness();
  h.show();
  h.calls[0].reject(new Error('offline'));
  await flush();
  assert.ok(h.show().initialError);
  assert.equal(h.show().loading, false);
  void h.show().refresh();
  h.calls[1].resolve(page(20, rows(...fullPage)));
  await flush();
  assert.equal(h.show().hasMore, false);
  void h.show().refresh();
  h.calls[2].resolve(page(24, rows(...fullPage), next(endpoint, 2)));
  await flush();
  void h.show().loadMore();
  void h.show().refresh();
  assert.equal(h.calls[3].config.signal.aborted, true);
  h.calls[4].resolve(page(1, rows(99)));
  h.calls[3].resolve(page(24, rows(21, 22, 23, 24)));
  await flush();
  assert.deepEqual(ids(h.show().items), [99]);
});

test('screen changes, blur, logout and same-account new sessions retire old scoped requests', async () => {
  const h = harness();
  h.show(endpoint, { shop: 1 }, { protected: true, resource: 1 });
  h.show(endpoint, { shop: 2 }, { protected: true, resource: 2 });
  assert.equal(h.calls[0].config.signal.aborted, true);
  h.focus(false);
  h.show();
  assert.equal(h.calls[1].config.signal.aborted, true);
  h.calls[0].resolve(page(1, rows(4)));
  h.calls[1].resolve(page(1, rows(5)));
  h.focus(true);
  h.show();
  h.calls[2].resolve(page(1, rows(6)));
  await flush();
  assert.deepEqual(ids(h.show().items), [6]);

  void h.show().refresh();
  h.session(4);
  h.auth.user = null;
  h.auth.authSession = 4;
  assert.deepEqual(ids(h.show().items), []);
  assert.equal(h.calls[3].config.signal.aborted, true);
  h.calls[3].resolve(page(1, rows(6)));
  await flush();
  assert.equal(h.calls.length, 4);
  h.session(5);
  h.auth.user = { id: 40, role: 'customer' };
  h.auth.authSession = 5;
  assert.deepEqual(ids(h.show().items), []);
  assert.equal(h.calls[4].config.authSession, 5);
  h.unmount();
  assert.equal(h.calls[4].config.signal.aborted, true);
  h.calls[4].resolve(page(1, rows(10)));
  await flush();
});

test('authorization denial clears protected cached rows', async () => {
  const h = harness();
  h.show();
  h.calls[0].resolve(page(23, rows(...fullPage), next(endpoint, 2)));
  await flush();
  void h.show().loadMore();
  h.calls[1].reject(new axios.AxiosError('Denied', undefined, undefined, undefined, { status: 403 }));
  await flush();
  assert.ok(h.show().initialError);
  assert.equal(h.show().count, undefined);
  assert.deepEqual(ids(h.show().items), []);
  assert.equal(h.show().hasMore, false);
});

function nodes(value, match, collected = []) {
  if (Array.isArray(value)) {
    for (const child of value) nodes(child, match, collected);
  } else if (value && typeof value === 'object') {
    if (match(value)) collected.push(value);
    nodes(value.children, match, collected);
  }
  return collected;
}

function globalSearchHarness() {
  const h = harness();
  h.react.default = h.react;
  const translations = load('i18n/en.ts', {}).en;
  const theme = load('constants/theme.ts', { 'react-native': { Easing: { bezier: () => null } } });
  const categories = {
    FESTIVALS: '/api/festivals/', RITUALS: '/api/rituals/', PANDITS: '/api/pandits/',
    MARKETPLACE_PRODUCTS: endpoint, MARKETPLACE_SHOPS: alternate,
  };
  const native = {
    Pressable: 'Pressable', RefreshControl: 'RefreshControl', ScrollView: 'ScrollView',
    StyleSheet: { create: (style) => style }, Text: 'Text', TextInput: 'TextInput', View: 'View',
  };
  const ui = Object.fromEntries(['AppIcon', 'Button', 'Card', 'EmptyState', 'ErrorState', 'SectionHeader', 'SkeletonCard'].map(
    (component) => [component, component],
  ));
  const { default: Search } = load('screens/GlobalSearchScreen.tsx', {
    react: h.react,
    'react-native': native,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../components/marketplace/MarketplaceImage': { MarketplaceImage: 'MarketplaceImage' },
    '../components/ui': ui,
    '../components/ui/PaginationFooter': { __esModule: true, default: 'PaginationFooter' },
    '../constants/theme': theme,
    '../constants/config': { API_ENDPOINTS: categories },
    '../context/LanguageContext': { useLanguage: () => ({ t: translations, language: 'en' }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES.crimson, isDark: false }) },
    '../hooks/usePagedCollection': { usePagedCollection: h.usePagedCollection },
    '../utils/errorMessages': { extractReadableError: (error) => error.message },
    '../utils/bsCalendar': { toNepaliDigits: String },
    '../utils/marketplaceUtils': { localizeCity: String },
    '../utils/panditUtils': {},
  });
  const render = () => h.render(() => Search({ navigation: { navigate() {}, goBack() {} } }));
  return { ...h, render, categories, translations, theme };
}

test('global search sends a bilingual term per collection, shows server counts, and loads only the chosen category page', async () => {
  const h = globalSearchHarness();
  const { render, categories, translations } = h;
  const query = nodes(render(), (node) => node.type === 'TextInput')[0];
  assert.equal(h.calls.length, 0);
  query.props.onChangeText('  पूजा  ');
  render();
  h.flushTimers();
  assert.equal(h.calls.length, 5);
  assert.ok(h.calls.every(({ config }) => config.params.global_search === 'पूजा' && config.params.page === 1));
  const params = { global_search: 'पूजा' };
  for (const { url, resolve, reject } of h.calls) {
    if (url === categories.FESTIVALS) {
      resolve(page(21, rows(...fullPage), next(url, 2, params)));
    } else if (url === categories.MARKETPLACE_SHOPS) {
      resolve(page(1, rows(1)));
    } else if (url === categories.PANDITS) {
      reject(new Error('Unavailable'));
    } else {
      resolve(page(0, []));
    }
  }
  await flush();
  const featured = render();
  const labels = nodes(featured, (node) => node.type === 'Text')
    .map((node) => node.children.flat(Infinity).join(''));
  assert.ok(labels.includes(`${translations.search.filterFestivals} (21)`));
  assert.ok(labels.includes(`${translations.search.filterShop} (1)`));
  assert.ok(labels.includes(translations.search.filterAll));
  assert.ok(labels.includes(translations.search.filterPandits));
  const cards = nodes(featured, (node) => node.type === 'Card');
  assert.ok(cards.some((card) => card.props.key === 'fest-1'));
  assert.ok(cards.some((card) => card.props.key === 'shop-1'));
  const footers = nodes(featured, (node) => node.type === 'PaginationFooter');
  const festivalPage = footers.find((footer) => footer.props.section === translations.search.sectionFestivals);
  void festivalPage.props.list.loadMore();
  assert.equal(h.calls.length, 6);
  assert.equal(h.calls[5].url, categories.FESTIVALS);
  assert.equal(h.calls[5].config.params.page, 2);
  assert.equal(h.calls[5].config.params.global_search, 'पूजा');
  h.calls[5].resolve(page(21, rows(21)));
  await flush();
  assert.ok(nodes(render(), (node) => node.type === 'Card').some((card) => card.props.key === 'fest-21'));
  h.unmount();
});

function renderFooter(props, translations, theme) {
  const h = reactHost();
  h.react.default = h.react;
  const { default: Footer } = load('components/ui/PaginationFooter.tsx', {
    react: h.react,
    'react-native': { StyleSheet: { create: (style) => style }, Text: 'Text', View: 'View' },
    '../../constants/theme': theme,
    '../../context/LanguageContext': { useLanguage: () => ({ t: translations, language: 'en' }) },
    '../../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES.crimson }) },
    './Button': { Button: 'Button' },
  });
  return h.render(() => Footer(props));
}

test('global search renders a retry after refreshing known-empty results, then requests the same first page', async () => {
  const h = globalSearchHarness();
  const { render, categories, translations, theme } = h;
  nodes(render(), (node) => node.type === 'TextInput')[0].props.onChangeText('पूजा');
  render();
  h.flushTimers();
  for (const { resolve } of h.calls) resolve(page(0, []));
  await flush();

  const empty = render();
  assert.equal(nodes(empty, (node) => node.type === 'EmptyState').length, 1);
  const scroll = nodes(empty, (node) => node.props?.refreshControl)[0];
  scroll.props.refreshControl.props.onRefresh();
  const retryStart = 5;
  assert.equal(nodes(render(), (node) => node.type === 'EmptyState').length, 0);
  for (const { url, resolve, reject } of h.calls.slice(retryStart)) {
    if (url === categories.FESTIVALS) reject(new Error('offline'));
    else resolve(page(0, []));
  }
  await flush();

  const failed = render();
  assert.equal(nodes(failed, (node) => node.type === 'EmptyState').length, 0);
  const festival = nodes(failed, (node) => node.type === 'PaginationFooter').find(
    (node) => node.props.section === translations.search.sectionFestivals,
  );
  assert.ok(festival, 'the known-empty category stays visible with a refresh failure');
  const footer = renderFooter(festival.props, translations, theme);
  const retry = nodes(footer, (node) => node.type === 'Button')[0];
  assert.equal(retry.props.title, translations.common.retry);
  assert.equal(h.calls.length, 10);
  retry.props.onPress();
  assert.equal(h.calls.length, 11);
  assert.equal(h.calls[10].url, categories.FESTIVALS);
  assert.deepEqual({ ...h.calls[10].config.params }, { global_search: 'पूजा', page: 1 });
  h.calls[10].resolve(page(0, []));
  await flush();
  assert.equal(nodes(render(), (node) => node.type === 'EmptyState').length, 1);
  h.unmount();
});

test('compact selectors render localized busy and retry states before a first count or after an empty refresh error', () => {
  const translations = load('i18n/ne.ts', {}).ne;
  const theme = load('constants/theme.ts', { 'react-native': { Easing: { bezier: () => null } } });
  const performed = [];
  const initialList = {
    items: [],
    hasMore: false,
    loadingMore: false,
    refreshing: false,
    loading: false,
    loadMore: () => performed.push('more'),
    refresh: () => performed.push('refresh'),
  };
  const section = translations.marketplace.allCategories;
  const withList = (parts, compact = true) => renderFooter(
    { list: { ...initialList, ...parts }, section, compact }, translations, theme,
  );
  const initialLoading = withList({ loading: true });
  const busy = nodes(initialLoading, (node) => node.type === 'Button')[0];
  assert.equal(busy.props.loading, true);
  assert.equal(busy.props.accessibilityLabel, `${translations.common.loading}, ${section}`);

  const initialError = withList({ initialError: new Error('offline') });
  const refreshError = withList({ count: 0, refreshError: new Error('offline') });
  for (const footer of [initialError, refreshError]) {
    assert.deepEqual(nodes(footer, (node) => node.type === 'Text')[0].children, [translations.common.loadFailed]);
    const retry = nodes(footer, (node) => node.type === 'Button')[0];
    assert.equal(retry.props.accessibilityLabel, `${translations.common.retry}, ${section}`);
    retry.props.onPress();
  }
  assert.deepEqual(performed, ['refresh', 'refresh']);
  assert.equal(withList({ count: 0 }), null);
  assert.equal(withList({ initialError: new Error('offline') }, false), null);
});

test('mutation refresh supersedes an older first page in the current filter without crossing resource or session boundaries', async () => {
  const h = harness();
  const browse = (params, resource = 12) => h.show(orderEndpoint, params, { protected: true, resource });
  browse({ status: 'placed' });
  h.calls[0].resolve(page(1, [{ id: 1, allowed_actions: ['pack'] }]));
  await flush();
  const original = browse({ status: 'placed' });
  void original.refresh();
  void original.refresh();
  assert.equal(h.calls.length, 2, 'ordinary repeated refresh is bounded');

  browse({ status: 'packed' });
  const preWrite = h.calls[2];
  assert.equal(preWrite.config.params.status, 'packed');
  void original.refreshAfterMutation();
  assert.equal(h.calls.length, 4);
  assert.equal(preWrite.config.signal.aborted, true);
  assert.deepEqual({ ...h.calls[3].config.params }, { status: 'packed', page: 1 });
  h.calls[3].resolve(page(1, [{ id: 1, allowed_actions: ['assign_rider'] }]));
  preWrite.resolve(page(0, []));
  h.calls[1].resolve(page(1, [{ id: 1, allowed_actions: ['pack'] }]));
  await flush();
  assert.deepEqual(h.show().items[0].allowed_actions, ['assign_rider']);

  browse({ status: 'packed' }, 32);
  void original.refreshAfterMutation();
  assert.equal(h.calls.length, 5);
  h.session(4);
  h.auth.authSession = 4;
  browse({ status: 'packed' });
  void original.refreshAfterMutation();
  assert.equal(h.calls.length, 6);
  h.unmount();
});

test('personal order scope survives pagination and receipt enrichment', async () => {
  const params = { scope: 'personal', status: 'packed' };
  const { fetchOrderDetailPage } = reader({
    get: async (_, config) => {
      assert.equal(config.params.scope, 'personal');
      return { data: page(25, rows(1), next(orderEndpoint, 2, params)) };
    },
  }, async (id, config) => {
    assert.equal(config.params.scope, 'personal');
    return { id };
  });
  const result = await fetchOrderDetailPage(orderEndpoint, params, request());
  assert.equal(result.nextPage, 2);
  assert.deepEqual(ids(result.results), [1]);
});
