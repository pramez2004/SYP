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
export function getDayFromIsoDate(isoDate: string): number {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const day = Number(parts[2]);
    if (!Number.isNaN(day)) {
      return day;
    }
  }
  return new Date(isoDate).getDate();
}
