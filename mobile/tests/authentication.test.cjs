'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const options = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React };

function load(file, modules, globals = {}) {
  const source = path.join(__dirname, '../src', file);
  const output = ts.transpileModule(fs.readFileSync(source, 'utf8'), { fileName: source, compilerOptions: options });
  const exports = {};
  vm.runInNewContext(output.outputText, {
    exports, AbortController, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    },
  });
  return exports;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function hooks() {
  let index;
  let pending;
  const slots = [];
  const props = {
    createElement: (type, attributes, ...children) => ({ type, props: attributes || {}, children }),
    createContext(value) { return { value, Provider: 'Provider' }; },
    useMemo: (create) => create(),
    useRef(initial) { const i = index++; return slots[i] ||= { current: initial }; },
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], (value) => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useEffect(effect, deps) {
      const i = index++;
      const previous = slots[i];
      if (previous?.deps?.length === deps.length && deps.every((value, j) => Object.is(value, previous.deps[j]))) return;
      pending.push(() => {
        previous?.cleanup?.();
        slots[i] = { deps, cleanup: effect() };
      });
    },
  };
  props.useLayoutEffect = props.useEffect;
  props.default = props;
  return {
    props,
    render(component, attributes) {
      index = 0;
      pending = [];
      const tree = component(attributes);
      pending.forEach((apply) => apply());
      return tree;
    },
    unmount() {
      slots.forEach((slot) => slot?.cleanup?.());
      slots.length = 0;
    },
  };
}

function nodes(tree, predicate, items = []) {
  if (!tree) return items;
  if (Array.isArray(tree)) tree.forEach((child) => nodes(child, predicate, items));
  else if (typeof tree === 'object') {
    if (predicate(tree)) items.push(tree);
    nodes(tree.children, predicate, items);
  }
  return items;
}

const requestRoute = '/reset/';
const confirmRoute = '/reset/confirm/';
const challenge = '11111111-1111-4111-8111-111111111111';
const replacement = '22222222-2222-4222-8222-222222222222';
const initialTime = Date.parse('2026-12-11T12:00:00Z');
const syntheticEmail = 'qa@example.invalid';
const syntheticCode = ['0', '0', '1', '2', '3', '4'].join('');

function recoveryHarness() {
  const host = hooks();
  const calls = [];
  const alerts = [];
  const routes = [];
  const timers = new Map();
  const t = load('i18n/en.ts', {}).en;
  let now = initialTime;
  let session = 3;
  let focused = true;
  let nextTimer = 0;
  const clock = class extends Date { static now() { return now; } };
  const globals = {
    Date: clock,
    setInterval(callback) { timers.set(++nextTimer, callback); return nextTimer; },
    clearInterval(timer) { timers.delete(timer); },
  };
  const api = { post(url, data, config) {
    const pending = deferred();
    calls.push({ url, data, config, ...pending });
    return pending.promise;
  } };
  const authService = load('services/authService.ts', {
    '../constants/config': { API_ENDPOINTS: { PASSWORD_RESET: requestRoute, PASSWORD_RESET_CONFIRM: confirmRoute } },
    './apiClient': { __esModule: true, default: api },
  }, globals);
  const parts = (names) => Object.fromEntries(names.map((name) => [name, name]));
  const theme = new Proxy({}, { get: () => ({}) });
  const screen = load('screens/ForgotPasswordScreen.tsx', {
    react: host.props,
    'react-native': {
      ...parts(['KeyboardAvoidingView', 'Pressable', 'ScrollView', 'Text', 'View']),
      Alert: { alert(...args) { alerts.push(args); } },
      StyleSheet: { create: (styles) => styles }, Platform: { OS: 'ios' },
    },
    '@react-navigation/native': { useIsFocused: () => focused },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../components/auth/AuthChrome': {
      ...parts(['AuthTopBar', 'ChaadBaadBrandHero', 'FeedbackBanner', 'PasswordToggle']),
      getAuthTopPadding: () => 0,
    },
    '../components/ui': parts(['AppIcon', 'Button', 'Card', 'TextInput']),
    '../constants/theme': theme,
    '../context/AuthContext': { useAuth: () => ({ authSession: session }) },
    '../context/LanguageContext': { useLanguage: () => ({ t, language: 'en' }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: {}, isDark: false }) },
    '../services/authService': authService,
    '../services/apiClient': { isAuthSessionCurrent: (expected) => expected === session },
    '../utils/bsCalendar': { toNepaliDigits: String },
  }, globals).default;
  function render() {
    const wrapper = screen({ navigation: { navigate: (route) => routes.push(route) } });
    return wrapper && host.render(wrapper.type, wrapper.props);
  }
  const find = (type, field, value) => {
    const node = nodes(render(), (item) => item.type === type && item.props[field] === value)[0];
    assert.ok(node, `${type} ${value}`);
    return node.props;
  };
  return {
    authService, alerts, routes, calls, render, t,
    input: (label) => find('TextInput', 'label', label),
    button: (title) => find('Button', 'title', title),
    hasText: (message) => nodes(render(), ({ props, children }) => props.message === message || children.includes(message)).length > 0,
    tick(ms) { now += ms; [...timers.values()].forEach((callback) => callback()); },
    leave() { focused = false; assert.equal(render(), null); host.unmount(); },
    changeSession() { session += 1; host.unmount(); },
    response(call, id = challenge, expiry = 600000, resend = 60000) {
      call.resolve({ data: { challenge_id: id, expires_at: new Date(now + expiry).toISOString(),
        resend_after: new Date(now + resend).toISOString() } });
    },
  };
}

async function issue(harness) {
  harness.input(harness.t.auth.email).onChangeText(' QA@Example.Invalid ');
  const sending = harness.button(harness.t.auth.sendVerificationCode).onPress();
  harness.response(harness.calls.at(-1));
  await sending;
}

function enterProof(harness) {
  harness.input(harness.t.auth.verificationCode).onChangeText(syntheticCode);
  harness.input(harness.t.auth.newPassword).onChangeText('Synthetic fixture only');
  harness.input(harness.t.auth.confirmPassword).onChangeText('Synthetic fixture only');
}

test('password recovery binds leading-zero proof to the issued handle and follows authoritative resend and expiry times', async () => {
  const h = recoveryHarness();
  h.input(h.t.auth.email).onChangeText(' QA@Example.Invalid ');
  const send = h.button(h.t.auth.sendVerificationCode).onPress;
  const submitted = send();
  await send();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].url, requestRoute);
  assert.equal(h.calls[0].data.email, syntheticEmail);
  h.response(h.calls[0], challenge, 120000, 60000);
  await submitted;
  assert.ok(h.hasText(h.t.auth.resetAcknowledgement));
  assert.equal(h.button('Try again in 60 seconds').disabled, true);
  enterProof(h);
  h.tick(60000);
  const resend = h.button(h.t.auth.resendCode).onPress();
  h.response(h.calls[1], challenge, 60000, 60000);
  await resend;
  assert.equal(h.input(h.t.auth.verificationCode).value, syntheticCode);
  const confirm = h.button(h.t.auth.resetPassword).onPress();
  assert.equal(h.calls[2].url, confirmRoute);
  assert.equal(h.calls[2].data.challenge_id, challenge);
  assert.equal(h.calls[2].data.otp, syntheticCode);
  h.calls[2].reject({ response: { status: 400, data: { detail: 'private detail from server' } } });
  await confirm;
  assert.ok(h.hasText(h.t.auth.resetPasswordFailed));
  assert.ok(!h.hasText('private detail from server'));
  h.tick(60000);
  assert.equal(h.button(h.t.auth.resetPassword).disabled, true);
  assert.ok(h.hasText(h.t.auth.resetCodeExpired));
  const replace = h.button(h.t.auth.resendCode).onPress();
  h.response(h.calls[3], replacement);
  await replace;
  assert.equal(h.input(h.t.auth.verificationCode).value, '');
  assert.equal(h.input(h.t.auth.newPassword).value, '');
  enterProof(h);
  const confirmReplacement = h.button(h.t.auth.resetPassword).onPress();
  assert.equal(h.calls[4].data.challenge_id, replacement);
  h.calls[4].resolve({ data: {} });
  await confirmReplacement;
  assert.equal(h.alerts.length, 1);
  assert.deepEqual(h.routes, []);
  h.alerts[0][2][0].onPress();
  assert.deepEqual(h.routes, ['Login']);
});

test('password recovery discards stale resends after changing email and stale confirms after leaving or switching sessions', async () => {
  const h = recoveryHarness();
  await issue(h);
  enterProof(h);
  h.tick(60000);
  const resend = h.button(h.t.auth.resendCode).onPress();
  h.button(h.t.auth.requestNewToken).onPress();
  assert.equal(h.calls[1].config.signal.aborted, true);
  h.input(h.t.auth.email).onChangeText('other@example.invalid');
  const anotherIssue = h.button(h.t.auth.sendVerificationCode).onPress();
  h.response(h.calls[1], challenge);
  await resend;
  assert.equal(h.input(h.t.auth.email).value, 'other@example.invalid');
  assert.equal(h.button(h.t.auth.sendVerificationCode).loading, true);
  h.response(h.calls[2], replacement);
  await anotherIssue;
  assert.equal(h.input(h.t.auth.verificationCode).value, '');
  enterProof(h);
  const submission = h.button(h.t.auth.resetPassword).onPress();
  h.leave();
  assert.equal(h.calls[3].config.signal.aborted, true);
  h.changeSession();
  h.calls[3].resolve({ data: {} });
  await submission;
  assert.deepEqual(h.alerts, []);
  assert.deepEqual(h.routes, []);
});

test('password recovery applies source Retry-After per action and renders a neutral fallback without a valid header', async () => {
  const h = recoveryHarness();
  h.input(h.t.auth.email).onChangeText(syntheticEmail);
  const issueAttempt = h.button(h.t.auth.sendVerificationCode).onPress();
  h.calls[0].reject({ response: { status: 429, headers: { 'retry-after': '3' } } });
  await issueAttempt;
  const waiting = h.button('Try again in 3 seconds');
  assert.equal(waiting.disabled, true);
  await waiting.onPress();
  assert.equal(h.calls.length, 1);
  h.tick(3000);
  const issueAtBoundary = h.button(h.t.auth.sendVerificationCode).onPress();
  h.response(h.calls[1]);
  await issueAtBoundary;
  enterProof(h);
  const confirm = h.button(h.t.auth.resetPassword).onPress();
  h.calls[2].reject({ response: { status: 429 } });
  await confirm;
  assert.ok(h.hasText(h.t.auth.tryAgainLater));
  assert.equal(h.button(h.t.auth.resetPassword).disabled, false);
  assert.equal(h.authService.authFailure({ response: { status: 429, headers: { 'Retry-After': '1.2' } } }).retryUntil, 0);
});

test('password change clears only the session whose request succeeds and avoids a second logout request', async () => {
  const host = hooks();
  const paths = [];
  const written = [];
  let session = 8;
  let change = deferred();
  const module = load('context/AuthContext.tsx', {
    react: host.props,
    '../services/apiClient': {
      __esModule: true, default: { post: (url, data, config) => { paths.push([url, config.authSession]); return change.promise; } },
      currentAuthSession: () => session, isAuthSessionCurrent: (expected) => expected === session,
      startAuthSession: () => ++session, writeSessionTokens: async (expected) => written.push(expected),
      setOnUnauthorizedCallback() {},
      endAuthSession() { assert.fail('no logout network call'); },
    },
    '../constants/config': { API_ENDPOINTS: { CHANGE_PASSWORD: '/password/change/' } },
    '../utils/secureTokenStorage': { getAccessToken: async () => null },
  });
  const changePassword = () => host.render(module.AuthProvider, {}).props.value.changePassword('fixture', 'fixture2', 'fixture2');
  const stale = changePassword();
  session = 9;
  change.resolve();
  await stale;
  assert.equal(session, 9);
  assert.deepEqual(written, []);
  change = deferred();
  const current = changePassword();
  change.resolve();
  await current;
  assert.equal(session, 10);
  assert.deepEqual(paths, [['/password/change/', 8], ['/password/change/', 9]]);
  assert.deepEqual(written, [10]);
});

test('login uses one denial message, clears the rejected password and honors a source retry deadline', async () => {
  const host = hooks();
  const t = load('i18n/en.ts', {}).en;
  const calls = [];
  const timers = [];
  let now = initialTime;
  const globals = {
    Date: class extends Date { static now() { return now; } },
    setInterval(callback) { timers.push(callback); return timers.length; },
    clearInterval() {},
  };
  const authService = load('services/authService.ts', {
    '../constants/config': {}, './apiClient': {},
  }, globals);
  const parts = (names) => Object.fromEntries(names.map((name) => [name, name]));
  const theme = new Proxy({}, { get: () => ({}) });
  const screen = load('screens/LoginScreen.tsx', {
    react: host.props,
    'react-native': {
      ...parts(['KeyboardAvoidingView', 'Pressable', 'ScrollView', 'Text', 'View']),
      Animated: { View: 'AnimatedView', Value: class { setValue() {} } },
      StyleSheet: { create: (styles) => styles }, Platform: { OS: 'ios' },
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../components/auth/AuthChrome': {
      ...parts(['AuthTopBar', 'ChaadBaadBrandHero', 'FeedbackBanner', 'PasswordToggle']),
      getAuthTopPadding: () => 0,
    },
    '../components/ui': parts(['Button', 'Card', 'TextInput']),
    '../components/ui/useReducedMotion': { useReducedMotion: () => true },
    '../constants/theme': theme,
    '../context/AuthContext': { useAuth: () => ({
      login: () => {
        const pending = deferred();
        calls.push(pending);
        return pending.promise;
      },
    }) },
    '../context/LanguageContext': { useLanguage: () => ({ t, language: 'en' }) },
    '../context/ThemeContext': { useTheme: () => ({ colors: {} }) },
    '../services/authService': authService,
    '../utils/bsCalendar': { toNepaliDigits: String },
  }, globals).default;
  const render = () => host.render(screen, { navigation: {} });
  const find = (type, field, value) => nodes(render(), (item) => item.type === type && item.props[field] === value)[0].props;
  const fillPassword = () => find('TextInput', 'label', t.auth.password).onChangeText('Synthetic fixture only');

  find('TextInput', 'label', t.auth.usernameOrEmail).onChangeText(syntheticEmail);
  fillPassword();
  const press = find('Button', 'title', t.auth.signIn).onPress;
  const rejected = press();
  await press();
  assert.equal(calls.length, 1);
  calls[0].reject({ response: { status: 401, data: { detail: 'private response detail' } } });
  await rejected;
  assert.ok(find('FeedbackBanner', 'message', t.auth.loginFailed));
  assert.equal(find('TextInput', 'label', t.auth.password).value, '');

  fillPassword();
  const rateLimited = find('Button', 'title', t.auth.signIn).onPress();
  calls[1].reject({ response: { status: 429, headers: { 'retry-after': 2 } } });
  await rateLimited;
  assert.equal(find('Button', 'title', 'Try again in 2 seconds').disabled, true);
  const waiting = find('Button', 'title', 'Try again in 2 seconds').onPress;
  await waiting();
  assert.equal(calls.length, 2);
  now += 2000;
  timers.forEach((tick) => tick());
  assert.equal(find('Button', 'title', t.auth.signIn).disabled, false);
});
