const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, imports = {}) {
  const source = readFileSync(path.join(__dirname, '../src', file + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (name) => {
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  });
  return exports;
}
const bs = load('utils/bsCalendar');
const marketplace = load('utils/marketplaceUtils', { '../constants/config': {}, './bsCalendar': bs });
const utils = load('utils/plannerUtils', { './bsCalendar': bs });
const model = load('components/planner/model', { '../../utils/bsCalendar': bs });
const lines = [
  ['Clay lamps', 25, 18],
  ['Cotton wicks', 10, 12],
  ['Garlands', 75, 4],
].map(([name, unit_price, quantity], i) => ({ product_id: i + 1, name, unit_price, quantity }));
function plan(fields = {}) {
  return {
    id: 7,
    festival: 9,
    life_ritual: null,
    custom_title: '',
    target_date_ad: '2026-11-08',
    notes: '',
    guest_count: 15,
    space_size: 'full_home',
    city: 'Damak',
    budget_npr: '1000.00',
    tier: 'standard',
    planned_items: lines,
    readiness_version: 3,
    readiness_percent: 25,
    applicable_steps: 4,
    completed_steps: 1,
    supplies_state: 'pending',
    ceremony_lead_not_required: false,
    priest_arranged: false,
    final_check_done: false,
    ceremony_booking_id: null,
    ceremony_booking_state: null,
    milestones: Object.keys(model.pages).map((key, i) => ({
      key,
      completed: i === 0,
      applicable: true,
      source: i === 0 ? 'saved_plan' : null,
    })),
    ...fields,
  };
}

test('draft preferences never claim credit, undecided persists as pending and only explicit exclusions remove steps', () => {
  assert.equal(model.nextStep(), undefined);
  for (const value of ['deciding', 'needed'])
    assert.deepEqual(model.preferences(value, value), {
      supplies_state: 'pending',
      ceremony_lead_not_required: false,
    });
  assert.deepEqual(model.preferences('excluded', 'excluded'), {
    supplies_state: 'not_required',
    ceremony_lead_not_required: true,
  });
});
test('two, three and four applicable steps preserve server percentage, review and completion evidence', () => {
  for (const [n, percent] of [
    [2, 50],
    [3, 33],
    [4, 25],
  ]) {
    const p = plan({ readiness_percent: percent, applicable_steps: n });
    p.milestones[1].applicable = n === 4;
    p.milestones[2].applicable = n >= 3;
    assert.equal(model.checkedPlan(p).readiness_percent, percent);
    assert.equal(model.nextStep(p), p.milestones[5 - n].key);
    p.milestones.forEach((s) => (s.completed = s.applicable));
    assert.equal(model.nextStep(p), undefined);
  }
  assert.throws(() => model.checkedPlan(plan({ readiness_version: undefined })));
  assert.throws(() => model.checkedPlan(plan(), 8));
});
test('only owner ceremonies with matching Kathmandu date and compatible references reach the picker', () => {
  const b = {
    id: 1,
    customer: 5,
    booking_type: 'ceremony',
    scheduled_start_at: '2026-11-07T18:30:00Z',
    scheduled_end_at: '2026-11-07T20:30:00Z',
    festival: 9,
  };
  assert.ok(model.compatible(b, plan(), 5));
  for (const fields of [
    { customer: 6 },
    { booking_type: 'consultation' },
    { festival: 8 },
    { life_ritual: 1 },
    { scheduled_end_at: null },
    { scheduled_start_at: '2026-11-07T18:00:00Z' },
  ])
    assert.equal(model.compatible({ ...b, ...fields }, plan(), 5), false);
});
test('raw IDs and legacy purchase flags never hide historical review or grant preparation', () => {
  const p = plan({ is_package_ordered: true, pandit_booking_id: 8, supplies_state: 'review_required' });
  p.milestones[1].review_required = true;
  p.milestones[1].review_reason = 'legacy_booking_unverified';
  assert.equal(model.nextStep(p), 'book_pandit');
  assert.equal(model.checkedPlan(p).completed_steps, 1);
});
test('materiality aggregates repeated products, ignores display changes and distinguishes occurrence, list and applicability', () => {
  const p = plan({ final_check_done: true, supplies_state: 'ready', priest_arranged: true });
  assert.deepEqual(
    model.affected(p, {
      guest_count: 50,
      notes: 'note',
      planned_items: [...lines.slice(1), { ...lines[0], quantity: 9 }, { ...lines[0], quantity: 9 }],
    }),
    [],
  );
  assert.deepEqual(model.affected(p, { tier: 'grand' }), ['order_package', 'final_fresh_check']);
  assert.deepEqual(model.affected(p, { ceremony_lead_not_required: true }), ['final_fresh_check']);
  assert.deepEqual(model.affected(p, { target_date_ad: '2026-11-09' }), [
    'book_pandit',
    'order_package',
    'final_fresh_check',
  ]);
  assert.equal(model.nextStep(plan({ target_date_ad: '2018-01-01' })), 'book_pandit');
});
test('repeated conflicts preserve only edited fields and advance the comparison base', () => {
  const original = plan(),
    local = { ...model.initialDraft(original), notes: 'my note' };
  const remote = plan({ notes: 'other', guest_count: 22 });
  const revised = model.rebase(original, local, remote);
  assert.equal(revised.guest_count, '22');
  assert.equal(revised.notes, 'my note');
  const next = plan({ guest_count: 60 });
  assert.equal(model.rebase(remote, revised, next).guest_count, '60');
  assert.deepEqual(model.edits(remote, revised, false), { notes: 'my note' });
  assert.deepEqual(model.edits(remote, revised, true), {});
});
test('Nepali quantities, package validation, item adjustment and unknown price suppression', () => {
  const d = model.initialDraft(plan());
  assert.equal(model.ascii('१५'), '15');
  for (const n of ['1', '500']) assert.ok(model.validScale({ ...d, guest_count: n }));
  for (const n of ['', '0', '501', '2.5'])
    assert.equal(model.validScale({ ...d, guest_count: n }), false);
  for (const budget_npr of ['NaN', '-1', '0.5', '1.234', '100000000'])
    assert.equal(model.validScale({ ...d, budget_npr }), false);
  assert.equal(model.adjust(lines[0], 1).line_total, 475);
  assert.equal(model.adjust(lines[0], 100).quantity, 99);
  assert.equal(model.adjust(lines[0], -100).quantity, 1);
  for (const unit_price of [null, undefined, '', NaN, -1])
    assert.equal(model.estimate([{ ...lines[0], unit_price }]), null);
});
function outcome(added = [7, 10, 0], previous = [3, 2, 0], covered = [10, 12, 0]) {
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  return {
    tracked_celebration_id: 7,
    total_units_requested: 34,
    total_units_added: sum(added),
    total_units_shortfall: 34 - sum(covered),
    outcome:
      sum(covered) < 34
        ? sum(added)
          ? 'partial'
          : 'none_added'
        : sum(added)
          ? 'full'
          : 'already_sufficient',
    lines: lines.map((i, n) => ({
      product_id: i.product_id,
      name: i.name,
      requested_quantity: i.quantity,
      previous_quantity: previous[n],
      added_quantity: added[n],
      covered_quantity: covered[n],
      shortfall_quantity: i.quantity - covered[n],
    })),
  };
}
test('Board B Tihar Standard preserves exact requested, previous, added, covered, short and estimated amounts', () => {
  const result = outcome();
  assert.deepEqual(
    result.lines.map((l) => l.shortfall_quantity),
    [8, 0, 4],
  );
  assert.deepEqual(
    [result.total_units_requested, result.total_units_added, result.total_units_shortfall],
    [34, 17, 12],
  );
  assert.deepEqual(model.importSummary(plan(), result), {
    previous: 5,
    covered: 22,
    fullValue: 870,
    coveredValue: 370,
    addedValue: 275,
  });
});
test('full, none, already sufficient and reduced stock respect server coverage rather than previous plus added', () => {
  const all = [18, 12, 4],
    zero = [0, 0, 0];
  for (const r of [
    outcome(all, zero, all),
    outcome(zero, zero, zero),
    outcome(zero, all, all),
    outcome(zero, all, [10, 12, 0]),
  ]) {
    assert.equal(model.importSummary(plan(), r).covered, 34 - r.total_units_shortfall);
  }
  assert.throws(() => model.importSummary(plan(), { ...outcome(), total_units_added: 22 }));
  assert.throws(() => model.importSummary(plan({ id: 8 }), outcome()));
});
test('Protected write adapter pins the session, exact ID and version and never posts client quantities to import', async () => {
  const calls = [];
  const api = {};
  for (const method of ['patch', 'post', 'get', 'delete'])
    api[method] = async (...args) => {
      calls.push([method, ...args]);
      return { data: {} };
    };
  const service = load('services/festivalService', {
    './apiClient': api,
    '../constants/config': {
      API_ENDPOINTS: {
        trackedCelebrationDetail: (id) => 'plan/' + id,
        trackedPackageReview: (id) => 'review/' + id,
        trackedPackageImport: (id) => 'import/' + id,
        stopTracking: (id) => 'stop/' + id,
      },
    },
  });
  for (const change of [
    { supplies_state: 'ready' },
    { supplies_state: 'pending' },
    { priest_arranged: true },
    { priest_arranged: false },
    { ceremony_booking_id: null },
    { final_check_done: true },
    { final_check_done: false },
  ]) {
    await service.updateTrackedCelebration(7, change, 3, 4);
    assert.deepEqual(calls.pop(), [
      'patch',
      'plan/7',
      { ...change, readiness_version: 3 },
      { authSession: 4 },
    ]);
  }
  const fields = { readiness_version: 3, cart_revision: 'r1' };
  await service.reviewTrackedPackage(7, 3, 'r1', 4);
  assert.deepEqual(calls.pop(), ['post', 'review/7', fields, { authSession: 4 }]);
  const protectedFields = { ...fields, review_proof: 'reviewed' };
  await service.addTrackedPackageToCart({ ...protectedFields, tracked_celebration_id: 7, lines }, 4);
  assert.deepEqual(calls.pop(), ['post', 'import/7', protectedFields, { authSession: 4 }]);
  await service.deleteTrackedCelebration(7, 3, 4);
  assert.deepEqual(calls.pop(), [
    'delete',
    'stop/7',
    { params: { readiness_version: 3 }, authSession: 4 },
  ]);
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { resolve, promise };
}
function screen(params = { trackedId: 7 }) {
  const slots = [],
    calls = [];
  let index = 0,
    focus,
    visible = true,
    session = 4,
    active,
    record = plan();
  function useState(value) {
    const id = index++;
    if (!(id in slots)) slots[id] = typeof value === 'function' ? value() : value;
    return [
      slots[id],
      (v) => {
        slots[id] = typeof v === 'function' ? v(slots[id]) : v;
      },
    ];
  }
  const react = {
    useState,
    useRef: (v) => useState(() => ({ current: v }))[0],
    useCallback: (fn) => fn,
  };
  const api = {
    fetchTrackedCelebrationDetail: async (id) => record,
    updateTrackedCelebration: async (id, patch, v, s) => {
      calls.push([id, patch, v, s]);
      return (record = plan({ ...record, ...patch, readiness_version: v + 1 }));
    },
    createTrackedCelebration: async (patch) => {
      calls.push(patch);
      return record;
    },
    reviewTrackedPackage: async (id, version, revision, session) => {
      state.reviews.push([id, version, revision, session]);
      return {
        tracked_celebration_id: id,
        readiness_version: version,
        cart_revision: revision,
        expires_at: '2030-01-01T00:00:00Z',
        review_proof: 'proof-' + state.reviews.length,
        lines: outcome().lines.map((l) => ({
          ...l,
          available: true,
          shop_id: 77,
          merchant_reference: 'E1A1-A224-B344',
          shop_name: 'Original',
          shop_city: 'Damak',
        })),
      };
    },
    addTrackedPackageToCart: async (review, session) => {
      calls.push([review.review_proof, session]);
      return {
        ...outcome(),
        cart: { cart_revision: 'after', items: [] },
        lines: outcome().lines.map((l, n) => ({ ...l, shop_id: review.lines[n].shop_id })),
      };
    },
    deleteTrackedCelebration: async (...args) => calls.push(args),
  };
  const state = {
    api,
    calls,
    list: [],
    cart: {
      cart_revision: 'r1',
      items: [
        { product: 1, quantity: 3 },
        { product: 2, quantity: 2 },
      ],
    },
    reviews: [],
    journal: async () => ({ pending: null }),
    cartReads: 0,
    change: (p) => (record = p),
    expire: () => session++,
    blur: () => {
      visible = false;
      active();
    },
    resume: () => {
      visible = true;
      active = focus();
    },
    navigate: [],
    recommend: async (v) => ({ packages: [{ tier: 'standard', items: lines }], inputs: v }),
  };
  const nav = {
    isFocused: () => visible,
    push: (...args) => state.navigate.push(args),
    goBack: () => state.navigate.push('back'),
  };
  const a = new Proxy({}, { get: (_, k) => k });
  const { usePlanner } = load('components/planner/usePlanner', {
    react,
    'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
    '@react-navigation/native': { useFocusEffect: (fn) => (focus = fn) },
    '../../context/AuthContext': {
      useAuth: () => ({
        authSession: 4,
        user: { id: 5, role: 'customer', city: state.city ?? 'Damak' },
      }),
    },
    '../../hooks/useKathmanduToday': { useKathmanduToday: () => '2026-11-01' },
    '../../services/apiClient': { isAuthSessionCurrent: (s) => s === session },
    '../../services/festivalService': api,
    '../../services/aiService': {
      generateCelebrationPackages: async (payload) => state.recommend(payload),
    },
    '../../utils/checkoutRecovery': { loadCheckoutJournal: (...args) => state.journal(...args) },
    '../../services/orderService': {
      getCart: async () => {
        state.cartReads++;
        if (!state.cart) throw Error();
        return state.cart;
      },
    },
    '../../utils/marketplaceUtils': marketplace,
    '../../utils/shopping': { canShop: () => true },
    '../../utils/plannerUtils': utils,
    './Entries': {
      ownedPlans: async () => {
        if (!state.list) throw Error();
        return state.list;
      },
    },
    './controls': { useCopy: () => ({ a, language: state.language || 'en' }) },
    './model': model,
  });
  state.render = () => {
    index = 0;
    return usePlanner({ navigation: nav, route: { params } });
  };
  state.start = async () => {
    state.render();
    state.resume();
    await tick();
    return state.render();
  };
  return state;
}

test('lookup loading, failed lookup, retry and exact multi-plan choice do not create duplicates', async () => {
  const s = screen({ festivalId: 9, occasion: { date_start: '2026-11-08' } });
  assert.equal(s.render().busy, true);
  s.list = null;
  let m = await s.start();
  assert.equal(m.stale, true);
  await m.preview.save();
  s.list = [plan(), plan({ id: 11 }), plan({ id: 8, festival: 4 })];
  await m.refresh();
  m = s.render();
  assert.deepEqual(
    m.matches.map((p) => p.id),
    [7, 11],
  );
  await m.preview.save();
  assert.equal(s.calls.length, 0);
  m.open(11);
  assert.deepEqual(s.navigate, [['CelebrationPlanner', { trackedId: 11 }]]);
});
test('a race before creation rechecks the owned list and a successful preview uses the new exact ID', async () => {
  const s = screen({ festivalId: 9, occasion: { date_start: '2026-11-08' } });
  const m = await s.start();
  assert.equal(m.plan, undefined);
  s.list = [plan()];
  await m.preview.save();
  assert.equal(s.calls.length, 0);
  s.list = [];
  await s.render().refresh();
  await s.render().preview.save();
  assert.equal(s.calls[0].supplies_state, 'pending');
  assert.equal(s.calls[0].ceremony_lead_not_required, false);
  assert.equal(s.calls[0].readiness_version, undefined);
  assert.equal(s.render().plan.id, 7);
});
test('409 reload keeps draft, remote edits and newest version without replay until a fresh action', async () => {
  const s = screen();
  const m = await s.start();
  m.go('edit');
  m.update({ notes: 'mine' });
  const update = s.api.updateTrackedCelebration;
  let attempts = 0;
  s.api.updateTrackedCelebration = async () => {
    attempts++;
    throw { response: { status: 409, data: { code: 'readiness_version_changed' } } };
  };
  s.change(plan({ readiness_version: 5, guest_count: 42, notes: 'from phone' }));
  await s.render().patch({ notes: 'mine' }, 'home');
  const conflict = s.render();
  assert.equal(conflict.page, 'conflict');
  assert.equal(conflict.draft.notes, 'mine');
  assert.equal(conflict.draft.guest_count, '42');
  assert.equal(attempts, 1);
  s.api.updateTrackedCelebration = update;
  conflict.go('edit');
  await s.render().patch({ notes: 'mine' }, 'home');
  assert.deepEqual(s.calls, [[7, { notes: 'mine' }, 5, 4]]);
});
test('stale refresh retains last plan and input, blocks mutation and allows deliberate retry', async () => {
  const s = screen();
  const m = await s.start();
  m.go('edit');
  m.update({ notes: 'mine' });
  const fetch = s.api.fetchTrackedCelebrationDetail;
  s.api.fetchTrackedCelebrationDetail = async () => {
    throw Error();
  };
  await s.render().refresh();
  const stale = s.render();
  assert.ok(stale.stale);
  assert.equal(stale.plan.id, 7);
  assert.equal(stale.draft.notes, 'mine');
  await stale.patch({ notes: 'mine' });
  assert.equal(s.calls.length, 0);
  s.api.fetchTrackedCelebrationDetail = fetch;
  await stale.refresh();
  assert.equal(s.render().stale, false);
});
test('same-version booking transitions refresh on focus and preserve authoritative independent credit once', async () => {
  const s = screen();
  await s.start();
  for (const [state, manual, source] of [
    ['requested', false, null],
    ['confirmed', false, 'booking'],
    ['awaiting_acknowledgement', false, 'booking'],
    ['completed', false, 'booking'],
    ['confirmed', true, 'manual'],
    ['cancelled', true, 'manual'],
    ['cancelled', false, null],
    ['unavailable', false, null],
  ]) {
    const p = plan({
      ceremony_booking_state: state,
      ceremony_booking_id: state === 'unavailable' ? null : 10,
      priest_arranged: manual,
      completed_steps: source ? 2 : 1,
    });
    Object.assign(p.milestones[1], { completed: !!source, source });
    s.blur();
    s.change(p);
    s.resume();
    await tick();
    const v = s.render().plan;
    assert.equal(v.completed_steps, source ? 2 : 1);
    assert.equal(v.milestones[1].source, source);
    assert.equal(v.ceremony_booking_state, state);
  }
});
test('booking picker closes on refresh or conflict and never replaces a newly linked booking', async () => {
  for (const conflict of [false, true]) {
    const s = screen();
    (await s.start()).enter('bookings');
    const picker = s.render();
    assert.equal(picker.page, 'bookings');
    s.change(
      plan({ readiness_version: 4, ceremony_booking_id: 101, ceremony_booking_state: 'confirmed' }),
    );
    let attempts = 0;
    s.api.updateTrackedCelebration = async () => {
      attempts++;
      throw { response: { status: 409, data: { code: 'readiness_version_changed' } } };
    };
    const link = { ceremony_booking_id: 202 };
    if (conflict) await picker.patch(link, 'lead');
    else await picker.refresh();
    await picker.patch(link, 'lead');
    const current = s.render();
    assert.equal(current.page, 'lead');
    assert.equal(current.plan.ceremony_booking_id, 101);
    current.enter('bookings');
    assert.equal(s.render().page, 'lead');
    await s.render().patch(link, 'lead');
    assert.equal(attempts, conflict ? 1 : 0);
  }
});
test('redacted links, historical references and excluded leads prevent linking until resolved', async () => {
  const s = screen();
  (await s.start()).enter('bookings');
  const historical = plan();
  historical.milestones[1].review_reason = 'legacy_booking_unverified';
  for (const next of [
    plan({ ceremony_booking_state: 'unavailable' }),
    historical,
    plan({ ceremony_lead_not_required: true }),
  ]) {
    s.change(next);
    await s.render().refresh();
    assert.equal(s.render().canChooseBooking, false);
    s.render().enter('bookings');
    assert.equal(s.render().page, 'lead');
  }
  assert.equal(s.calls.length, 0);
});
test('repeated taps send a single versioned request, late responses and delayed actions are fenced on logout', async () => {
  const s = screen();
  const m = await s.start();
  const wait = deferred();
  s.api.updateTrackedCelebration = async (...args) => {
    s.calls.push(args);
    return wait.promise;
  };
  const write = m.patch({ final_check_done: true });
  await m.patch({ final_check_done: true });
  assert.equal(s.calls.length, 1);
  s.expire();
  wait.resolve(plan({ final_check_done: true }));
  await write;
  await m.remove();
  assert.equal(s.calls.length, 1);
  assert.equal(s.render().plan.final_check_done, false);
});
test('out-of-order reads on a blurred route and mismatched plan IDs never replace the original', async () => {
  const s = screen();
  const m = await s.start();
  const wait = deferred();
  s.api.fetchTrackedCelebrationDetail = () => wait.promise;
  const pending = m.refresh();
  s.blur();
  wait.resolve(plan({ notes: 'late' }));
  await pending;
  assert.equal(s.render().plan.notes, '');
  s.api.fetchTrackedCelebrationDetail = async () => plan({ id: 12 });
  s.resume();
  await tick();
  assert.equal(s.render().stale, true);
  assert.equal(s.render().plan.id, 7);
});
test('recommendations use the chosen scale, fall back to available tier and keep edits on failure', async () => {
  const s = screen();
  const m = await s.start();
  m.go('configure');
  m.update({ guest_count: '25', tier: 'grand' });
  await s.render().calculate();
  const v = s.render();
  assert.equal(v.page, 'tiers');
  assert.equal(v.choices.inputs.guest_count, 25);
  assert.equal(v.choices.inputs.city, 'Damak');
  assert.equal(v.draft.tier, 'standard');
  assert.equal(s.calls.length, 0);
  s.recommend = async () => {
    throw Error();
  };
  await v.calculate();
  assert.equal(s.render().draft.planned_items[0].quantity, 18);
});
test('uncertain imports refresh Cart, block retry if unavailable and never confirm supplies', async () => {
  const s = screen();
  const m = await s.start();
  m.enter('supplies');
  await tick();
  await s.render().reviewItems();
  s.api.addTrackedPackageToCart = async (r, session) => {
    s.calls.push([r.review_proof, session]);
    s.cart = null;
    throw Error();
  };
  await s.render().importItems();
  const v = s.render();
  assert.equal(v.unknown, true);
  assert.equal(s.cartReads, 3);
  assert.equal(v.plan.supplies_state, 'pending');
  await v.importItems();
  assert.deepEqual(s.calls, [['proof-1', 4]]);
});
test('changed cart revision requires another explicit top-up action and result keeps the reviewed list', async () => {
  const s = screen();
  (await s.start()).enter('supplies');
  await tick();
  s.cart = { ...s.cart, cart_revision: 'r2' };
  await s.render().reviewItems();
  assert.equal(s.calls.length, 0);
  assert.equal(s.reviews.length, 0);
  await s.render().reviewItems();
  assert.deepEqual(s.reviews, [[7, 3, 'r2', 4]]);
  assert.equal(s.calls.length, 0);
  await s.render().importItems();
  assert.equal(s.render().result.response.total_units_shortfall, 12);
  assert.deepEqual(s.calls, [['proof-1', 4]]);
});
test('stop tracking preflights the exact plan and refuses deletion after an intervening version change', async () => {
  const s = screen();
  const m = await s.start();
  s.change(plan({ readiness_version: 4 }));
  await m.remove();
  assert.deepEqual(s.calls, []);
  await s.render().remove();
  assert.deepEqual(s.calls, [[7, 4, 4]]);
});

test('a reloaded package preserves deliberate line changes but takes remote edits to other quantities', () => {
  const base = plan(),
    d = model.initialDraft(base);
  d.planned_items = [model.adjust(lines[0], 2), ...lines.slice(1)];
  const remote = plan({ planned_items: [lines[0], model.adjust(lines[1], 1), lines[2]] });
  assert.deepEqual(
    model.rebase(base, d, remote).planned_items.map((i) => i.quantity),
    [20, 13, 4],
  );
});
test('strictly separated package save and cart import, including direct item adjustment', async () => {
  const s = screen();
  const m = await s.start();
  const edited = { ...m.draft, planned_items: [model.adjust(lines[0], 1), ...lines.slice(1)] };
  await m.patch(model.edits(m.plan, edited, true), 'supplies');
  assert.equal(s.calls.length, 1);
  const [id, body, v] = s.calls[0];
  assert.equal(id, 7);
  assert.equal(v, 3);
  assert.deepEqual(Object.keys(body), ['planned_items']);
  assert.equal(body.planned_items[0].quantity, 19);
  assert.equal(s.render().plan.supplies_state, 'pending');
});
test('material target date edits send the matching BS date and no positive confirmation', () => {
  const p = plan({ final_check_done: true, priest_arranged: true, supplies_state: 'ready' });
  const date = '2026-11-09';
  assert.deepEqual(model.edits(p, { ...model.initialDraft(p), target_date_ad: date }, false), {
    target_date_ad: date,
    target_date_bs: bs.adToBs(date).iso,
  });
});
test('all Planner surface and button states meet contrast floors across the five palettes', () => {
  const { THEMES } = load('constants/theme', { 'react-native': { Easing: { bezier: () => null } } });
  const light = (hex) => {
    const [r, g, b] = hex
      .slice(1)
      .match(/../g)
      .map((n) => parseInt(n, 16) / 255)
      .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [name, c] of Object.entries(THEMES)) {
    const dark = name === 'dark',
      accent = dark ? c.secondary : c.primaryDark;
    const pairs = [
      [dark ? c.textOnSecondary : c.textOnPrimary, accent],
      [c.textSecondary, c.surface],
      [c.textSecondary, c.surfaceElevated],
      [c.textSecondary, c.background],
      [c.textPrimary, c.successLight],
      [c.textPrimary, c.warningLight],
      [c.textPrimary, c.primaryLight],
      [c.textPrimary, c.surface],
      [c.textPrimary, c.background],
      [accent, c.surfaceElevated],
      [accent, c.background],
      [accent, c.surface],
      [c.success, c.successLight, 3],
      [c.textSecondary, c.successLight, 3],
    ];
    for (const [fg, bg, min = 4.5] of pairs) {
      const x = light(fg),
        y = light(bg);
      assert.ok((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= min, name + ' ' + fg + ' on ' + bg);
    }
  }
});

test('a read older than the just-saved version never restores the previous plan or permits writes', async () => {
  const s = screen(),
    m = await s.start();
  s.api.fetchTrackedCelebrationDetail = async () => plan();
  await m.patch({ notes: 'saved' }, 'home');
  const v = s.render();
  assert.ok(v.stale);
  assert.equal(v.plan.notes, 'saved');
  assert.equal(v.plan.readiness_version, 4);
  await v.patch({ notes: 'stale' });
  assert.equal(s.calls.length, 1);
  await v.refresh();
  assert.ok(s.render().stale);
  s.api.fetchTrackedCelebrationDetail = async () => plan({ readiness_version: 4, notes: 'saved' });
  await s.render().refresh();
  assert.equal(s.render().stale, false);
});
test('no line-by-line merge when latest IDs are duplicated', () => {
  const p = plan(),
    d = model.initialDraft(p);
  d.planned_items = [model.adjust(lines[0], 2), ...lines.slice(1)];
  const remote = plan({ planned_items: [lines[0], lines[0], lines[2]] });
  assert.deepEqual(model.rebase(p, d, remote).planned_items, d.planned_items);
});
test('recalculation sums repeated product quantities and an oversized saved quantity decreases by one', async () => {
  const s = screen();
  s.change(
    plan({
      planned_items: [
        { ...lines[0], quantity: 6 },
        { ...lines[0], quantity: 12 },
      ],
    }),
  );
  const m = await s.start();
  s.recommend = async (inputs) => ({
    inputs,
    packages: [{ tier: 'standard', items: [{ ...lines[0], quantity: 3 }] }],
  });
  await m.calculate();
  assert.equal(s.render().draft.planned_items[0].quantity, 18);
  assert.equal(model.adjust({ ...lines[0], quantity: 500 }, -1).quantity, 499);
});
test('restoring the saved scale after calculating a larger gathering cannot reuse larger quantities', async () => {
  const s = screen();
  const m = await s.start();
  s.recommend = async (inputs) => ({
    inputs,
    packages: [{ tier: 'standard', items: [{ ...lines[0], quantity: inputs.guest_count }] }],
  });
  m.update({ guest_count: '50' });
  await s.render().calculate();
  assert.equal(s.render().draft.planned_items[0].quantity, 50);
  s.render().update({ guest_count: '15' });
  await s.render().calculate();
  assert.equal(s.render().draft.planned_items[0].quantity, 18);
});
test('profile cities of 81–100 characters require an explicit All Cities choice before creating', async () => {
  for (const length of [80, 81, 100]) {
    const s = screen({ festivalId: 9, occasion: { date_start: '2026-11-08' } });
    s.city = 'x'.repeat(length);
    const m = await s.start();
    await m.preview.save();
    if (length > 80) {
      assert.equal(s.calls.length, 0);
      m.preview.setAllCities(true);
      await s.render().preview.save();
    }
    assert.equal(s.calls[0].city, length === 80 ? s.city : '');
  }
});
test('returning from Cart to the import result refreshes current quantities without another import', async () => {
  const s = screen();
  (await s.start()).enter('supplies');
  await tick();
  await s.render().reviewItems();
  await s.render().importItems();
  assert.equal(s.render().page, 'result');
  s.blur();
  s.cart = { cart_revision: 'updated', items: [{ product: 1, quantity: 5 }] };
  s.render();
  s.resume();
  await tick();
  assert.equal(s.render().cart.cart_revision, 'updated');
  assert.equal(s.calls.length, 1);
});

test('saved shop comparison uses exact product identity and recognizes changed names and cities', () => {
  const saved = { ...lines[0], shop_name: 'Supplier', shop_city: 'Damak' };
  const current = { ...saved, id: 1, shop: 55 };
  assert.equal(model.shopDiffers(saved, current), false);
  assert.equal(model.shopDiffers(saved, { ...current, shop_city: 'Itahari' }), true);
  assert.equal(model.shopDiffers(saved, { ...current, shop_name: 'Another supplier' }), true);
  assert.throws(() => model.shopDiffers(saved, { ...current, id: 2 }));
  assert.equal(model.adjust(saved, 1).shop_name, saved.shop_name);
});

async function supplies(s) {
  (await s.start()).enter('supplies');
  await tick();
  return s.render();
}
function rejectImport(s, code) {
  const accept = s.api.addTrackedPackageToCart;
  s.api.addTrackedPackageToCart = async (r, session) => {
    s.calls.push([r.review_proof, session]);
    throw { response: { status: 409, data: { code } } };
  };
  return () => (s.api.addTrackedPackageToCart = accept);
}
test('changed shop requires review and a fresh action bound to the same live association', async () => {
  const s = screen();
  s.change(
    plan({ planned_items: lines.map((i) => ({ ...i, shop_name: 'Original', shop_city: 'Damak' })) }),
  );
  const review = s.api.reviewTrackedPackage;
  s.api.reviewTrackedPackage = async (...args) => {
    const r = await review(...args);
    Object.assign(r.lines[2], {
      shop_id: 87 + s.reviews.length,
      shop_name: 'New',
      shop_city: 'Itahari',
    });
    return r;
  };
  const view = await supplies(s);
  await Promise.all([view.reviewItems(), view.reviewItems()]);
  assert.equal(s.calls.length, 0);
  assert.equal(s.render().shopReview.lines.length, 3);
  assert.equal(s.render().shopReview.lines[2].shop_id, 88);
  const restore = rejectImport(s, 'merchant_changed');
  await s.render().importItems();
  assert.equal(s.render().message, 'merchantChanged');
  assert.equal(s.render().shopReview, undefined);
  assert.equal(s.render().stale, false);
  restore();
  await s.render().reviewItems();
  assert.equal(s.render().shopReview.lines[2].shop_id, 89);
  assert.equal(s.render().merchantChanged, true);
  await s.render().importItems();
  assert.deepEqual(s.calls, [
    ['proof-1', 4],
    ['proof-2', 4],
  ]);
  assert.equal(s.render().page, 'result');
});

test('Nepali merchant reviews localize cities without treating equal translations as equal shop data', async () => {
  const s = screen();
  s.language = 'ne';
  const review = s.api.reviewTrackedPackage;
  let city = 'Itahari';
  s.api.reviewTrackedPackage = async (...args) => {
    const r = await review(...args);
    r.lines[0].shop_city = city;
    return r;
  };
  await (await supplies(s)).reviewItems();
  const first = s.render().shopReview;
  assert.equal(marketplace.localizeCity(first.lines[0].shop_city, 'ne'), 'इटहरी');
  city = 'इटहरी';
  rejectImport(s, 'offer_changed');
  await s.render().importItems();
  assert.equal(s.render().message, 'offerChanged');
  await s.render().reviewItems();
  assert.notEqual(s.render().shopReview.review_proof, first.review_proof);
  assert.notEqual(s.render().shopReview.lines[0].shop_city, first.lines[0].shop_city);
  assert.equal(s.calls.length, 1);
});

test('review failure and expired session block import, missing lines remain eligible for shortage reporting', async () => {
  for (const status of [404, 503, 200]) {
    const s = screen();
    const review = s.api.reviewTrackedPackage;
    s.api.reviewTrackedPackage = async (...args) => {
      if (status === 503) throw { response: { status } };
      const r = await review(...args);
      if (status === 200) s.expire();
      else r.lines[2] = { ...r.lines[2], available: false, shop_id: undefined };
      return r;
    };
    await (await supplies(s)).reviewItems();
    await s.render().importItems();
    assert.equal(s.calls.length, status === 404 ? 1 : 0);
    if (status === 503) assert.equal(s.render().message, 'shopCheckFailed');
  }
});

test('guest presets, localized custom input and single step changes share the 1–500 range', () => {
  for (const n of [5, 15, 25, 50]) {
    const typed = model.ascii(bs.toNepaliDigits(n));
    assert.equal(model.guestStep(typed, 1), String(n + 1));
    assert.equal(model.guestStep(typed, -1), String(n - 1));
  }
  assert.equal(model.guestStep('500', 1), '500');
  assert.equal(model.guestStep('1', -1), '1');
  assert.equal(model.guestStep('', 1), '1');
  assert.equal(model.guestStep('2.5', 1), '2.5');
});

test('the editable target and the festival date stay distinct as the countdown passes zero', () => {
  const original = plan({ date_start: '2026-11-06' });
  const draft = model.initialDraft(original);
  draft.target_date_ad = '2026-11-10';
  const changes = model.edits(original, draft, false);
  assert.deepEqual(
    ['2026-11-09', '2026-11-10', '2026-11-11'].map((today) =>
      utils.computeDaysRemainingFromIso(changes.target_date_ad, today),
    ),
    [1, 0, -1],
  );
  assert.equal(original.date_start, '2026-11-06');
  assert.equal(original.final_check_done, false);
  assert.equal(Object.hasOwn(changes, 'final_check_done'), false);
});

test('production booking route retains its internal name and has customer titles in both locales', () => {
  const stack = readFileSync(path.join(__dirname, '../src/navigation/AppNavigator.tsx'), 'utf8');
  assert.match(
    stack,
    /name="PanditBookingDetail"\s+component=\{PanditBookingDetailScreen\}\s+options=\{\{ title: t.pandits.bookingDetailTitle/,
  );
  for (const [lang, label] of [
    ['en', 'Booking details'],
    ['ne', 'बुकिङ विवरण'],
  ]) {
    const t = load('i18n/' + lang)[lang];
    assert.equal(t.pandits.bookingDetailTitle, label);
    assert.notEqual(t.preparation.inCart, t.preparation.previous);
    assert.notEqual(t.preparation.festivalDetails, t.preparation.open);
  }
});

test('saved rows keep full content and accessible plan identity, using ordinals only to resolve identical labels', () => {
  const { jsx, jsxs } = require('react/jsx-runtime');
  const source = readFileSync(path.join(__dirname, '../src/components/planner/Entries.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  const t = load('i18n/en').en;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs },
    'react-native': {
      Pressable: 'Pressable',
      View: 'View',
      useWindowDimensions: () => ({ fontScale: 2.143 }),
    },
    '../../constants/theme': load('constants/theme', {
      'react-native': { Easing: { bezier: () => null } },
    }),
    '../ui': { AppIcon: 'AppIcon' },
    './controls': {
      Label: 'Label',
      useCopy: () => ({
        a: t.preparation,
        b: t.planner,
        c: {},
        title: (r) => r.title_en,
        date: (d) => d,
        number: String,
        percent: (r) => r.readiness_percent + '%',
        count: (r) => r.completed_steps + '/' + r.applicable_steps,
      }),
    },
  };
  new Function('exports', 'require', outputText)(exports, (name) => mocks[name] || {});
  const p = plan({ title_en: 'A very long celebration ' + 'दिन'.repeat(40), notes: 'Evening' });
  const opened = [];
  const row = (other) =>
    exports.SavedRow({ plan: p, rows: [p, { ...p, id: 8, ...other }], open: (id) => opened.push(id) })
      .props;
  const different = row({ notes: 'Morning' });
  const fallback = t.preparation.planId.replace('{id}', '1');
  assert.ok(!different.accessibilityLabel.includes(fallback));
  assert.equal(different.accessibilityRole, 'button');
  for (const value of [p.title_en, p.notes, p.target_date_ad, t.preparation.target, '1/4', '25%'])
    assert.ok(different.accessibilityLabel.includes(value));
  assert.ok(row({}).accessibilityLabel.includes(fallback));
  different.onPress();
  assert.deepEqual(opened, [p.id]);
});

test('confirmation expires when a reviewed shop reverts or disappears before import', async () => {
  for (const code of ['merchant_changed', 'offer_changed']) {
    const s = screen();
    await (await supplies(s)).reviewItems();
    const page = s.render();
    const restore = rejectImport(s, code);
    await page.importItems();
    await page.importItems();
    assert.equal(s.calls.length, 1);
    assert.equal(s.render().shopReview, undefined);
    assert.equal(s.render().result, undefined);
    restore();
    await s.render().reviewItems();
    await s.render().importItems();
    assert.deepEqual(s.calls, [
      ['proof-1', 4],
      ['proof-2', 4],
    ]);
  }
});
test('legacy display data never authorizes import, and cancel, blur and repeated taps retire review actions', async () => {
  const s = screen();
  await (await supplies(s)).reviewItems();
  const first = s.render();
  assert.equal(first.page, 'cartReview');
  first.go('supplies');
  await first.importItems();
  assert.equal(s.calls.length, 0);
  await s.render().reviewItems();
  const second = s.render();
  s.blur();
  s.resume();
  await tick();
  await second.importItems();
  assert.equal(s.calls.length, 0);
  await s.render().reviewItems();
  const third = s.render();
  await Promise.all([third.importItems(), third.importItems()]);
  assert.deepEqual(s.calls, [['proof-3', 4]]);
});

test('review response must cover each saved product, current quantities, version and Cart exactly', async () => {
  const s = screen();
  const valid = await s.api.reviewTrackedPackage(7, 3, 'r1', 4);
  const [one, two, three] = valid.lines;
  for (const changes of [
    { cart_revision: 'other' },
    { readiness_version: 4 },
    { tracked_celebration_id: 1 },
    { review_proof: '' },
    { lines: [one, one, two] },
    { lines: [one, two] },
    { lines: [{ ...one, previous_quantity: 4, added_quantity: 6 }, two, three] },
    { lines: [{ ...one, added_quantity: 9 }, two, three] },
    { lines: [{ ...one, shop_id: undefined }, two, three] },
    { lines: [{ ...one, merchant_reference: undefined }, two, three] },
    { lines: [{ ...one, available: false }, two, three] },
  ])
    assert.throws(() => model.checkedReview(plan(), s.cart, { ...valid, ...changes }));
});

test('pending and unreadable purchase journals block review or last-moment import without blocking preparation', async () => {
  for (const timing of ['before', 'during']) {
    for (const unreadable of [false, true]) {
      const s = screen();
      const page = await supplies(s);
      if (timing === 'during') await page.reviewItems();
      s.journal = async (id, valid) => {
        assert.equal(id, 5);
        assert.equal(valid(), true);
        if (unreadable) throw Error();
        return { pending: { key: 'open' } };
      };
      if (timing === 'during') await s.render().importItems();
      else await page.reviewItems();
      const blocked = s.render();
      assert.equal(blocked.message, 'pendingPurchase');
      assert.equal(blocked.shopReview, undefined);
      assert.equal(blocked.page, 'supplies');
      assert.equal(s.calls.length, 0);
      await blocked.patch({ supplies_state: 'ready' }, 'supplies');
      assert.equal(s.render().plan.supplies_state, 'ready');
      s.journal = async () => ({ pending: null, walletKeys: ['previous'] });
      s.blur();
      s.render();
      s.resume();
      await tick();
      await s.render().reviewItems();
      assert.equal(s.render().page, 'cartReview');
      assert.equal(s.render().purchaseBlocked, false);
    }
  }
});

test('non-plan conflicts retain the current plan version, refresh Cart and require a new review', async () => {
  for (const [code, message] of [
    ['cart_changed', 'cartChanged'],
    ['quantity_changed', 'quantityChanged'],
    ['review_invalid', 'reviewExpired'],
    ['review_expired', 'reviewExpired'],
  ]) {
    const s = screen();
    await (await supplies(s)).reviewItems();
    const restore = rejectImport(s, code);
    await s.render().importItems();
    const page = s.render();
    assert.equal(page.message, message);
    assert.equal(page.plan.readiness_version, 3);
    assert.equal(page.stale, false);
    assert.equal(page.shopReview, undefined);
    assert.equal(s.cartReads, 3);
    restore();
    await page.importItems();
    assert.equal(s.calls.length, 1);
    await s.render().reviewItems();
    await s.render().importItems();
    assert.equal(s.render().result.response.total_units_added, 17);
  }
});

test('zero-add outcome does not reuse its proof, a restock needs a fresh deliberate review', async () => {
  const s = screen();
  const review = s.api.reviewTrackedPackage;
  const submit = s.api.addTrackedPackageToCart;
  s.api.reviewTrackedPackage = async (...args) => {
    const r = await review(...args);
    return { ...r, lines: r.lines.map((l) => ({ ...l, added_quantity: 0, covered_quantity: 0 })) };
  };
  s.api.addTrackedPackageToCart = async (r) => {
    s.calls.push(r.review_proof);
    return { ...outcome([0, 0, 0], [3, 2, 0], [0, 0, 0]), cart: s.cart };
  };
  await (await supplies(s)).reviewItems();
  const old = s.render();
  await old.importItems();
  assert.equal(s.render().result.response.outcome, 'none_added');
  s.api.reviewTrackedPackage = review;
  s.api.addTrackedPackageToCart = submit;
  await old.importItems();
  assert.deepEqual(s.calls, ['proof-1']);
  s.render().enter('supplies');
  await tick();
  await s.render().reviewItems();
  assert.equal(s.calls.length, 1);
  await s.render().importItems();
  assert.equal(s.render().result.response.total_units_added, 17);
  assert.deepEqual(s.calls[1], ['proof-2', 4]);
});

test('lost import response requires a fresh review after Cart reconciliation', async () => {
  const s = screen();
  await (await supplies(s)).reviewItems();
  s.api.addTrackedPackageToCart = async (r) => {
    s.calls.push(r.review_proof);
    s.cart = { ...s.cart, cart_revision: 'updated' };
    throw Error();
  };
  await s.render().importItems();
  assert.equal(s.render().cart.cart_revision, 'updated');
  assert.equal(s.render().unknown, true);
  assert.equal(s.render().shopReview, undefined);
  await s.render().importItems();
  await s.render().reviewItems();
  assert.deepEqual(s.calls, ['proof-1']);
  assert.deepEqual(s.reviews[1], [7, 3, 'updated', 4]);
});

test('a delete conflict after preflight preserves local edits and requires fresh confirmation', async () => {
  const s = screen();
  const page = await s.start();
  page.go('edit');
  page.update({ notes: 'my draft' });
  const remove = s.api.deleteTrackedCelebration;
  s.api.deleteTrackedCelebration = async (...args) => {
    s.calls.push(args);
    s.change(plan({ readiness_version: 4, guest_count: 22, notes: 'from tablet' }));
    throw { response: { status: 409, data: { code: 'readiness_version_changed' } } };
  };
  const old = s.render();
  await old.remove();
  const conflict = s.render();
  assert.equal(conflict.page, 'conflict');
  assert.equal(conflict.plan.notes, 'from tablet');
  assert.equal(conflict.draft.notes, 'my draft');
  assert.equal(conflict.draft.guest_count, '22');
  assert.equal(conflict.removed, false);
  s.api.deleteTrackedCelebration = remove;
  await old.remove();
  assert.deepEqual(s.calls, [[7, 3, 4]]);
  conflict.go('edit');
  await s.render().remove();
  assert.equal(s.render().removed, true);
  assert.deepEqual(s.calls[1], [7, 4, 4]);
});

test('a missing delete route is distinct from an unavailable saved plan, without destructive fallback', async () => {
  for (const gone of [false, true]) {
    const s = screen();
    const page = await s.start();
    page.go('edit');
    page.update({ notes: 'draft' });
    s.api.deleteTrackedCelebration = async (...args) => {
      s.calls.push(args);
      if (gone)
        s.api.fetchTrackedCelebrationDetail = async () => {
          throw { response: { status: 404 } };
        };
      throw { response: { status: 404 } };
    };
    await s.render().remove();
    assert.equal(s.render().unavailable, gone);
    assert.equal(s.render().draft.notes, 'draft');
    assert.equal(s.render().removed, false);
    assert.deepEqual(s.calls, [[7, 3, 4]]);
  }
});

test('duplicate Save taps and an uncertain custom or ritual create reconcile to an explicit choice', async () => {
  for (const ritual of [false, true]) {
    const s = screen(ritual ? { ritualId: 6 } : { custom: true });
    const initial = await s.start();
    initial.preview.setName('House');
    initial.preview.setDate('2026-12-24');
    initial.preview.setLead('excluded');
    const saved = plan({
      festival: null,
      life_ritual: ritual ? 6 : null,
      custom_title: 'House',
      target_date_ad: '2026-12-24',
    });
    s.api.createTrackedCelebration = async (body) => {
      s.calls.push(body);
      s.list = [saved];
      throw Error();
    };
    const current = s.render();
    await Promise.all([current.preview.save(), current.preview.save()]);
    assert.equal(s.calls.length, 1);
    assert.equal(s.render().creationUnknown, true);
    assert.equal(s.render().preview.iso, saved.target_date_ad);
    assert.equal(s.render().preview.lead, 'excluded');
    assert.equal(s.render().duplicates[0].id, saved.id);
    await s.render().preview.save();
    assert.equal(s.calls.length, 1);
    s.render().open(saved.id);
    assert.deepEqual(s.navigate, [['CelebrationPlanner', { trackedId: saved.id }]]);
    s.api.createTrackedCelebration = async (body) => {
      s.calls.push(body);
      return { ...saved, id: 8 };
    };
    s.api.fetchTrackedCelebrationDetail = async () => ({ ...saved, id: 8 });
    await s.render().createSeparate();
    assert.equal(s.calls.length, 2);
    assert.equal(s.render().plan.id, 8);
  }
});

test('uncertain creation with a failed refresh keeps draft and requires explicit retry even if no match appears', async () => {
  for (const params of [{ festivalId: 9 }, { custom: true }]) {
    const s = screen(params);
    const m = await s.start();
    m.preview.setName('House');
    m.preview.setDate('2026-11-08');
    const save = s.api.createTrackedCelebration;
    s.api.createTrackedCelebration = async (body) => {
      s.calls.push(body);
      s.list = null;
      throw Error();
    };
    await s.render().preview.save();
    assert.equal(s.render().stale, true);
    s.list = [];
    s.api.createTrackedCelebration = save;
    await s.render().refresh();
    assert.deepEqual(s.render().duplicates, []);
    await s.render().preview.save();
    assert.equal(s.calls.length, 1);
    await s.render().createSeparate();
    assert.equal(s.calls.length, 2);
  }
});
