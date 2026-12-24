const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, imports = {}, globals = {}) {
  const source = readFileSync(path.join(__dirname, '../src', file + (file.startsWith('screens/') || file.endsWith('/MonthGrid') ? '.tsx' : '.ts')), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  const resolve = name => {
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  };
  new Function('exports', 'require', ...Object.keys(globals), outputText)(
    exports, resolve, ...Object.values(globals),
  );
  return exports;
}

const utils = load('utils/bsCalendar');
const { calendar, CalendarError, getBsMonthGrid, calendarSelection, getKathmanduTodayIso } = utils;
const planner = load('utils/plannerUtils', { './bsCalendar': utils });
const dates = load('utils/dateUtils', { './bsCalendar': utils });
const day = 86400000;
const start = Date.UTC(2018, 3, 14);
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const label = (year, month, date) => [year, month, date].map(n => String(n).padStart(2, '0')).join('-');

// Frozen r1 (d43cd0f), two digits per month. Future rows test compatibility only.
const oldLengths = [
  '313132313131302930293030', // 2075
  '313231323130303029293030', // 2076
  '313231323130303029302931', // 2077
  '313131323131302930293030', // 2078
  '313132313131302930293030', // 2079
  '313231323130303029293030', // 2080
  '313132323130303029303030', // 2081
  '303231323130303029303030', // 2082
  '313132313131302930293030', // 2083
  '313132313130303029303030', // 2084
  '313231323031303029303030', // 2085
  '303231323130303029303030', // 2086
  '313132313131303029303030', // 2087
  '303132323031303029303030', // 2088
  '303231323130303029303030', // 2089
  '303231323130303029303030', // 2090
].flatMap(row => row.match(/../g).map(Number));

// Independent facts from annual Nepal Gazette holiday notices, BS 2075–83.
// Each digit is the first Saturday in its BS month. Only one length in 29..32
// can bridge adjacent Saturdays. The qualified Chaitra endpoint is pinned below.
const saturdays = [
  '152526317542', '747474275431', '636363164317', '415252643175',
  '374741532764', '262626427653', '151515316532', '637374165327', '526263754216',
].join('');
const expected = oldLengths.map((old, i) => {
  if (i >= 108) return old;
  if (i === 107) return 30;
  return [29, 30, 31, 32].find(n => (n + Number(saturdays[i + 1]) - Number(saturdays[i])) % 7 === 0);
});

function enumerate(lengths) {
  return lengths.flatMap((n, i) =>
    Array.from({ length: n }, (_, d) => label(2075 + Math.floor(i / 12), i % 12 + 1, d + 1)));
}
const previous = enumerate(oldLengths);
const revised = enumerate(expected);

test('both directions match every consecutive day, month, leap day and year boundary', () => {
  assert.equal(calendar.revision, 'bs-2075-2090-r2');
  assert.equal(calendar.firstAd, '2018-04-14');
  assert.equal(calendar.lastAd, '2034-04-13');
  assert.equal(revised.length, 5844);
  const seen = new Set();
  const leaps = [];
  revised.forEach((bs, i) => {
    const ad = iso(start + i * day);
    const b = calendar.adToBs(ad);
    const a = calendar.bsToAd(...bs.split('-').map(Number));
    assert.equal(b.iso, bs, ad);
    assert.equal(a.iso, ad, bs);
    assert.equal(calendar.adToBs(a.iso).iso, bs);
    assert.equal(calendar.bsToAd(b.year, b.month, b.day).iso, ad);
    assert.equal(a.weekday, (i + 6) % 7);
    assert.equal(calendar.weekday(ad), a.weekday);
    seen.add(b.iso);
    if (ad.endsWith('02-29')) leaps.push(ad);
  });
  assert.equal(seen.size, 5844);
  assert.deepEqual(leaps, ['2020-02-29', '2024-02-29', '2028-02-29', '2032-02-29']);
  [10, 9, 10, 10, 10, 9, 10, 10, 10].forEach((poush, i) => {
    assert.equal(calendar.bsToAd(2075 + i, 9, poush).iso, (2018 + i) + '-12-25');
  });
});

test('exact twelve deltas, annual conservation, seven direct starts and retired/added labels', () => {
  const changes = [];
  for (let y = 2075; y <= 2090; y++) {
    let delta = 0;
    for (let m = 1; m <= 12; m++) {
      const i = (y - 2075) * 12 + m - 1;
      const n = calendar.monthLength(y, m);
      assert.equal(n, expected[i]);
      if (oldLengths[i] !== n) changes.push([y, m, oldLengths[i], n]);
      delta += n - oldLengths[i];
    }
    assert.equal(delta, 0);
  }
  assert.deepEqual(changes, [
    [2081,2,31,32], [2081,3,32,31], [2081,11,30,29], [2081,12,30,31],
    [2082,1,30,31], [2082,2,32,31], [2082,3,31,32], [2082,4,32,31],
    [2082,6,30,31], [2082,8,30,29], [2082,9,29,30], [2082,10,30,29],
  ]);
  for (const [y, m, ad] of [
    [2081,3,'2024-06-15'], [2081,12,'2025-03-14'], [2082,2,'2025-05-15'],
    [2082,4,'2025-07-17'], [2082,7,'2025-10-18'], [2082,8,'2025-11-17'], [2082,10,'2026-01-15'],
  ]) {
    assert.equal(calendar.bsToAd(y, m, 1).iso, ad);
    assert.equal(calendar.provenance(ad).directSource, 'RBB');
  }
  const old = new Set(previous);
  const current = new Set(revised);
  const retired = previous.filter(s => !current.has(s));
  assert.deepEqual(retired, ['2081-03-32','2081-11-30','2082-02-32','2082-04-32','2082-08-30','2082-10-30']);
  for (const bs of retired) {
    assert.throws(() => calendar.bsToAd(...bs.split('-').map(Number)), { issue: 'invalidDate' });
  }
  assert.deepEqual(revised.filter(s => !old.has(s)),
    ['2081-02-32','2081-12-31','2082-01-31','2082-03-32','2082-06-31','2082-09-30']);
});

test('exact 217 changed mappings in six intervals including boundaries and unchanged neighbours', () => {
  const changed = new Set();
  previous.forEach((bs, i) => {
    const ad = iso(start + i * day);
    if (calendar.adToBs(ad).iso !== bs) changed.add(ad);
  });
  const intervals = new Set();
  for (const [first, last] of [
    ['2024-06-14','2024-07-15'], ['2025-03-14','2025-04-13'], ['2025-05-14','2025-06-14'],
    ['2025-07-16','2025-08-16'], ['2025-10-17','2025-12-15'], ['2026-01-14','2026-02-12'],
  ]) {
    assert.ok(changed.has(first) && changed.has(last));
    assert.ok(!changed.has(iso(Date.parse(first) - day)) && !changed.has(iso(Date.parse(last) + day)));
    for (let t = Date.parse(first); t <= Date.parse(last); t += day) intervals.add(iso(t));
  }
  assert.equal(changed.size, 217);
  assert.deepEqual(changed, intervals);
});

test('192 Sunday-first grids, exact adjacent dates, Saturday placement and inert range edges', () => {
  let offset = 0;
  let blanks = 0;
  const counts = { 5: 0, 6: 0 };
  expected.forEach((length, i) => {
    const y = 2075 + Math.floor(i / 12);
    const m = i % 12 + 1;
    const weekday = new Date(start + offset * day).getUTCDay();
    const grid = getBsMonthGrid(y, m, iso(start + offset * day));
    const rows = Math.ceil((length + weekday) / 7);
    assert.equal(grid.cells.length, rows * 7);
    counts[rows]++;
    if (y === 2082 && m === 7) assert.equal(rows, 6);
    grid.cells.forEach((cell, j) => {
      const k = offset - weekday + j;
      if (!revised[k]) {
        blanks++;
        return assert.equal(cell, null);
      }
      assert.equal(cell.adDate, iso(start + k * day));
      assert.equal(label(cell.bsYear, cell.bsMonth, cell.bsDay), revised[k]);
      assert.equal(cell.isCurrentMonth, k >= offset && k < offset + length);
      assert.equal(cell.weekday, j % 7);
      assert.equal(cell.isSaturday, j % 7 === 6);
      assert.equal(cell.isToday, k === offset);
    });
    assert.equal(grid.firstAdIso, grid.cells.find(Boolean).adDate);
    assert.equal(grid.lastAdIso, grid.cells.filter(Boolean).at(-1).adDate);
    offset += length;
  });
  assert.equal(blanks, 8);
  assert.deepEqual(counts, { 5: 152, 6: 40 });
  assert.equal(calendar.moveMonth(2075, 1, -1), null);
  assert.equal(calendar.moveMonth(2090, 12, 1), null);
  assert.deepEqual(calendar.moveMonth(2081, 12, 1), { year: 2082, month: 1 });
  assert.deepEqual(calendar.moveMonth(2082, 1, -1), { year: 2081, month: 12 });
});

test('replay 45 legacy probes, reject malformed or unsupported dates with typed errors', () => {
  const ad = ['2026-02-29','2026-02-30','2026-13-01','2026-00-10','2026-2-3','2024-02-29',
    '2026-02-00','2026-02-','2026-1.5-03','2026-02-03T00:00:00Z',' 2026-01-01 ','2026-1e1-01',
    '2026--03','03/02/2026','-2026-01-01','2018-04-13','2034-04-14','',null,undefined,
    new Date(NaN),NaN,Infinity];
  const bs = [[2074,12,30],[2091,1,1],[2083.5,1,1],
    ...[-1,0,13,1.5,NaN,Infinity,null,undefined,''].map(m => [2083,m,1]),
    ...[-1,0,32,1.5,NaN,Infinity,null,undefined,'','2'].map(d => [2083,1,d])];
  assert.equal(ad.length + bs.length, 45);
  for (const value of [...ad, '2026-01-01\n','x2026-02-28','0000-01-01','1900-02-29',
    '2025-11-17T01:00:00+05:45',[],{},-1,2.5]) {
    if (value === '2024-02-29') assert.equal(utils.adToBs(value).iso, '2080-11-17');
    else assert.throws(() => utils.adToBs(value), CalendarError);
  }
  for (const args of [...bs, [], [2082], [2082,3], [NaN,1,1], [Infinity,1,1], ['2082',1,1]]) {
    assert.throws(() => calendar.bsToAd(...args), CalendarError);
  }
  assert.equal(utils.isCivilDate('2000-02-29'), true);
  assert.equal(utils.isCivilDate('1900-02-29'), false);
  assert.throws(() => calendar.adToBs(new Date(0)), { issue: 'format' });
  assert.throws(() => getKathmanduTodayIso(Infinity), { issue: 'invalidClock' });
  assert.throws(() => calendarSelection('bad', null), CalendarError);
  assert.throws(() => getBsMonthGrid(2082, 7, '2025-10-32'), CalendarError);
  assert.throws(() => getBsMonthGrid(2091, 1), { issue: 'unsupported' });
  assert.throws(() => calendar.moveMonth(2082, 1, 2), { issue: 'invalidDate' });
  assert.equal(utils.adToBs(new Date('2025-10-17T18:15Z')).iso, '2082-07-01');
});

test('bounded, qualified, provisional and unsupported conversions stay distinct', () => {
  assert.deepEqual(calendar.provenance('2025-11-18'), { confidence: 'bounded' });
  assert.equal(calendar.provenance('2027-04-13').confidence, 'qualified');
  assert.equal(calendar.provenance('2027-04-14').confidence, 'provisional');
  assert.equal(calendar.provenance('2034-04-13').confidence, 'provisional');
  for (const [outside, boundary] of [['2018-04-13',calendar.firstAd], ['2034-04-14',calendar.lastAd]]) {
    assert.throws(() => calendar.parseAD(outside), { issue: 'unsupported' });
    assert.throws(() => calendar.provenance(outside), { issue: 'unsupported' });
    const { bs, ad, todaySupported } = calendarSelection(outside, null);
    assert.equal(todaySupported, false);
    assert.equal(ad, boundary);
    assert.ok(!getBsMonthGrid(bs.year, bs.month, outside).cells.some(c => c?.isToday));
  }
});

test('60 Kathmandu rollover scenarios plus 18:14:59 UTC across device timezone changes', () => {
  const original = process.env.TZ;
  const oracle = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kathmandu', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  try {
    for (const tz of ['Asia/Kathmandu','UTC','America/Los_Angeles','Pacific/Kiritimati']) {
      process.env.TZ = tz;
      for (const date of ['2026-12-22','2026-12-31','2026-04-13','2024-02-28','2025-07-16']) {
        const midnight = Date.parse(date + 'T18:15:00Z');
        for (const delta of [-1000,-1,0,1]) {
          const time = midnight + delta;
          const today = getKathmanduTodayIso(time);
          assert.equal(today, oracle.format(time));
          assert.equal(utils.millisecondsToKathmanduMidnight(time), delta < 0 ? -delta : day - delta);
          const { bs } = calendarSelection(today, null);
          const cells = getBsMonthGrid(bs.year, bs.month, today).cells;
          assert.deepEqual(cells.filter(c => c?.isToday).map(c => c.adDate), [today]);
          assert.equal(planner.computeDaysRemainingFromIso(date, today), delta < 0 ? 0 : -1);
        }
      }
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('one offline clock for two subscribers, delayed timers, background, jumps and cleanup', t => {
  let now = Date.parse('2026-04-13T18:14:59Z');
  t.mock.method(Date, 'now', () => now);
  let timer;
  let listener;
  const app = {
    currentState: 'active',
    addEventListener(name, callback) {
      assert.equal(name, 'change');
      assert.equal(listener, undefined);
      listener = callback;
      return { remove() { listener = undefined; } };
    },
  };
  const transition = state => { app.currentState = state; listener(state); };
  const react = {
    useSyncExternalStore(subscribe, read) {
      const view = { today: read() };
      view.unmount = subscribe(() => { view.today = read(); });
      return view;
    },
  };
  const { useKathmanduToday } = load('hooks/useKathmanduToday', {
    react, 'react-native': { AppState: app }, '../utils/bsCalendar': utils,
  }, {
    setTimeout(fn, delay) {
      assert.equal(timer, undefined);
      timer = { fn, delay };
      return timer;
    },
    clearTimeout(id) { if (id === timer) timer = undefined; },
  });
  const a = useKathmanduToday();
  const b = useKathmanduToday();
  const selected = a.today;
  assert.equal(timer.delay, 1000);
  assert.equal(planner.getDefaultFutureIsoDate(1), '2026-04-14');
  now += 1000;
  timer.fn();
  assert.equal(a.today, '2026-04-14');
  assert.equal(b.today, a.today);
  assert.equal(calendarSelection(a.today, null).bs.iso, '2083-01-01');
  assert.equal(calendarSelection(a.today, selected).ad, '2026-04-13');
  now += day + 4000;
  timer.fn();
  assert.equal(b.today, '2026-04-15');
  assert.equal(timer.delay, day - 4000);
  transition('background');
  assert.equal(timer, undefined);
  now += 4 * day;
  transition('active');
  assert.equal(a.today, '2026-04-19');
  a.unmount();
  transition('inactive');
  now -= 5 * day;
  transition('active');
  assert.equal(b.today, '2026-04-14');
  assert.equal(a.today, '2026-04-19');
  b.unmount();
  assert.equal(timer, undefined);
  assert.equal(listener, undefined);
});

test('persisted AD, event identity, timestamps and opaque historical labels survive derived calculations', () => {
  const record = Object.freeze({
    id: 17, target_date_ad: '2024-07-15', target_date_bs: '2081-03-32',
    created_at: '2024-06-14T20:30:12Z', preferred_date: '2025-10-17',
  });
  const event = Object.freeze({
    id: 7, date_start: '2025-10-17', date_end: '2025-10-20', days_until: 30,
  });
  const before = JSON.stringify([record, event]);
  assert.equal(calendar.adToBs(record.target_date_ad).iso, '2081-03-31');
  assert.throws(() => calendar.bsToAd(...record.target_date_bs.split('-').map(Number)), CalendarError);
  assert.equal(planner.festivalTarget(record.target_date_ad, event.date_start), '2024-07-15');
  assert.equal(planner.festivalTarget('2026-02-30', event.date_start), null);
  assert.equal(planner.festivalTarget(undefined, '2025-10-17 – 2025-10-20'), '2025-10-17');
  for (const display of ['2026-02-30','2025-10-17T00:00Z','2025-10-20 – 2025-10-17',{},null]) {
    assert.equal(planner.festivalTarget(undefined, display), null);
  }
  assert.equal(dates.festivalDaysUntil(event, '2025-10-16'), 1);
  assert.equal(dates.festivalDaysUntil(event, '2025-10-20'), 0);
  assert.ok(dates.festivalDaysUntil(event, '2025-10-21') < 0);
  assert.equal(dates.festivalDaysUntil({ ...event, date_start: 'bad' }, '2025-10-20'), 30);
  assert.equal(dates.getDayFromIsoDate('2026-02-30'), null);
  assert.equal(planner.computeDaysRemainingFromIso('2026-02-29'), null);
  assert.equal(JSON.stringify([record, event]), before);
});

// Exercise the actual screen's memo keys and selection handlers without a device,
// network or a second React renderer. Effects are tested separately above.
test('CalendarScreen refreshes cached grid and keeps explicit selections across BS New Year', () => {
  let today = '2026-04-12';
  let index;
  const slots = [];
  const react = {
    memo: component => component,
    createElement: (type, props, ...children) => ({ type, ...props, children }),
    useState(value) {
      const i = index++;
      if (!(i in slots)) slots[i] = value;
      return [slots[i], next => { slots[i] = next; }];
    },
    useMemo(get, deps) {
      const i = index++;
      if (!slots[i] || deps.some((v, j) => v !== slots[i].deps[j])) slots[i] = { deps, value: get() };
      return slots[i].value;
    },
    useCallback: fn => fn,
    useEffect() {},
    useRef(current) {
      const i = index++;
      return slots[i] ??= { current };
    },
  };
  const controls = { Action: 'Action', Flower: 'Flower', useInk: () => ({}) };
  const native = { StyleSheet: { create: s => s }, useWindowDimensions: () => ({ width: 402, fontScale: 1 }) };
  const modules = {
    react: { default: react, ...react },
    'react-native': native,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0 }) },
    '../utils/bsCalendar': utils,
    '../utils/calendarRange': load('utils/calendarRange', { './bsCalendar': utils }),
    '../hooks/useKathmanduToday': { useKathmanduToday: () => today },
    '../hooks/useFestivalRange': { useFestivalRange: () => ({ byDate: new Map(), festivals: [], status: 'ready' }) },
    '../context/LanguageContext': { useLanguage: () => ({ t: load('i18n/en').en, language: 'en' }) },
    '../components/calendar/CalendarToolbar': { CalendarToolbar: 'Toolbar' },
    '../components/calendar/Controls': controls,
    '../components/calendar/Agenda': { Agenda: 'Agenda' },
    '../components/calendar/Festivals': {},
    '../components/calendar/format': load('components/calendar/format', { '../../utils/bsCalendar': utils }),
    '../components/calendar/MonthGrid': load('components/calendar/MonthGrid', {
      react: { default: react, ...react }, 'react-native': native, '../../utils/bsCalendar': utils,
      '../ui/AppIcon': {}, './Controls': controls,
    }),
  };
  const screen = load('screens/CalendarScreen', modules).default;
  let toolbar;
  function render(selected) {
    index = 0;
    const cells = [];
    function visit(element) {
      if (Array.isArray(element)) return element.forEach(visit);
      if (!element || typeof element !== 'object') return;
      if (element.type === 'Toolbar') toolbar = element;
      if (typeof element.type === 'function') return visit(element.type(element));
      if (element.testID?.startsWith('day-')) {
        const adDate = element.testID.slice(4);
        cells.push({ adDate, bsYear: calendar.adToBs(adDate).year, isSelected: element.selected,
          isToday: element.accessibilityLabel.startsWith('Today, '), onPressDay: element.onPress });
      }
      visit(element.children);
    }
    visit(screen());
    assert.deepEqual(cells.filter(c => c.isToday).map(c => c.adDate), [today]);
    assert.deepEqual(cells.filter(c => c.isSelected).map(c => c.adDate), [selected]);
    return cells.find(c => c.isSelected);
  }
  render(today);
  today = '2026-04-13';
  render(today).onPressDay(today);
  today = '2026-04-14';
  assert.equal(render('2026-04-13').bsYear, 2082);
  slots.length = 0;
  today = '2026-04-13';
  render(today);
  today = '2026-04-14';
  assert.equal(render(today).bsYear, 2083);
  toolbar.changeView(true);
  renderAgenda();
  function renderAgenda() {
    index = 0;
    const body = screen().children[1];
    const section = body.children.find(child => child?.children?.some(e => e?.type === 'Agenda'));
    const agenda = section.children.find(child => child?.type === 'Agenda');
    assert.equal(agenda.selected, today);
    const offsets = [];
    body.ref.current = { scrollTo: ({ y }) => offsets.push(y) };
    agenda.position(agenda.request, 205);
    agenda.position(agenda.request, 400);
    assert.deepEqual(offsets, [205], 'position only once for this intent');
    agenda.setOnly(true);
    index = 0;
    const updated = screen().children[1];
    const next = updated.children.flatMap(c => c?.children ?? []).find(c => c?.type === 'Agenda');
    updated.onScrollBeginDrag();
    next.position(next.request, 510);
    assert.deepEqual(offsets, [205], 'a drag cancels a pending position');
    next.select('2026-04-15');
  }
  toolbar.changeView(false);
  render('2026-04-15');
  toolbar.today();
  render(today);
});

test('EN/NE cached seller alerts stop counting at the start without declaring a span ended', () => {
  const event = { date_start: '2025-10-17', date_end: '2025-10-20', days_until: 0 };
  const alert = Object.freeze({ date_start: event.date_start, days_until: 0 });
  const midnight = Date.parse('2025-10-17T18:15:00Z');
  const after = getKathmanduTodayIso(midnight);
  assert.equal(dates.festivalDaysUntil(event, after), 0);
  for (const [lang, now, future] of [['en', 'Today', 'In 2 days'], ['ne', 'आज', '२ दिनमा']]) {
    const labels = load('i18n/' + lang)[lang].ai;
    const badge = today => dates.sellerStartLabel(alert.date_start, today, labels, lang);
    assert.equal(badge('2025-10-15'), future);
    assert.equal(badge(getKathmanduTodayIso(midnight - 1)), now);
    assert.equal(badge(after), null);
    assert.equal(dates.sellerStartLabel('2025-02-29', after, labels, lang), null);
  }
});

test('offline Home skips an expired duplicate hero and preserves unfiltered candidates', () => {
  const a = Object.freeze({ id: 1, date_start: '2025-10-17', date_end: null, days_until: 0 });
  const b = Object.freeze({ id: 2, date_start: '2025-10-18', date_end: null, days_until: 1 });
  const candidates = [a, a, b];
  const midnight = Date.parse('2025-10-17T18:15:00Z');
  const before = dates.homeFestivalView([a, b], candidates, getKathmanduTodayIso(midnight - 1));
  assert.equal(before.hero, a);
  const today = getKathmanduTodayIso(midnight);
  const after = dates.homeFestivalView([a, b], candidates, today);
  assert.equal(after.hero, b);
  assert.deepEqual(after.rows.map(event => [event.id, event.days_until]), [[2, 0]]);
  const filtered = dates.homeFestivalView([a], candidates, today);
  assert.equal(filtered.hero, b);
  assert.deepEqual(filtered.rows, []);
  assert.equal(dates.homeFestivalView([a], [a], today).hero, undefined);
  assert.equal(b.days_until, 1);
});
