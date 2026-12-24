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
  new Function('exports', 'require', outputText)(exports, name => {
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  });
  return exports;
}

const bs = load('utils/bsCalendar');
const range = load('utils/calendarRange', { './bsCalendar': bs });
const { calendar, getBsMonthGrid } = bs;
const { indexFestivals, agendaCells, selectMonth, upcomingFestivals } = range;
const today = '2026-12-23';
const grid = getBsMonthGrid(2083, 9, today);
const { firstAdIso: from, lastAdIso: through } = grid;
const ids = rows => rows.map(row => row.id);

function entry(id, start = '2026-12-24', end = null, tradition = 'kirat') {
  const a = calendar.adToBs(start);
  const b = end && calendar.adToBs(end);
  return {
    id, slug: 'fixture-' + id, tradition, tradition_label_en: 'Label', tradition_label_ne: 'परम्परा',
    name_en: 'One & Two', name_ne: 'एक र दुई', date_start: start, date_end: end,
    bs_year: a.year, bs_month: a.month, bs_day: a.day, days_until: bs.daysUntil(start, today),
    bs_end_year: b && b.year, bs_end_month: b && b.month, bs_end_day: b && b.day,
  };
}

function service(get) {
  return load('services/calendarService', {
    './apiClient': { get },
    '../utils/calendarRange': range,
    '../constants/config': { API_ENDPOINTS: {
      FESTIVALS_CALENDAR: '/api/festivals/calendar/', festivalDetail: slug => '/api/festivals/' + slug + '/',
    } },
  });
}

test('all 192 clipped windows send one range read, with eligible dates and matching Agenda', async () => {
  const calls = [];
  const api = service(async (url, options) => {
    calls.push({ url, ...options });
    return { data: [] };
  });
  const signal = new AbortController().signal;
  for (let i = 0; i < 192; i++) {
    const year = 2075 + Math.floor(i / 12);
    const month = 1 + i % 12;
    const monthGrid = getBsMonthGrid(year, month, today);
    const cells = monthGrid.cells.filter(Boolean);
    const filter = i % 2 ? 'kirat' : 'all';
    const result = await api.readFestivalRange(monthGrid.firstAdIso, monthGrid.lastAdIso, filter, signal);
    const params = { from: cells[0].adDate, through: cells.at(-1).adDate };
    if (filter !== 'all') params.tradition = filter;
    assert.deepEqual(calls[i], { url: '/api/festivals/calendar/range/', params, signal });
    assert.deepEqual(agendaCells(monthGrid, result.byDate, false), cells.filter(c => c.isCurrentMonth));
    assert.deepEqual(agendaCells(monthGrid, result.byDate, true), []);
    assert.equal(result.festivals.length, 0);
    const selected = selectMonth(calendar.adToBs('2025-07-16'), { year, month });
    assert.equal(selected, cells.filter(c => c.isCurrentMonth).at(-1).adDate);
  }
  assert.equal(calls.length, 192);
  assert.equal(calls[0].params.from, '2018-04-14');
  assert.equal(calls.at(-1).params.through, '2034-04-13');
});

test('overlap, adjacent cells, combined titles, duplicates and sorted independent IDs survive mode switches', () => {
  const ongoing = entry(8, '2026-11-30', '2027-01-02');
  assert.ok(ongoing.days_until < 0);
  const rows = [entry(3, '2026-12-24', null, 'prakriti'), entry(2), entry(2), ongoing,
    entry(10, through, '2027-02-01'), entry(7, '2026-11-03', from)];
  const { festivals, byDate } = indexFestivals(rows, from, through, 'all');
  assert.deepEqual(ids(festivals), [7, 8, 2, 3, 10]);
  assert.deepEqual(ids(byDate.get(from)), [7, 8]);
  assert.deepEqual(ids(byDate.get('2026-12-24')), [8, 2, 3]);
  assert.deepEqual(ids(byDate.get('2026-12-25')), [8]);
  assert.deepEqual(ids(byDate.get('2027-01-02')), [8]);
  assert.equal(byDate.has('2027-01-03'), false);
  assert.deepEqual(ids(byDate.get(through)), [10]);
  assert.deepEqual(ids(upcomingFestivals(festivals, today)), [2, 3, 10]);
  assert.deepEqual(ids(upcomingFestivals(festivals, '2026-12-24')), [10]);
  const all = agendaCells(grid, byDate, false);
  assert.equal(all.length, 30);
  assert.deepEqual(agendaCells(grid, byDate, true), all.filter(c => c.adDate <= '2027-01-02'));
  for (const [start, end] of [['2027-04-21', '2027-05-02'], ['2027-04-13', '2027-04-15']]) {
    const span = entry(5, start, end);
    assert.deepEqual(ids(indexFestivals([span], end, end, 'kirat').byDate.get(end)), [5]);
    const adOnly = { ...span, bs_end_year: null, bs_end_month: null, bs_end_day: null };
    assert.deepEqual(ids(indexFestivals([adOnly], end, end, 'kirat').festivals), [5]);
  }
});

test('invalid windows, overflow and corrupt results never become empty or partial success', () => {
  for (const args of [[through, from], ['2026-12-13', '2027-01-24'], ['2026-12-32', through],
    [from, through, 'unknown'], ['2034-04-14', '2034-04-14']]) {
    assert.throws(() => range.checkWindow(args[0], args[1], args[2] ?? 'all'), { status: 'invalid' });
  }
  const rows = Array.from({ length: 257 }, (_, i) => entry(i + 1));
  assert.equal(indexFestivals(rows.slice(0, 256), from, through, 'all').festivals.length, 256);
  assert.throws(() => indexFestivals(rows, from, through, 'all'), { status: 'overflow' });
  const corruptions = [
    { id: 0 }, { name_ne: '' }, { slug: '../tracked' }, { bs_day: 10 }, { bs_month: 13 },
    { bs_end_day: 1 }, { date_end: '2026-12-23' }, { date_end: '2027-02-30' },
    { tradition: 'unknown' }, { tradition: 'bon' }, { date_end: through, bs_end_year: 2083 },
  ];
  for (const rows of [null, {}, { results: [] }, [entry(1), null], [entry(1), entry(1, today)],
    [entry(1), entry(2, '2026-12-12')], ...corruptions.map(change => [entry(1), { ...entry(2), ...change }])]) {
    assert.throws(() => indexFestivals(rows, from, through, 'kirat'), { status: 'integrity' });
  }
});

test('range failures distinguish HTTP codes, named data failures and unavailable transport', () => {
  const { failureStatus } = service();
  for (const [status, code, expected] of [
    [400, 'invalid_date', 'invalid'], [422, 'result_limit_exceeded', 'overflow'],
    [500, 'calendar_data_unavailable', 'integrity'], [500, undefined, 'unavailable'], [429, undefined, 'unavailable'],
  ]) assert.equal(failureStatus({ response: { status, data: { code } } }), expected);
  assert.equal(failureStatus(new Error('offline')), 'network');
});

// Minimal hooks runner. Transport deliberately ignores cancellation to exercise late promises.
function reader() {
  const requests = [];
  const api = service((url, options) => new Promise((resolve, reject) => {
    requests.push({ url, ...options, respond: data => resolve({ data }), reject });
  }));
  let index;
  const slots = [];
  function useMemo(create, deps) {
    const i = index++;
    if (!slots[i] || deps.some((value, j) => value !== slots[i].deps[j])) {
      slots[i] = { deps, value: create(slots[i]?.value) };
    }
    return slots[i].value;
  }
  const react = {
    useMemo,
    useCallback: (fn, deps) => useMemo(() => fn, deps),
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useEffect(fn, deps) {
      useMemo(cleanup => { cleanup?.(); return fn(); }, deps);
    },
  };
  const imports = { react, '../services/calendarService': api };
  const hooks = load('hooks/useFestivalRange', imports);
  const { useCalendarDetail } = load('hooks/useCalendarDetail', { ...imports, './useFestivalRange': hooks });
  return {
    requests,
    render(...args) { index = 0; return hooks.useFestivalRange(...args); },
    detail(...args) { index = 0; return useCalendarDetail(...args); },
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('late responses, filter, navigation, language and retry are isolated without per-cell reads', async () => {
  const { render, requests } = reader();
  const current = () => render(grid, 'kirat', 'ne');
  assert.equal(render(grid, 'all', 'en').status, 'loading');
  render(getBsMonthGrid(2083, 10, today), 'all', 'en');
  render(grid, 'kirat', 'en');
  current();
  assert.equal(requests.length, 4);
  assert.ok(requests.slice(0, 3).every(r => r.signal.aborted));
  requests[3].respond([entry(1)]);
  await flush();
  assert.deepEqual(ids(current().festivals), [1]);
  requests[0].respond([entry(2)]);
  requests[1].reject(new Error('late'));
  requests[2].respond([]);
  await flush();
  assert.deepEqual(ids(render({ ...grid }, 'kirat', 'ne').festivals), [1]);
  assert.equal(requests.length, 4);
  const next = () => render(grid, 'all', 'ne');
  assert.equal(next().status, 'loading');
  assert.deepEqual(next().festivals, []);
  requests[4].reject(new Error('offline'));
  await flush();
  assert.equal(next().status, 'network');
  next().retry();
  assert.equal(next().status, 'loading');
  requests[5].respond([]);
  await flush();
  assert.equal(next().status, 'ready');
  assert.equal(next().byDate.size, 0);
});

test('read-only detail rejects mismatched occurrences, old selections and late results after collapse', async () => {
  const { detail, requests } = reader();
  const a = entry(1);
  const b = entry(2);
  const response = row => ({ ...row, description_en: '', description_ne: '', significance_en: '', significance_ne: '' });
  detail(undefined, 'en');
  assert.equal(requests.length, 0);
  detail(a, 'en');
  detail(b, 'en');
  assert.equal(requests[1].url, '/api/festivals/fixture-2/');
  requests[1].respond(response(a));
  await flush();
  assert.equal(detail(b, 'en').status, 'error');
  detail(b, 'en').retry();
  detail(b, 'en');
  requests[2].respond(response(b));
  requests[0].respond(response(a));
  await flush();
  assert.equal(detail(b, 'en').detail.id, 2);
  assert.equal(detail(a, 'ne').detail, undefined);
  detail(undefined, 'ne');
  assert.equal(requests[3].signal.aborted, true);
  requests[3].respond(response(a));
  await flush();
  assert.equal(detail(undefined, 'ne').detail, undefined);
});

test('localized spoken dates, counts, cross-year captions and countdowns follow Kathmandu today', () => {
  const { calendarCopy, normalizeSearch } = load('components/calendar/format', { '../../utils/bsCalendar': bs });
  const selected = grid.cells.find(day => day.adDate === '2026-12-24');
  const en = calendarCopy('en', load('i18n/en').en);
  const ne = calendarCopy('ne', load('i18n/ne').ne);
  assert.equal(en.title(grid), 'Poush 2083');
  assert.equal(ne.title(grid), 'पौष २०८३');
  assert.equal(en.span(grid), 'Dec 2026 – Jan 2027');
  assert.equal(ne.span(grid), 'डिसेम्बर 2026 – जनवरी 2027');
  assert.equal(ne.relative(selected.adDate, '2026-12-22'), '२ दिनपछि');
  assert.equal(ne.relative(selected.adDate, selected.adDate), 'आज');
  assert.equal(en.relative(selected.adDate, '2026-12-26'), '2 days ago');
  assert.equal(ne.spoken(selected, 2), 'बिहीबार, ९ पौष २०८३ विक्रम संवत्, 24 डिसेम्बर 2026 इस्वी संवत्, २ चाडपर्व');
  assert.match(en.spoken(selected, 1), /Thursday, 9 Poush 2083 Bikram Sambat, 24 December 2026 Gregorian, 1 festival/);
  assert.ok(!ne.spoken(selected).includes(ne.c.empty));
  assert.ok(ne.spoken(selected, 0).includes(ne.c.empty));
  assert.equal(normalizeSearch('  PoUSH २०८३  '), 'poush 2083');
});

test('Calendar exploration stays in local disclosures without transaction or global navigation paths', () => {
  const { readdirSync } = require('node:fs');
  const root = path.join(__dirname, '../src');
  const files = ['screens/CalendarScreen.tsx', 'services/calendarService.ts', 'hooks/useCalendarDetail.ts',
    'hooks/useFestivalRange.ts', ...readdirSync(path.join(root, 'components/calendar')).map(f => 'components/calendar/' + f)];
  for (const file of files) {
    const source = readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(source, /navigate\(|navigationRef|@react-navigation|ProfileDrawer|ProfileAvatarButton|GlobalSearch|FestivalDetailScreen|CelebrationPlanner|\.post\(|\.put\(|\.patch\(|\.delete\(|\.request\(/, file);
  }
  const story = readFileSync(path.join(root, 'components/calendar/Festivals.tsx'), 'utf8');
  assert.match(story, /expanded=\{active\}/);
  assert.match(story, /key=\{item.id\}/);
  assert.match(story, /useCalendarDetail\(festival,/);
});

test('reserved and numeric slugs cannot issue collection or tracked reads through Calendar detail', async () => {
  const calls = [];
  const api = service(async url => { calls.push(url); });
  const signal = new AbortController().signal;
  for (const slug of ['tracked', 'TRACKED', 'today', 'calendar', 'upcoming', '00042']) {
    const festival = { ...entry(1), slug };
    assert.throws(() => indexFestivals([festival], from, through, 'all'), { status: 'integrity' });
    await assert.rejects(api.readCalendarDetail(festival, signal), { status: 'integrity' });
  }
  assert.deepEqual(calls, []);
});

test('Upcoming excludes selected IDs across spans while retaining other future events in range order', () => {
  const span = entry(20, '2026-12-24', '2026-12-26');
  const sameStart = entry(27, '2026-12-24', null, 'prakriti');
  const later = entry(23, '2026-12-25');
  const past = entry(1, from, today);
  const { festivals, byDate } = indexFestivals([later, sameStart, span, span, past], from, through, 'all');
  assert.deepEqual(ids(upcomingFestivals(festivals, today, byDate.get('2026-12-24'))), [23]);
  assert.deepEqual(ids(upcomingFestivals(festivals, today, byDate.get('2026-12-25'))), [27]);
  assert.deepEqual(ids(upcomingFestivals(festivals, today, byDate.get('2026-12-26'))), [27, 23]);
  assert.deepEqual(ids(upcomingFestivals(festivals, today, byDate.get(from))), [20, 27, 23]);
  assert.deepEqual(ids(upcomingFestivals(festivals, '2026-12-25', [])), []);
  const kirat = indexFestivals([later, span], from, through, 'kirat');
  assert.deepEqual(ids(upcomingFestivals(kirat.festivals, today, kirat.byDate.get('2026-12-24'))), [23]);
  assert.deepEqual(ids(upcomingFestivals(kirat.festivals, today, kirat.byDate.get('2026-12-25'))), []);
});

test('English and Nepali show relative dates only within two weeks of Kathmandu today', () => {
  const { calendarCopy } = load('components/calendar/format', { '../../utils/bsCalendar': bs });
  const en = calendarCopy('en', load('i18n/en').en);
  const ne = calendarCopy('ne', load('i18n/ne').ne);
  for (const [date, english, nepali] of [
    ['2018-04-14', null, null], ['2026-12-08', null, null],
    ['2026-12-09', '14 days ago', '१४ दिनअघि'], ['2026-12-22', 'Yesterday', 'हिजो'],
    [today, 'Today', 'आज'], ['2026-12-24', 'Tomorrow', 'भोलि'],
    ['2027-01-06', 'In 14 days', '१४ दिनपछि'], ['2027-01-07', null, null], ['2034-04-13', null, null],
  ]) {
    assert.equal(en.relative(date, today), english);
    assert.equal(ne.relative(date, today), nepali);
  }
});
