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
  jsx: ts.JsxEmit.React,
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
  'cartWritesBlocked', 'beginPaymentOperation', 'reportCheckoutStorageError',
  'handleCheckout', 'confirmCheckoutReview', 'closeCheckoutReview', 'confirmDiscardCheckout',
  'checkoutTerms',
]);
const tree = ts.createSourceFile('CartScreen.tsx', source('screens/CartScreen.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const functions = [];
function visit(node) {
  if (ts.isFunctionDeclaration(node) && extracted.has(node.name?.text)) functions.push(node.getText(tree));
  ts.forEachChild(node, visit);
}
visit(tree);
const handles = [...extracted].map((name) => `${name}: typeof ${name} === 'function' ? ${name} : undefined`);
const program = new vm.Script(js(`${functions.join('\n')}\n({ ${handles.join(', ')} });`));
const en = load('i18n/en.ts').en;

async function cartHarness({
  stored = storedCheckout(), role = 'customer', user = 9, session = 12, checkoutCart = async () => reply('not_applicable'),
  getCheckout = async () => { throw httpError(404); }, discardCheckout = async () => ({ code: 'checkout_abandoned' }),
  initializeCheckoutPayment = async () => ({ payment_state: 'ready' }),
  records = [],
} = {}) {
  let current = true;
  let focused = true;
  const events = { post: [], lookup: [], discard: [], initialize: [], notice: [], result: [], nav: [], wallet: [], open: [],
    review: [], alerts: [], errors: [], previousNotice: [], unpersisted: [] };
  let journal = null;
  try { journal = await stored.api.loadCheckoutJournal(user, () => true); } catch {}
  const checkoutJournalRef = { current: journal };
  const confirmedCheckoutForm = { current: null };
  const cartRevisionRef = { current: revision };
  const focusVersion = { current: 0 };
  const context = {
    ...stored.api,
    ...load('utils/paymentRecovery.ts'),
    user: { id: user, role }, authSession: session,
    checkoutJournalRef, paymentStorageState: 'ready', checkoutStorageError: !journal,
    cartRevisionRef, confirmedCheckoutForm, focusVersion,
    storageKey: `wallet-recovery:${user}`, appStateRef: { current: 'active' },
    operationRef: { current: null }, journalReading: { current: false }, journalFailed: { current: !journal },
    cartWriting: { current: false }, reviewRef: { current: null }, discardConfirmation: { current: null },
    sessionIsCurrent: () => current,
    paymentRecordsRef: { current: records }, confirmedReceiptsRef: { current: new Set() },
    setPaymentOperation: () => {},
    async checkoutCart(...args) { events.post.push(args); return checkoutCart(...args); },
    async getCheckout(...args) { events.lookup.push(args); return getCheckout(...args); },
    async discardCheckout(...args) { events.discard.push(args); return discardCheckout(...args); },
    async initializeCheckoutPayment(...args) {
      events.initialize.push(args);
      return initializeCheckoutPayment(...args);
    },
    axios: { isAxiosError: (error) => Boolean(error.response) },
    t: { ...en, cart: { ...en.cart,
      checkoutUnknown: 'unknown', checkoutDiscarded: 'discarded', checkoutDiscardUnknown: 'discard unknown',
      checkoutCartChanged: 'cart changed', checkoutDetailsChanged: 'details changed',
    } },
    extractReadableError: () => 'error',
    setCheckoutNotice: (notice) => events.notice.push(notice),
    setPreviousCheckoutNotice: (notice) => events.previousNotice.push(notice),
    setRecoveredCheckout: (response) => events.result.push(response),
    setUnpersistedCheckoutResult: (response) => events.unpersisted.push(response),
    setCheckoutStorageError: (error) => events.notice.push(error ? 'storage error' : ''),
    setActionError: (error) => events.errors.push(error),
    setSubmittedOnce: () => {}, setPhoneTouched: () => {},
    setCheckoutReview: (review) => events.review.push(review),
    Alert: { alert: (...args) => events.alerts.push(args) },
    cart: { checkout_key: key, cart_revision: revision, cart_total: '700.01', items: [
      { product_detail: { shop_name: 'Fixture shop', shop_city: 'Damak' } },
    ] },
    language: 'en', formatCurrencyNPR: (value) => `NPR ${value}`,
    localizeCity: (city) => city,
    getPaymentMethodLabel: (method) => ({ cod: 'Cash on delivery', esewa: 'eSewa', khalti: 'Khalti' })[method],
    isDelivery: true, isPhoneValid: true, fulfillmentType: 'delivery', paymentMethod: 'cod',
    recipientName: ' Original recipient ', deliveryPhone: '9800000001', deliveryProvince: 'Koshi Province',
    deliveryCity: 'Damak', deliveryArea: ' Ward 1 ', deliveryLandmark: ' Blue gate ',
    addressLabel: 'office', customerNote: ' Original note ',
    React: { createElement: (type, props, ...children) => ({ type, props, children }) },
    View: 'View', Text: 'Text', styles: {},
    loadCart: () => { events.reloaded = true; },
    updateCheckoutJournal: (value) => {
      checkoutJournalRef.current = value;
      context.journalFailed.current = false;
    },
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
    navigation: { replace: (...args) => events.nav.push(args), navigate: (...args) => events.nav.push(args),
      isFocused: () => focused },
  };
  const code = program.runInNewContext(context);
  const present = () => {
    code.handleCheckout();
    const review = context.reviewRef.current;
    if (review) return { review, confirm: () => code.confirmCheckoutReview(review) };
    const alert = events.alerts.at(-1);
    return { confirm: () => alert?.[2][1].onPress() };
  };
  return {
    ...code, present, events, stored, records, checkoutJournalRef,
    confirmedCheckoutForm, context,
    submitCheckoutIntent(identity, fields, retry = false) {
      const terms = retry ? confirmedCheckoutForm.current : { intent: identity, payload: fields, total: '700.01' };
      return code.confirmCheckoutReview
        ? code.submitCheckoutIntent(terms, retry) : code.submitCheckoutIntent(identity, fields);
    },
    invalidate: () => { current = false; },
    blur: () => { focused = false; focusVersion.current += 1; },
    focus: () => { focused = true; },
  };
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

test('same revision reuses original key and terms, changed revision waits for durable discard', async () => {
  const stored = storedCheckout();
  const first = await cartHarness({ stored, checkoutCart: async () => { throw Error('offline'); } });
  await first.submitCheckoutIntent(intent, payload);
  first.context.cart = { ...first.context.cart, checkout_key: otherKey };
  await first.submitCheckoutIntent(intent, payload, true);
  assert.deepEqual(asPlain(first.events.post), [[intent, payload, 12], [intent, payload, 12]]);
  first.context.cartRevisionRef.current = newer.revision;
  await first.submitCheckoutIntent(intent, payload, true);
  assert.equal(first.events.post.length, 2);
  const unknown = await cartHarness({ stored, discardCheckout: async () => { throw Error('offline'); } });
  await unknown.discardCheckoutIntent(intent);
  assert.deepEqual(asPlain(unknown.checkoutJournalRef.current.pending), intent);
  await first.discardCheckoutIntent(intent);
  assert.equal(first.checkoutJournalRef.current.pending, null);
  first.context.cartRevisionRef.current = newer.revision;
  await first.submitCheckoutIntent(newer, payload);
  assert.deepEqual(first.events.post[2][0], newer);
});

const drain = () => new Promise((resolve) => setImmediate(resolve));

test('reported mismatch: unresolved checkout cannot present or submit edited form details', async () => {
  const run = await cartHarness({ checkoutCart: async () => { throw httpError(400); } });
  await run.present().confirm();
  await drain();
  assert.equal(run.events.post.length, 1);
  const [, original] = run.events.post[0];
  assert.equal(original.recipient_name, 'Original recipient');
  assert.equal(original.delivery_address, 'Ward 1, Blue gate');
  Object.assign(run.context, {
    fulfillmentType: 'pickup', isDelivery: false, recipientName: 'Changed recipient', deliveryArea: 'Ward 2',
    deliveryLandmark: 'Red gate', addressLabel: 'home', paymentMethod: 'esewa', customerNote: 'Changed note',
  });
  const shown = { reviews: run.events.review.length, alerts: run.events.alerts.length };
  await run.present().confirm();
  await drain();
  assert.equal(run.events.post.length, 1, 'editable form submitted an unresolved checkout');
  assert.deepEqual({ reviews: run.events.review.length, alerts: run.events.alerts.length }, shown);
  const originalReview = run.confirmedCheckoutForm.current;
  const presented = JSON.stringify(run.checkoutTerms(originalReview));
  for (const value of ['Original recipient', 'Ward 1, Blue gate', 'Original note', 'Cash on delivery', 'NPR 700.01']) {
    assert.ok(presented.includes(value), value);
  }
  assert.doesNotMatch(presented, /Changed recipient|Changed note|Red gate|eSewa/);
  await run.submitCheckoutIntent(intent, original, true);
  assert.deepEqual(asPlain(run.events.post[1]), [intent, asPlain(original), 12]);
});

test('reported mismatch after restart: saved identity alone cannot open checkout review or resubmit', async () => {
  const stored = storedCheckout();
  const first = await cartHarness({ stored, checkoutCart: async () => { throw Error('timeout'); } });
  await first.present().confirm();
  await drain();
  const restarted = await cartHarness({ stored });
  restarted.context.recipientName = 'Profile default after restart';
  restarted.context.paymentMethod = 'khalti';
  await restarted.checkCheckoutStatus(key, intent);
  assert.deepEqual(asPlain(restarted.checkoutJournalRef.current.pending), intent);
  await restarted.present().confirm();
  await drain();
  assert.equal(restarted.events.post.length, 0, 'restart submitted inferred checkout details');
  assert.deepEqual(restarted.events.review, []);
  assert.deepEqual(restarted.events.alerts, []);
  assert.equal(restarted.confirmedCheckoutForm.current, null);
});

test('pickup review displays the shop, total and exact submitted terms, and consumes confirmation once', async () => {
  const run = await cartHarness();
  Object.assign(run.context, { fulfillmentType: 'pickup', isDelivery: false });
  const { review, confirm } = run.present();
  assert.deepEqual(asPlain(review.pickupShops), ['Fixture shop · Damak']);
  assert.equal(review.payload.delivery_address, undefined);
  assert.equal(review.payload.delivery_area, undefined);
  assert.equal(review.payload.address_label, undefined);
  const terms = JSON.stringify(run.checkoutTerms(review));
  assert.match(terms, /Fixture shop · Damak/);
  assert.match(terms, /Original note/);
  assert.doesNotMatch(terms, /Ward 1|Blue gate/);
  run.context.paymentMethod = 'khalti';
  await Promise.all([confirm(), confirm()]);
  await confirm();
  assert.deepEqual(asPlain(run.events.post), [[intent, asPlain(review.payload), 12]]);
  assert.equal(run.events.nav.length, 1);
});

test('new review rejects changed quote or stale account confirmation', async () => {
  const run = await cartHarness();
  const beforeChange = run.present();
  run.context.cartRevisionRef.current = newer.revision;
  await beforeChange.confirm();
  assert.equal(run.events.errors.at(-1), en.cart.checkoutReviewChanged);
  run.context.cartRevisionRef.current = revision;
  const beforeSignOut = run.present();
  run.invalidate();
  await beforeSignOut.confirm();
  assert.deepEqual(run.events.post, []);
});

test('400 rejection, 503 unavailable, and pre-processing timeout preserve pending until fenced', async () => {
  for (const [failure, notice] of [
    [httpError(400, { code: 'checkout_abandoned' }), en.cart.checkoutRejected],
    [httpError(503), en.cart.checkoutServiceUnavailable],
    [new Error('timeout before processing'), 'unknown'],
  ]) {
    const run = await cartHarness({ checkoutCart: async () => { throw failure; } });
    await run.present().confirm();
    assert.equal(run.events.notice.at(-1), notice);
    await run.checkCheckoutStatus(key, intent);
    assert.deepEqual(asPlain(run.checkoutJournalRef.current.pending), intent);
    run.confirmDiscardCheckout(intent);
    const buttons = run.events.alerts.at(-1)[2];
    assert.equal(run.events.discard.length, 0);
    buttons[1].onPress();
    await drain();
    assert.equal(run.checkoutJournalRef.current.pending, null);
  }
});

test('Check and confirmed Discard serialize in both directions', async () => {
  for (const checkFirst of [true, false]) {
    const started = deferred();
    const answer = deferred();
    const run = await cartHarness({
      checkoutCart: async () => { throw new Error('synthetic timeout'); },
      getCheckout: async () => { started.resolve(); return answer.promise; },
      discardCheckout: async () => { started.resolve(); return answer.promise; },
    });
    await run.present().confirm();
    if (checkFirst) {
      void run.checkCheckoutStatus(key, intent);
      await started.promise;
      run.confirmDiscardCheckout(intent);
      assert.equal(run.events.alerts.length, 0);
    } else {
      run.confirmDiscardCheckout(intent);
      const confirmDiscard = run.events.alerts[0][2][1].onPress;
      await run.checkCheckoutStatus(key, intent);
      confirmDiscard();
      await started.promise;
      await run.checkCheckoutStatus(key, intent);
      confirmDiscard();
    }
    assert.equal(run.events.lookup.length, Number(checkFirst));
    assert.equal(run.events.discard.length, Number(!checkFirst));
    answer.resolve(reply('not_applicable'));
    await drain();
    assert.equal(run.checkoutJournalRef.current.pending, null);
    assert.equal(run.events.result.at(-1).orders[0].id, 17);
    assert.equal(run.events.notice.includes('discarded'), false);
  }
});

function pendingRecoveryView(run, overrides = {}) {
  const cart = tree.statements.find((node) =>
    ts.isFunctionDeclaration(node) && node.name?.text === 'CartForAccount');
  const rendered = cart.body.statements.filter((node) =>
    (ts.isVariableStatement(node) && node.declarationList.declarations.some(({ name }) =>
      ['priorCheckoutKeys', 'checkoutRecovery'].includes(name.getText(tree)))) ||
    (ts.isIfStatement(node) && node.expression.getText(tree) === 'checkingOut || pendingIntent || checkoutStorageError'));
  assert.equal(rendered.length, 3);
  const render = new vm.Script(js(`(() => { ${rendered.map((node) => node.getText(tree)).join('\n')} })()`));
  Object.assign(run.context, {
    pendingIntent: intent,
    checkoutJournal: run.checkoutJournalRef.current,
    checkoutStorageError: true,
    checkingOut: false,
    recoveredCheckout: null,
    previousCheckout: null,
    heldCheckout: null,
    unpersistedCheckoutResult: null,
    checkoutNotice: '',
    previousCheckoutNotice: '',
    originalReview: null,
    canRetryCheckout: false,
    hasPaymentOperation: false,
    paymentOperation: null,
    checkoutHeading: {},
    insets: { bottom: 0 },
    SPACING: { md: 8, xl: 24 },
    ScrollView: 'ScrollView',
    Card: 'Card',
    Button: 'Button',
    darkPrimary: undefined,
    previousPayments: 'saved wallet payment actions',
    paymentModal: 'wallet recovery modal',
    ...run,
    ...overrides,
  });
  const ui = render.runInNewContext(run.context);
  function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (node?.type === 'Button') return [node.props];
    return node?.children?.flatMap(buttons) ?? [];
  }
  return { ui, actions: buttons(ui) };
}

test('pending recovery renders previous wallet paths and their checks leave the new intent unresolved', async () => {
  const stored = storedCheckout();
  stored.storage.set('checkout-recovery:9', JSON.stringify({ pending: intent, walletKeys: [otherKey] }));
  const wallet = reply('ready', otherKey, 'esewa');
  const run = await cartHarness({ stored, getCheckout: async () => wallet });
  const { ui, actions } = pendingRecoveryView(run);
  assert.ok(ui.children.includes('saved wallet payment actions'));
  assert.ok(ui.children.includes('wallet recovery modal'));
  assert.equal(actions.find(({ title }) => title === en.cart.checkoutCheck).disabled, true);
  const previousCheck = actions.find(({ title }) => title === en.cart.checkoutPrevious.replace('{reference}', otherKey.slice(-8)));
  assert.equal(previousCheck.disabled, false);
  previousCheck.onPress();
  await drain();
  assert.deepEqual(run.events.lookup, [[otherKey, 12]]);
  assert.deepEqual(asPlain(run.events.result.at(-1)), wallet);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.pending), intent);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.walletKeys), [otherKey]);
  assert.deepEqual(run.events.initialize, []);
  assert.deepEqual(run.events.open, []);
});

test('failed resolution shows an alternate current purchase separately and keeps its wallet on hold', async () => {
  const stored = storedCheckout();
  const olderKey = 'ef71935a-b8ec-47bc-abb2-f4a401906141';
  stored.storage.set('checkout-recovery:9', JSON.stringify({ pending: intent, walletKeys: [olderKey] }));
  const currentOrder = reply('ready', otherKey, 'esewa');
  const olderOrder = {
    ...reply('ready', olderKey),
    payment: { ...reply('ready', olderKey).payment, transaction_uuid: 'prior-wallet-attempt' },
  };
  stored.io.setItem = async () => { throw new Error('resolution unavailable'); };
  const run = await cartHarness({ stored, discardCheckout: async () => currentOrder, getCheckout: async () => olderOrder });
  await run.discardCheckoutIntent(intent);
  assert.deepEqual(asPlain(run.events.unpersisted.at(-1)), currentOrder);
  assert.deepEqual(run.events.result, []);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.pending), intent);
  assert.ok(run.context.journalFailed.current);
  const { ui, actions } = pendingRecoveryView(run, {
    unpersistedCheckoutResult: currentOrder, heldCheckout: currentOrder, viewPaymentOrders: () => {},
  });
  assert.ok(JSON.stringify(ui).includes(en.cart.checkoutOrderPlaced));
  assert.ok(actions.find(({ title }) => title === en.cart.paymentViewOrders));
  assert.ok(!actions.some(({ title }) => title === en.cart.checkoutContinuePayment));
  const olderCheck = actions.find(({ title }) => title === en.cart.checkoutPrevious.replace('{reference}', olderKey.slice(-8)));
  olderCheck.onPress();
  await drain();
  assert.deepEqual(asPlain(run.events.result.at(-1)), olderOrder);
  assert.deepEqual(asPlain(run.events.unpersisted.at(-1)), currentOrder);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.pending), intent);
  assert.deepEqual(run.events.initialize, []);
  assert.deepEqual(run.events.open, []);
});

test('background during persistence reconciles the journal and prevents the stale POST', async () => {
  const stored = storedCheckout();
  const entered = deferred();
  const release = deferred();
  const write = stored.io.setItem;
  stored.io.setItem = async (name, value) => {
    entered.resolve();
    await release.promise;
    await write(name, value);
  };
  const run = await cartHarness({ stored });
  const confirming = run.present().confirm();
  await entered.promise;
  run.blur();
  release.resolve();
  await confirming;
  run.focus();
  assert.deepEqual(run.events.post, []);
  assert.deepEqual(asPlain(run.checkoutJournalRef.current.pending), intent);
  assert.deepEqual(asPlain(run.confirmedCheckoutForm.current.intent), intent);
});

test('failed journal read and failed durable resolution prevent a replacement checkout', async () => {
  const unreadable = storedCheckout();
  unreadable.io.getItem = async () => { throw Error('read failed'); };
  const closed = await cartHarness({ stored: unreadable });
  await closed.present().confirm();
  assert.deepEqual(closed.events.post, []);
  const stored = storedCheckout();
  const write = stored.io.setItem;
  stored.io.setItem = async (name, value) => {
    if (JSON.parse(value).pending === null) throw Error('resolution write failed');
    return write(name, value);
  };
  const pending = await cartHarness({ stored, getCheckout: async () => reply('not_applicable') });
  await pending.present().confirm();
  assert.deepEqual(asPlain(pending.checkoutJournalRef.current.pending), intent);
  assert.equal(pending.events.nav.length, 0);
  assert.equal(pending.context.journalFailed.current, true);
  await pending.present().confirm();
  assert.equal(pending.events.post.length, 1);
  const restarted = await cartHarness({ stored, getCheckout: async () => reply('not_applicable') });
  stored.io.setItem = write;
  await restarted.checkCheckoutStatus(key, intent);
  assert.equal(restarted.checkoutJournalRef.current.pending, null);
});

test('a newly presented form cannot adopt an intent written by another mount', async () => {
  const stored = storedCheckout();
  const stale = await cartHarness({ stored });
  const confirmed = stale.present();
  await stored.api.persistCheckoutIntent(9, intent, () => true);
  await confirmed.confirm();
  assert.deepEqual(stale.events.post, []);
  assert.equal(stale.confirmedCheckoutForm.current, null);
  assert.equal(stale.context.journalFailed.current, true);
  assert.deepEqual(asPlain(await stored.api.loadCheckoutJournal(9, () => true)),
    { pending: intent, walletKeys: [] });
});

test('account switch during Check cannot resolve the previous account journal or display its purchase', async () => {
  const stored = storedCheckout();
  await stored.api.persistCheckoutIntent(9, intent, () => true);
  const entered = deferred();
  const answer = deferred();
  const previous = await cartHarness({ stored, getCheckout: async () => {
    entered.resolve();
    return answer.promise;
  } });
  const check = previous.checkCheckoutStatus(key, intent);
  await entered.promise;
  previous.invalidate();
  const next = await cartHarness({ stored, user: 10, session: 13 });
  answer.resolve(reply('ready', key, 'esewa'));
  await check;
  assert.deepEqual(previous.events.result, []);
  assert.deepEqual(previous.events.open, []);
  assert.deepEqual(asPlain(await stored.api.loadCheckoutJournal(9, () => true)),
    { pending: intent, walletKeys: [] });
  assert.deepEqual(asPlain(next.checkoutJournalRef.current), { pending: null, walletKeys: [] });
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
  run.context.cartRevisionRef.current = newer.revision;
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
