export const MIN_BS_YEAR = 2075;
export const MAX_BS_YEAR = 2090;

// See CB-CAL-002 for evidence, legacy deltas and the annual review procedure.
export const CALENDAR_REVISION = 'bs-2075-2090-r2';
export const ANCHOR_AD = '2018-04-14';
export const BS_MONTH_DAYS: Readonly<Record<number, readonly number[]>> = {
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2090: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
};

for (const row of Object.values(BS_MONTH_DAYS)) Object.freeze(row);
Object.freeze(BS_MONTH_DAYS);

export const BS_MONTH_NAMES_EN = [
  'Baisakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

export const BS_MONTH_NAMES_NE = [
  'बैशाख',
  'जेठ',
  'असार',
  'साउन',
  'भदौ',
  'असोज',
  'कार्तिक',
  'मंसिर',
  'पौष',
  'माघ',
  'फागुन',
  'चैत',
] as const;

export const AD_MONTH_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const WEEKDAYS_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAYS_SHORT_NE = ['आइत', 'सोम', 'मंगल', 'बुध', 'बिहि', 'शुक्र', 'शनि'] as const;

export const WEEKDAYS_FULL_EN = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const WEEKDAYS_FULL_NE = [
  'आइतबार',
  'सोमबार',
  'मंगलबार',
  'बुधबार',
  'बिहीबार',
  'शुक्रबार',
  'शनिबार',
] as const;

const NEPALI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'] as const;
const MS_PER_DAY = 86_400_000;
const KATHMANDU_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;
const ANCHOR_AD_UTC_MS = Date.parse(ANCHOR_AD + 'T00:00:00Z');

// Precomputed cumulative offsets (offset-table architecture inspired by nepali-date-converter)
interface YearOffsetEntry {
  year: number;
  startOffset: number;
  totalDays: number;
  cumulativeMonthOffsets: readonly number[]; // length 12: cumulative days before month mIdx
}

const BS_YEAR_ENTRIES: YearOffsetEntry[] = [];
const BS_YEAR_OFFSET_MAP = new Map<number, YearOffsetEntry>();

let runningOffset = 0;
for (let y = MIN_BS_YEAR; y <= MAX_BS_YEAR; y += 1) {
  const months = BS_MONTH_DAYS[y];
  const cumMonths: number[] = [];
  let inYear = 0;
  for (let m = 0; m < 12; m += 1) {
    cumMonths.push(inYear);
    inYear += months[m];
  }
  const entry: YearOffsetEntry = {
    year: y,
    startOffset: runningOffset,
    totalDays: inYear,
    cumulativeMonthOffsets: cumMonths,
  };
  BS_YEAR_ENTRIES.push(entry);
  BS_YEAR_OFFSET_MAP.set(y, entry);
  runningOffset += inYear;
}
const TOTAL_SUPPORTED_DAYS = runningOffset;

export interface AdDateInfo {
  year: number;
  month: number;
  day: number;
  iso: string;
  weekday: number;
}

export interface BsDateInfo {
  year: number;
  month: number;
  day: number;
  iso: string;
  weekday: number;
}

export interface BsGridCell {
  bsYear: number;
  bsMonth: number;
  bsDay: number;
  adDate: string;
  adYear: number;
  adMonth: number;
  adDay: number;
  adMonthShort: string;
  weekday: number;
  isCurrentMonth: boolean;
  isSaturday: boolean;
  isToday: boolean;
}

export interface CalendarMonth {
  year: number;
  month: number;
}

export type SpanningAdMonth = CalendarMonth;

export interface BsMonthGridResult {
  bsYear: number;
  bsMonth: number;
  daysInMonth: number;
  cells: (BsGridCell | null)[];
  spanningAdMonths: CalendarMonth[];
  spanningAdTitle: string;
  firstAdIso: string;
  lastAdIso: string;
}

export type BsMonthGrid = BsMonthGridResult;

export type DateIssue = 'format' | 'invalidDate' | 'unsupported' | 'invalidClock';

export class CalendarError extends RangeError {
  constructor(readonly issue: DateIssue) {
    super(issue);
    this.name = 'CalendarError';
  }
}

export type Confidence = 'bounded' | 'qualified' | 'provisional';

export interface CalendarAdapter {
  readonly revision: string;
  readonly firstAd: string;
  readonly lastAd: string;
  readonly minYear: number;
  readonly maxYear: number;
  parseAD(input: unknown): number;
  validateBS(year: number, month: number, day: number): void;
  monthLength(year: number, month: number): number;
  bsToAd(year: number, month: number, day: number): AdDateInfo;
  adToBs(iso: string): BsDateInfo;
  weekday(iso: string): number;
  moveMonth(year: number, month: number, step: -1 | 1): CalendarMonth | null;
  provenance(iso: string): { confidence: Confidence; directSource?: string };
}

export function toNepaliDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => NEPALI_DIGITS[Number(digit)] ?? digit);
}

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatUtcIso(utcMs: number): string {
  const d = new Date(utcMs);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function getKathmanduTodayIso(nowMs = Date.now()): string {
  if (!Number.isSafeInteger(nowMs)) throw new CalendarError('invalidClock');
  const shifted = nowMs + KATHMANDU_OFFSET_MS;
  const year = new Date(shifted).getUTCFullYear();
  if (!Number.isFinite(year) || year < 1 || year > 9999) {
    throw new CalendarError('invalidClock');
  }
  return formatUtcIso(shifted);
}

export function millisecondsToKathmanduMidnight(nowMs: number): number {
  const today = parseCivilDate(getKathmanduTodayIso(nowMs));
  return today + MS_PER_DAY - KATHMANDU_OFFSET_MS - nowMs;
}

// UTC milliseconds are a day ordinal here. Never parse locale strings or device time.
export function parseCivilDate(input: unknown): number {
  if (typeof input !== 'string' || input.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    throw new CalendarError('format');
  }
  const [year, month, day] = input.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (year === 0 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month ||
      date.getUTCDate() !== day) {
    throw new CalendarError('invalidDate');
  }
  return date.getTime();
}

export function isCivilDate(input: unknown): input is string {
  try {
    parseCivilDate(input);
    return true;
  } catch (error) {
    if (error instanceof CalendarError) return false;
    throw error;
  }
}

export function daysUntil(target: string, today: string): number {
  return (parseCivilDate(target) - parseCivilDate(today)) / MS_PER_DAY;
}

export function getDaysInBsMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month)) throw new CalendarError('format');
  if (year < MIN_BS_YEAR || year > MAX_BS_YEAR) throw new CalendarError('unsupported');
  if (month < 1 || month > 12) throw new CalendarError('invalidDate');
  return BS_MONTH_DAYS[year][month - 1];
}

function validateBS(year: number, month: number, day: number): void {
  const length = getDaysInBsMonth(year, month);
  if (!Number.isInteger(day)) throw new CalendarError('format');
  if (day < 1 || day > length) throw new CalendarError('invalidDate');
}

export function bsToAd(year: number, month: number, day: number): AdDateInfo {
  validateBS(year, month, day);
  const yearEntry = BS_YEAR_OFFSET_MAP.get(year)!;
  const offsetDays =
    yearEntry.startOffset + yearEntry.cumulativeMonthOffsets[month - 1] + (day - 1);

  const utcMs = ANCHOR_AD_UTC_MS + offsetDays * MS_PER_DAY;
  const d = new Date(utcMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    iso: formatUtcIso(utcMs),
    weekday: d.getUTCDay(),
  };
}

// Legacy Date arguments denote instants. The adapter accepts civil strings only.
export function adToBs(input: Date | string): BsDateInfo {
  return convertAd(input instanceof Date ? getKathmanduTodayIso(input.getTime()) : input);
}

function parseSupportedAd(input: unknown): number {
  const utcMs = parseCivilDate(input);
  const offsetDays = (utcMs - ANCHOR_AD_UTC_MS) / MS_PER_DAY;
  if (offsetDays < 0 || offsetDays >= TOTAL_SUPPORTED_DAYS) {
    throw new CalendarError('unsupported');
  }

  return utcMs;
}

function convertAd(input: string): BsDateInfo {
  const utcMs = parseSupportedAd(input);
  const offsetDays = (utcMs - ANCHOR_AD_UTC_MS) / MS_PER_DAY;

  // Binary search on precomputed cumulative year offsets
  let lo = 0;
  let hi = BS_YEAR_ENTRIES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const entry = BS_YEAR_ENTRIES[mid];
    if (offsetDays < entry.startOffset) {
      hi = mid - 1;
    } else if (offsetDays >= entry.startOffset + entry.totalDays) {
      lo = mid + 1;
    } else {
      const dayOfYear = offsetDays - entry.startOffset;
      let mIdx = 0;
      while (mIdx < 11 && dayOfYear >= entry.cumulativeMonthOffsets[mIdx + 1]) {
        mIdx += 1;
      }
      const month = mIdx + 1;
      const day = dayOfYear - entry.cumulativeMonthOffsets[mIdx] + 1;
      const weekday = new Date(utcMs).getUTCDay();
      return {
        year: entry.year,
        month,
        day,
        iso: `${entry.year}-${pad2(month)}-${pad2(day)}`,
        weekday,
      };
    }
  }

  throw new CalendarError('unsupported');
}

export function getKathmanduTodayBs(): BsDateInfo {
  return adToBs(getKathmanduTodayIso());
}

export function getBsMonthName(month: number, language: string): string {
  const idx = Math.min(11, Math.max(0, month - 1));
  return language === 'ne' ? BS_MONTH_NAMES_NE[idx] : BS_MONTH_NAMES_EN[idx];
}

export function formatBsDateDisplay(
  bsYear: number,
  bsMonth: number,
  bsDay: number,
  language: string,
): string {
  const monthName = getBsMonthName(bsMonth, language);
  if (language === 'ne') {
    return `${toNepaliDigits(bsYear)} ${monthName} ${toNepaliDigits(bsDay)}`;
  }
  return `${bsYear} ${monthName} ${bsDay}`;
}

export function getWeekdayName(weekday: number, language: string): string {
  const idx = ((weekday % 7) + 7) % 7;
  return language === 'ne' ? WEEKDAYS_FULL_NE[idx] : WEEKDAYS_FULL_EN[idx];
}

// Only the seven explicitly cited correction anchors carry direct evidence here.
const correctionAnchors = new Set([
  '2024-06-15', '2025-03-14', '2025-05-15', '2025-07-17',
  '2025-10-18', '2025-11-17', '2026-01-15',
]);

export const calendar: CalendarAdapter = {
  revision: CALENDAR_REVISION,
  firstAd: ANCHOR_AD,
  lastAd: formatUtcIso(ANCHOR_AD_UTC_MS + (TOTAL_SUPPORTED_DAYS - 1) * MS_PER_DAY),
  minYear: MIN_BS_YEAR,
  maxYear: MAX_BS_YEAR,
  parseAD: parseSupportedAd,
  validateBS,
  monthLength: getDaysInBsMonth,
  bsToAd,
  adToBs: convertAd,
  weekday: (iso) => convertAd(iso).weekday,
  moveMonth(year, month, step) {
    getDaysInBsMonth(year, month);
    if (step !== 1 && step !== -1) throw new CalendarError('invalidDate');
    const index = year * 12 + month - 1 + step;
    const next = Math.floor(index / 12);
    if (next < MIN_BS_YEAR || next > MAX_BS_YEAR) return null;
    return { year: next, month: index % 12 + 1 };
  },
  provenance(iso) {
    const { year, month } = convertAd(iso);
    if (year >= 2084) return { confidence: 'provisional' };
    if (year === 2083 && month === 12) return { confidence: 'qualified' };
    if (correctionAnchors.has(iso)) return { confidence: 'bounded', directSource: 'RBB' };
    return { confidence: 'bounded' };
  },
};

// Selection is an explicit AD day or null while following Kathmandu Today.
export function calendarSelection(today: string, selected: string | null, engine = calendar) {
  parseCivilDate(today);
  const supported = today >= engine.firstAd && today <= engine.lastAd;
  const fallback = today < engine.firstAd ? engine.firstAd : engine.lastAd;
  const ad = selected ?? (supported ? today : fallback);
  return { ad, bs: engine.adToBs(ad), todaySupported: supported };
}

export function getBsMonthGrid(
  bsYear: number,
  bsMonth: number,
  todayIso = getKathmanduTodayIso(),
  engine = calendar,
): BsMonthGrid {
  parseCivilDate(todayIso);
  const daysInMonth = engine.monthLength(bsYear, bsMonth);
  const first = engine.bsToAd(bsYear, bsMonth, 1);
  const start = engine.parseAD(first.iso) - first.weekday * MS_PER_DAY;
  const size = Math.ceil((first.weekday + daysInMonth) / 7) * 7;
  const cells: BsMonthGrid['cells'] = [];
  const adMonthMap = new Map<number, SpanningAdMonth>();
  for (let index = 0; index < size; index++) {
    const date = new Date(start + index * MS_PER_DAY);
    const adDate = formatUtcIso(date.getTime());
    if (adDate < engine.firstAd || adDate > engine.lastAd) {
      cells.push(null);
      continue;
    }
    const bs = engine.adToBs(adDate);
    const adYear = date.getUTCFullYear();
    const adMonth = date.getUTCMonth() + 1;
    const isCurrentMonth = bs.year === bsYear && bs.month === bsMonth;
    if (isCurrentMonth) adMonthMap.set(adMonth, { year: adYear, month: adMonth });
    cells.push({
      bsYear: bs.year, bsMonth: bs.month, bsDay: bs.day,
      adYear, adMonth, adDay: date.getUTCDate(), adDate,
      adMonthShort: AD_MONTH_SHORT_EN[adMonth - 1],
      weekday: bs.weekday, isSaturday: bs.weekday === 6,
      isCurrentMonth, isToday: adDate === todayIso,
    });
  }

  const spanningAdMonths = Array.from(adMonthMap.values());
  let spanningAdTitle = '';
  if (spanningAdMonths.length === 1) {
    const only = spanningAdMonths[0];
    spanningAdTitle = `${AD_MONTH_SHORT_EN[only.month - 1]} ${only.year}`;
  } else if (spanningAdMonths.length >= 2) {
    const first = spanningAdMonths[0];
    const last = spanningAdMonths[spanningAdMonths.length - 1];
    if (first.year === last.year) {
      spanningAdTitle = `${AD_MONTH_SHORT_EN[first.month - 1]} / ${AD_MONTH_SHORT_EN[last.month - 1]} ${first.year}`;
    } else {
      spanningAdTitle = `${AD_MONTH_SHORT_EN[first.month - 1]} ${first.year} / ${AD_MONTH_SHORT_EN[last.month - 1]} ${last.year}`;
    }
  }

  return {
    bsYear,
    bsMonth,
    daysInMonth,
    cells,
    spanningAdMonths,
    spanningAdTitle,
    firstAdIso: cells[0]?.adDate ?? engine.firstAd,
    lastAdIso: cells[cells.length - 1]?.adDate ?? engine.lastAd,
  };
}
