const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require(name) {
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  } }, { filename: file });
  return exports;
}

const calendar = load('utils/bsCalendar.ts');
const theme = load('constants/theme.ts', { 'react-native': { Easing: { bezier: () => null } } });
const locales = { en: load('i18n/en.ts').en, ne: load('i18n/ne.ts').ne };
const flush = () => new Promise(resolve => setImmediate(resolve));
const primitive = names => Object.fromEntries(names.split(' ').map(name => [name, name]));

function dashboard(language, themeId) {
  const t = locales[language];
  const state = [];
  let cursor = 0;
  let mounted = false;
  let resolve, reject;
  let current = true;
  let destination;
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children: children.flat(Infinity) }),
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], value => { state[index] = value; }];
    },
    useCallback: fn => fn,
    useMemo: fn => fn(),
    useEffect: fn => { if (!mounted) fn(); },
  };
  const navigation = { addListener: () => () => {}, navigate: route => { destination = route; } };
  const screen = load('screens/AdminDashboardScreen.tsx', {
    react,
    'react-native': { ...primitive('Text View ScrollView RefreshControl'), StyleSheet: { create: styles => styles } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    '../components/orders/OrderCards': { ALL_ORDER_STATUS_FILTERS: [] },
    '../components/ui': primitive('AppIcon Card EmptyState ErrorState SectionHeader SkeletonCard'),
    '../constants/theme': theme,
    '../context/AuthContext': { useAuth: () => ({ authSession: 7 }) },
    '../context/LanguageContext': { useLanguage: () => ({ t, language }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: theme.THEMES[themeId], isDark: theme.THEME_IS_DARK[themeId] }) },
    '../services/apiClient': { isAuthSessionCurrent: session => current && session === 7 },
    '../services/adminService': { getAdminSummary: () => new Promise((res, rej) => { resolve = res; reject = rej; }) },
    '../utils/bsCalendar': calendar,
    '../utils/errorMessages': { extractReadableError: error => error.message },
    '../utils/marketplaceUtils': { formatCurrencyNPR: () => '' },
  }).default;
  function render() {
    cursor = 0;
    const wrapper = screen({ navigation });
    assert.equal(wrapper.props.key, 7);
    const result = wrapper.type(wrapper.props);
    mounted = true;
    return result;
  }
  return { render, resolve: data => resolve(data), reject: error => reject(error),
    expire: () => { current = false; }, destination: () => destination };
}

function nodes(tree, type) {
  if (!tree || typeof tree !== 'object') return [];
  return [...(tree.type === type ? [tree] : []), ...tree.children.flatMap(child => nodes(child, type))];
}

const summary = {
  users: { total: 18, customers: 12, sellers: 0, riders: 1, pandits: 2, admins: 3 },
  shops: { total: 0, verified: 0, pending_verification: 0 }, festivals: { total: 0, upcoming: 0 },
  products: { total: 0, available: 0, out_of_stock: 0 }, orders: { total: 0, by_status: {} }, top_shops: [],
};

for (const language of Object.keys(locales)) {
  test('Admin role counts, retry, and Shops navigation in ' + language, async () => {
    const t = locales[language];
    for (const id of theme.THEME_IDS) {
      const page = dashboard(language, id);
      assert.equal(nodes(page.render(), 'SkeletonCard').length, 3);
      page.reject(new Error('Offline'));
      await flush();
      const [error] = nodes(page.render(), 'ErrorState');
      assert.equal(error.props.message, 'Offline');
      error.props.onRetry();
      page.resolve(summary);
      await flush();
      const [users, shops] = nodes(page.render(), 'Card');
      const labels = nodes(users, 'Text').map(node => node.children.join(''));
      assert.deepEqual(labels, language === 'en'
        ? [t.admin.kpiUsers, '18', 'Customer: 12', 'Seller: 0', 'Delivery Rider: 1', 'Pandit / Priest: 2', 'Administrator: 3']
        : [t.admin.kpiUsers, '१८', 'ग्राहक: १२', 'बिक्रेता (पसल): ०', 'डेलिभरी राइडर: १', 'पण्डित / पुरोहित: २', 'प्रशासक: ३']);
      shops.props.onPress();
      assert.equal(page.destination(), 'AdminShops');
    }
  });
}

test('Legacy response distinguishes a missing category from zero', async () => {
  const page = dashboard('en', 'paper');
  page.render();
  page.resolve({ ...summary, users: { total: 15, customers: 12, sellers: 0, admins: 3 } });
  await flush();
  const [users] = nodes(page.render(), 'Card');
  const labels = nodes(users, 'Text').map(node => node.children.join(''));
  assert.ok(labels.includes('Seller: 0'));
  assert.ok(labels.includes('Delivery Rider: Unavailable'));
  assert.ok(labels.includes('Pandit / Priest: Unavailable'));
});

test('Late response after an authentication change cannot populate the dashboard', async () => {
  const page = dashboard('en', 'dark');
  page.render();
  page.expire();
  page.resolve(summary);
  await flush();
  assert.equal(nodes(page.render(), 'Card').length, 0);
});
