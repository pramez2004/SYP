import type { FestivalSummary } from '../types/api';
import { daysUntil, isCivilDate, toNepaliDigits } from './bsCalendar';

// A span remains active through its inclusive end. Never mutate cached API data.
export function festivalDaysUntil(event: FestivalSummary, today: string): number {
  const { date_start: start, date_end: end } = event;
  if (!isCivilDate(start) || (end !== null && (!isCivilDate(end) || end < start))) {
    return event.days_until;
  }
  if (start <= today && today <= (end ?? start)) return 0;
  return daysUntil(start, today);
}

// The unfiltered Today and upcoming responses may share the same first event.
// Preserve later candidates for offline rollover, separately from the filtered list.
export function homeFestivalView(
  upcoming: FestivalSummary[],
  candidates: FestivalSummary[],
  today: string,
) {
  const rows = upcoming
    .map(event => ({ ...event, days_until: festivalDaysUntil(event, today) }))
    .filter(event => event.days_until >= 0);
  const hero = candidates.find(event => festivalDaysUntil(event, today) >= 0);
  return { rows, hero };
}

// Seller alerts only identify the start. A past start says nothing about the end.
export function sellerStartLabel(
  start: string,
  today: string,
  labels: { sellerDaysUntilToday: string; sellerDaysUntilTomorrow: string; sellerDaysUntilMany: string },
  language: string,
): string | null {
  if (!isCivilDate(start) || start < today) return null;
  const days = daysUntil(start, today);
  if (days === 0) return labels.sellerDaysUntilToday;
  if (days === 1) return labels.sellerDaysUntilTomorrow;
  return labels.sellerDaysUntilMany.replace('{days}', language === 'ne' ? toNepaliDigits(days) : String(days));
}

export interface DaysUntilLabels {
  ended: string;
  todayBadge: string;
  tomorrowBadge: string;
  inDays: string;
}

/**
 * Format `days_until` using i18n labels:
 * negative -> "Ended", 0 -> "Today", 1 -> "Tomorrow", else -> "In N days".
 */
export function formatDaysUntilLabel(daysUntil: number, labels: DaysUntilLabels): string {
  if (daysUntil < 0) {
    return labels.ended;
  }
  if (daysUntil === 0) {
    return labels.todayBadge;
  }
  if (daysUntil === 1) {
    return labels.tomorrowBadge;
  }
  return labels.inDays.replace('{count}', String(daysUntil));
}

/**
 * Extract day-of-month from YYYY-MM-DD without UTC timezone shifts.
 */
export function getDayFromIsoDate(isoDate: string): number | null {
  return isCivilDate(isoDate) ? Number(isoDate.slice(-2)) : null;
}
