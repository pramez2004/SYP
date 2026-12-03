export const MIN_BS_YEAR = 2080;
export const MAX_BS_YEAR = 2086;

/**
 * Verified Bikram Sambat month lengths (Baisakh..Chaitra, 12 months) for 2080-2086 BS.
 * Anchor: 2080-01-01 BS === 2023-04-14 AD.
 */
export const BS_MONTH_DAYS: Record<number, readonly number[]> = {
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2082: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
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
const ANCHOR_AD_UTC_MS = Date.UTC(2023, 3, 14); // 2023-04-14 === 2080-01-01 BS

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
  cells: (BsGridCell | null)[];
  spanningAdMonths: SpanningAdMonth[];
  spanningAdTitle: string;
  firstAdIso: string;
  lastAdIso: string;
}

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
    throw new RangeError(`BS date out of supported range (${MIN_BS_YEAR}-${MAX_BS_YEAR}): ${year}-${month}`);
  }
  return yearMonths[month - 1];
}

export function bsToAd(year: number, month: number, day: number): AdDateInfo {
  const monthDays = getDaysInBsMonth(year, month);
  if (day < 1 || day > monthDays) {
    throw new RangeError(`Invalid BS day ${day} for ${year}-${month} (max ${monthDays})`);
  }

  let offsetDays = 0;
  for (let y = MIN_BS_YEAR; y < year; y += 1) {
    for (let m = 0; m < 12; m += 1) {
      offsetDays += BS_MONTH_DAYS[y][m];
    }
  }
  for (let m = 1; m < month; m += 1) {
    offsetDays += BS_MONTH_DAYS[year][m - 1];
  }
  offsetDays += day - 1;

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
  let remainingDays = Math.round((utcMs - ANCHOR_AD_UTC_MS) / MS_PER_DAY);
  if (remainingDays < 0) {
    throw new RangeError('AD date precedes supported 2080 BS calendar range');
  }

  const weekday = new Date(utcMs).getUTCDay();

  for (let year = MIN_BS_YEAR; year <= MAX_BS_YEAR; year += 1) {
    const months = BS_MONTH_DAYS[year];
    for (let mIdx = 0; mIdx < 12; mIdx += 1) {
      const daysInMonth = months[mIdx];
      if (remainingDays < daysInMonth) {
        const month = mIdx + 1;
        const day = remainingDays + 1;
        return {
          year,
          month,
          day,
          iso: `${year}-${pad2(month)}-${pad2(day)}`,
          weekday,
        };
      }
      remainingDays -= daysInMonth;
    }
  }

  throw new RangeError('AD date exceeds supported 2086 BS calendar range');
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

export function getBsMonthGrid(bsYear: number, bsMonth: number): BsMonthGridResult {
  const daysInMonth = getDaysInBsMonth(bsYear, bsMonth);
  const todayIso = getKathmanduTodayIso();

  const firstAd = bsToAd(bsYear, bsMonth, 1);
  const startUtcMs = Date.UTC(firstAd.year, firstAd.month - 1, firstAd.day);

  const cells: (BsGridCell | null)[] = [];
  for (let i = 0; i < firstAd.weekday; i += 1) {
    cells.push(null);
  }

  const adMonthMap = new Map<string, SpanningAdMonth>();

  for (let bsDay = 1; bsDay <= daysInMonth; bsDay += 1) {
    const dayUtcMs = startUtcMs + (bsDay - 1) * MS_PER_DAY;
    const d = new Date(dayUtcMs);
    const adYear = d.getUTCFullYear();
    const adMonth = d.getUTCMonth() + 1;
    const adDay = d.getUTCDate();
    const adDate = formatUtcIso(dayUtcMs);
    const weekday = d.getUTCDay();

    const key = `${adYear}-${adMonth}`;
    if (!adMonthMap.has(key)) {
      adMonthMap.set(key, { year: adYear, month: adMonth });
    }

    cells.push({
      bsYear,
      bsMonth,
      bsDay,
      adDate,
      adYear,
      adMonth,
      adDay,
      adMonthShort: AD_MONTH_SHORT_EN[adMonth - 1],
      weekday,
      isSaturday: weekday === 6,
      isToday: adDate === todayIso,
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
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

  const firstCell = cells.find((c): c is BsGridCell => c !== null)!;
  const lastCell = [...cells].reverse().find((c): c is BsGridCell => c !== null)!;

  return {
    bsYear,
    bsMonth,
    daysInMonth,
    cells,
    spanningAdMonths,
    spanningAdTitle,
    firstAdIso: firstCell.adDate,
    lastAdIso: lastCell.adDate,
  };
}
