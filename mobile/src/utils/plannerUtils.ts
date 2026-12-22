import { CelebrationTier, ScalingType, SpaceSize, TrackedCelebration } from '../types/api';
import { daysUntil, getKathmanduTodayIso, isCivilDate, parseCivilDate, toNepaliDigits } from './bsCalendar';

export interface PlannerCountdownLabels {
  daysLeft: string;
  tomorrow: string;
  todayExclaim: string;
  passedDaysAgo: string;
}

export function formatCountdownBadgeLabel(
  daysRemaining: number,
  labels: PlannerCountdownLabels,
  language: string,
): string {
  if (daysRemaining === 0) {
    return labels.todayExclaim;
  }
  if (daysRemaining === 1) {
    return labels.tomorrow;
  }
  if (daysRemaining < 0) {
    const absDays = Math.abs(daysRemaining);
    const numStr = language === 'ne' ? toNepaliDigits(absDays) : String(absDays);
    return labels.passedDaysAgo.replace('{days}', numStr);
  }
  const numStr =
    language === 'ne' ? toNepaliDigits(daysRemaining) : String(daysRemaining);
  return labels.daysLeft.replace('{days}', numStr);
}

export const isValidIsoDate = isCivilDate;

export function computeDaysRemainingFromIso(isoDate: string, today = getKathmanduTodayIso()): number | null {
  return isCivilDate(isoDate) ? daysUntil(isoDate, today) : null;
}

export function getDefaultFutureIsoDate(offsetDays = 14): string {
  const date = new Date(parseCivilDate(getKathmanduTodayIso()));
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

// Legacy package summaries use either a single AD date or the server's formatted range.
// This is display-only. An existing plan's target takes precedence over either form.
export function festivalTarget(saved: string | undefined, display?: string): string | null {
  if (saved !== undefined) return isCivilDate(saved) ? saved : null;
  if (typeof display !== 'string') return null;
  const parts = display.split(' – ');
  if (parts.length > 2 || !parts.every(isCivilDate) || parts[1] < parts[0]) return null;
  return parts[0];
}

export function getLocalizedTrackedTitle(
  item: Pick<TrackedCelebration, 'title_en' | 'title_ne'>,
  language: string,
): string {
  if (language === 'ne') {
    return item.title_ne || item.title_en;
  }
  return item.title_en || item.title_ne;
}

export function getLocalizedTierShortLabel(
  tier: CelebrationTier,
  language: string,
): string {
  if (language === 'ne') {
    if (tier === 'essential') return 'आधारभूत';
    if (tier === 'grand') return 'भव्य उत्सव';
    return 'पारिवारिक';
  }
  if (tier === 'essential') return 'Essential';
  if (tier === 'grand') return 'Grand';
  return 'Standard';
}

export function getLocalizedSpaceLabel(
  space: SpaceSize,
  labels: { spacePujaRoom: string; spaceFullHome: string; spaceCourtyard: string },
): string {
  if (space === 'puja_room') return labels.spacePujaRoom;
  if (space === 'courtyard') return labels.spaceCourtyard;
  return labels.spaceFullHome;
}

export function getScalingPillLabel(
  scalingType: ScalingType,
  labels: { scalingFood: string; scalingDecor: string; scalingSacred: string },
): string {
  if (scalingType === 'consumable_food') return labels.scalingFood;
  if (scalingType === 'decor_lighting') return labels.scalingDecor;
  return labels.scalingSacred;
}
