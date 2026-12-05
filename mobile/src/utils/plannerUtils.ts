import { CelebrationTier, ScalingType, SpaceSize, TrackedCelebration } from '../types/api';
import { toNepaliDigits } from './bsCalendar';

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

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return false;
  }
  const [y, m, d] = value.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function computeDaysRemainingFromIso(isoDate: string): number | null {
  if (!isValidIsoDate(isoDate)) {
    return null;
  }
  const [y, m, d] = isoDate.trim().split('-').map(Number);
  const targetMs = Date.UTC(y, m - 1, d);
  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000));
}

export function getDefaultFutureIsoDate(offsetDays = 14): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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
