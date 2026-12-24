import type { FestivalSummary, FestivalTradition } from '../types/api';
import {
  calendar, daysUntil, isCivilDate,
  type BsDateInfo, type BsGridCell, type BsMonthGrid, type CalendarMonth,
} from './bsCalendar';

export type CalendarFilter = 'all' | FestivalTradition;
export type CalendarStatus =
  | 'loading' | 'ready' | 'invalid' | 'overflow' | 'integrity' | 'network' | 'unavailable';
export type DayIndex = ReadonlyMap<string, FestivalSummary[]>;

const traditions = new Set<FestivalTradition>([
  'hinduism', 'buddhism', 'islam', 'kirat', 'christianity',
  'prakriti', 'bon', 'jainism', 'sikhism', 'bahai',
]);

export function selectMonth(bs: BsDateInfo, { year, month }: CalendarMonth): string {
  const day = Math.min(bs.day, calendar.monthLength(year, month));
  return calendar.bsToAd(year, month, day).iso;
}

export function agendaCells(grid: BsMonthGrid, byDate: DayIndex, festivalsOnly: boolean) {
  return grid.cells.filter((cell): cell is BsGridCell =>
    !!cell?.isCurrentMonth && (!festivalsOnly || byDate.has(cell.adDate)));
}

// The range index already supplies unique IDs in start/ID order. A selected
// day may be in the middle of an upcoming span, so compare IDs, not dates.
export function upcomingFestivals(
  festivals: readonly FestivalSummary[], today: string, selected: readonly FestivalSummary[] = [],
) {
  const shown = new Set(selected.map(item => item.id));
  return festivals.filter(item => item.date_start > today && !shown.has(item.id));
}

export class CalendarReadError extends Error {
  constructor(readonly status: 'invalid' | 'overflow' | 'integrity') {
    super(status);
  }
}

export function checkWindow(from: string, through: string, filter: CalendarFilter) {
  if (!isCivilDate(from) || !isCivilDate(through) ||
      from < calendar.firstAd || through > calendar.lastAd || through < from ||
      daysUntil(through, from) >= 42 || (filter !== 'all' && !traditions.has(filter))) {
    throw new CalendarReadError('invalid');
  }
}

function matchesDate(iso: string, year: number, month: number, day: number): boolean {
  // A span may cross an outer adapter boundary. Never extrapolate its BS date.
  if (iso < calendar.firstAd || iso > calendar.lastAd) {
    return Number.isInteger(year) && (iso < calendar.firstAd ? year < calendar.minYear : year > calendar.maxYear)
      && Number.isInteger(month) && month >= 1 && month <= 12
      && Number.isInteger(day) && day >= 1 && day <= 32;
  }
  const bs = calendar.adToBs(iso);
  return year === bs.year && month === bs.month && day === bs.day;
}

// The detail router shares this path with collection actions and the private tracked list.
const reservedSlugs = new Set(['tracked', 'calendar', 'upcoming', 'today']);

export function validFestival(row: FestivalSummary): boolean {
  if (!row || !Number.isSafeInteger(row.id) || row.id <= 0 ||
      typeof row.slug !== 'string' || !/^[A-Za-z0-9_-]{1,50}$/.test(row.slug) ||
      reservedSlugs.has(row.slug.toLowerCase()) || /^\d+$/.test(row.slug) ||
      !traditions.has(row.tradition) ||
      ![row.name_en, row.name_ne, row.tradition_label_en, row.tradition_label_ne]
        .every(value => typeof value === 'string' && value.trim()) ||
      !isCivilDate(row.date_start) || !matchesDate(row.date_start, row.bs_year, row.bs_month, row.bs_day)) {
    return false;
  }
  const { date_end: end, bs_end_year: year, bs_end_month: month, bs_end_day: day } = row;
  const noEndBS = year === null && month === null && day === null;
  if (end === null) return noEndBS;
  // The public API permits spans with an AD end only. Reject partial triples.
  return isCivilDate(end) && end >= row.date_start && (noEndBS ||
    (year !== null && month !== null && day !== null && matchesDate(end, year, month, day)));
}

export function sameOccurrence(a: FestivalSummary, b: FestivalSummary) {
  return a.id === b.id && a.slug === b.slug && a.date_start === b.date_start &&
    a.date_end === b.date_end && a.tradition === b.tradition &&
    a.name_en === b.name_en && a.name_ne === b.name_ne;
}

export function indexFestivals(
  rows: FestivalSummary[], from: string, through: string, filter: CalendarFilter,
) {
  checkWindow(from, through, filter);
  if (!Array.isArray(rows)) throw new CalendarReadError('integrity');
  if (rows.length > 256) throw new CalendarReadError('overflow');

  const unique = new Map<number, FestivalSummary>();
  for (const row of rows) {
    if (!validFestival(row) || row.date_start > through || (row.date_end ?? row.date_start) < from ||
        (filter !== 'all' && row.tradition !== filter)) {
      throw new CalendarReadError('integrity');
    }
    const prior = unique.get(row.id);
    if (prior && !sameOccurrence(prior, row)) throw new CalendarReadError('integrity');
    unique.set(row.id, row);
  }

  const festivals = Array.from(unique.values()).sort((a, b) =>
    a.date_start.localeCompare(b.date_start) || a.id - b.id);
  const byDate = new Map<string, FestivalSummary[]>();
  // Only visit supported visible days, even when a span extends for years.
  const last = calendar.parseAD(through);
  for (let time = calendar.parseAD(from); time <= last; time += 86_400_000) {
    const date = new Date(time).toISOString().slice(0, 10);
    const entries = festivals.filter(row => row.date_start <= date && date <= (row.date_end ?? row.date_start));
    if (entries.length) byDate.set(date, entries);
  }
  return { festivals, byDate };
}
