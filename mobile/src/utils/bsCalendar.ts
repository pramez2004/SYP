export const MIN_BS_YEAR = 2075;
export const MAX_BS_YEAR = 2090;

/**
 * Verified Bikram Sambat month lengths (Baisakh..Chaitra, 12 months) for 2075-2090 BS.
 * Anchors:
 *   2075-01-01 BS === 2018-04-14 AD
 *   2080-01-01 BS === 2023-04-14 AD
 *   2084-01-01 BS === 2027-04-14 AD
 */
export const BS_MONTH_DAYS: Record<number, readonly number[]> = {
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2082: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2090: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
};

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
const ANCHOR_AD_UTC_MS = Date.UTC(2018, 3, 14); // 2018-04-14 === 2075-01-01 BS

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

export interface SpanningAdMonth {
  year: number;
  month: number;
}

export interface BsMonthGridResult {
  bsYear: number;
  bsMonth: number;
  daysInMonth: number;
  cells: BsGridCell[];
  spanningAdMonths: SpanningAdMonth[];
  spanningAdTitle: string;
  firstAdIso: string;
  lastAdIso: string;
}

export type BsMonthGrid = BsMonthGridResult;

interface CachedMonthGridEntry {
  todayIso: string;
  grid: BsMonthGrid;
}

const MONTH_GRID_CACHE = new Map<string, CachedMonthGridEntry>();

export function toNepaliDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => NEPALI_DIGITS[Number(digit)] ?? digit);
}

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatUtcIso(utcMs: number): string {
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function getKathmanduTodayIso(): string {
  const ktm = new Date(Date.now() + KATHMANDU_OFFSET_MS);
  return `${ktm.getUTCFullYear()}-${pad2(ktm.getUTCMonth() + 1)}-${pad2(ktm.getUTCDate())}`;
}

export function getDaysInBsMonth(year: number, month: number): number {
  const yearMonths = BS_MONTH_DAYS[year];
  if (!yearMonths || month < 1 || month > 12) {
    throw new RangeError(
      `BS date out of supported range (${MIN_BS_YEAR}-${MAX_BS_YEAR}): ${year}-${month}`,
    );
  }
  return yearMonths[month - 1];
}

export function bsToAd(year: number, month: number, day: number): AdDateInfo {
  const monthDays = getDaysInBsMonth(year, month);
  if (day < 1 || day > monthDays) {
    throw new RangeError(`Invalid BS day ${day} for ${year}-${month} (max ${monthDays})`);
  }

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

function parseInputToUtcMs(input: Date | string): number {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const parts = trimmed.split('-');
    if (parts.length !== 3) {
      throw new RangeError(`Expected YYYY-MM-DD date string, got "${input}"`);
    }
    const [y, m, d] = parts.map(Number);
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
      throw new RangeError(`Invalid YYYY-MM-DD date string: "${input}"`);
    }
    return Date.UTC(y, m - 1, d);
  }
  return Date.UTC(input.getFullYear(), input.getMonth(), input.getDate());
}

export function adToBs(input: Date | string): BsDateInfo {
  const utcMs = parseInputToUtcMs(input);
  const offsetDays = Math.round((utcMs - ANCHOR_AD_UTC_MS) / MS_PER_DAY);
  if (offsetDays < 0) {
    throw new RangeError(`AD date precedes supported ${MIN_BS_YEAR} BS calendar range`);
  }
  if (offsetDays >= TOTAL_SUPPORTED_DAYS) {
    throw new RangeError(`AD date exceeds supported ${MAX_BS_YEAR} BS calendar range`);
  }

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
      const monthLengths = BS_MONTH_DAYS[entry.year];
      let mIdx = 0;
      while (mIdx < 11 && dayOfYear >= entry.cumulativeMonthOffsets[mIdx + 1]) {
        mIdx += 1;
      }
      const month = mIdx + 1;
      const day = Math.min(monthLengths[mIdx], dayOfYear - entry.cumulativeMonthOffsets[mIdx] + 1);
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

  throw new RangeError(`AD date outside supported ${MIN_BS_YEAR}-${MAX_BS_YEAR} BS calendar range`);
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

function buildGridCell(
  bsYear: number,
  bsMonth: number,
  bsDay: number,
  dayUtcMs: number,
  isCurrentMonth: boolean,
  todayIso: string,
): BsGridCell {
  const d = new Date(dayUtcMs);
  const adYear = d.getUTCFullYear();
  const adMonth = d.getUTCMonth() + 1;
  const adDay = d.getUTCDate();
  const adDate = formatUtcIso(dayUtcMs);
  const weekday = d.getUTCDay();

  return {
    bsYear,
    bsMonth,
    bsDay,
    adDate,
    adYear,
    adMonth,
    adDay,
    adMonthShort: AD_MONTH_SHORT_EN[adMonth - 1],
    weekday,
    isCurrentMonth,
    isSaturday: weekday === 6,
    isToday: adDate === todayIso,
  };
}

function buildBsMonthGrid(bsYear: number, bsMonth: number, todayIso: string): BsMonthGrid {
  const daysInMonth = getDaysInBsMonth(bsYear, bsMonth);
  const firstAd = bsToAd(bsYear, bsMonth, 1);
  const startUtcMs = Date.UTC(firstAd.year, firstAd.month - 1, firstAd.day);

  const cells: BsGridCell[] = [];

  // Leading days from previous BS month so Sunday-Saturday grid has no blank gaps
  const leadingCount = firstAd.weekday;
  if (leadingCount > 0) {
    const prevYear = bsMonth === 1 ? bsYear - 1 : bsYear;
    const prevMonth = bsMonth === 1 ? 12 : bsMonth - 1;
    // 2074 Chaitra ends 2018-04-13 AD (30 days); inside range use exact table
    const prevMonthDays =
      prevYear >= MIN_BS_YEAR ? getDaysInBsMonth(prevYear, prevMonth) : 30;
    for (let i = leadingCount; i >= 1; i -= 1) {
      const prevDay = prevMonthDays - i + 1;
      const dayUtcMs = startUtcMs - i * MS_PER_DAY;
      cells.push(buildGridCell(prevYear, prevMonth, prevDay, dayUtcMs, false, todayIso));
    }
  }

  // Current BS month days + track spanning AD months strictly for the active BS month
  const adMonthMap = new Map<string, SpanningAdMonth>();
  for (let bsDay = 1; bsDay <= daysInMonth; bsDay += 1) {
    const dayUtcMs = startUtcMs + (bsDay - 1) * MS_PER_DAY;
    const cell = buildGridCell(bsYear, bsMonth, bsDay, dayUtcMs, true, todayIso);
    const key = `${cell.adYear}-${cell.adMonth}`;
    if (!adMonthMap.has(key)) {
      adMonthMap.set(key, { year: cell.adYear, month: cell.adMonth });
    }
    cells.push(cell);
  }

  // Trailing days from next BS month to complete the final 7-day week row
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailingCount = 7 - remainder;
    const nextYear = bsMonth === 12 ? bsYear + 1 : bsYear;
    const nextMonth = bsMonth === 12 ? 1 : bsMonth + 1;
    const nextMonthStartMs = startUtcMs + daysInMonth * MS_PER_DAY;
    for (let i = 0; i < trailingCount; i += 1) {
      const dayUtcMs = nextMonthStartMs + i * MS_PER_DAY;
      cells.push(buildGridCell(nextYear, nextMonth, i + 1, dayUtcMs, false, todayIso));
    }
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
    firstAdIso: cells[0].adDate,
    lastAdIso: cells[cells.length - 1].adDate,
  };
}

export function getBsMonthGrid(bsYear: number, bsMonth: number): BsMonthGridResult {
  const key = `${bsYear}-${bsMonth}`;
  const todayIso = getKathmanduTodayIso();
  const cached = MONTH_GRID_CACHE.get(key);

  if (cached) {
    if (cached.todayIso === todayIso) {
      return cached.grid;
    }
    const refreshed: BsMonthGrid = {
      ...cached.grid,
      cells: cached.grid.cells.map((cell) =>
        cell.isToday === (cell.adDate === todayIso)
          ? cell
          : { ...cell, isToday: cell.adDate === todayIso },
      ),
    };
    MONTH_GRID_CACHE.set(key, { todayIso, grid: refreshed });
    return refreshed;
  }

  const grid = buildBsMonthGrid(bsYear, bsMonth, todayIso);
  MONTH_GRID_CACHE.set(key, { todayIso, grid });
  return grid;
}
