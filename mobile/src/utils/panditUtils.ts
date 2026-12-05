import { ThemeColors } from '../constants/theme';
import { PanditBookingStatus, PanditSummary } from '../types/api';

export function getLocalizedPanditName(
  pandit: Pick<PanditSummary, 'display_name' | 'display_name_ne'>,
  language: string,
): string {
  const ne = pandit.display_name_ne?.trim();
  const en = pandit.display_name?.trim() || '';
  if (language === 'ne' && ne) {
    return ne;
  }
  return en || ne || '';
}

export function getLocalizedPanditBio(
  pandit: Pick<PanditSummary, 'bio_en' | 'bio_ne'>,
  language: string,
): string {
  const ne = pandit.bio_ne?.trim();
  const en = pandit.bio_en?.trim() || '';
  if (language === 'ne' && ne) {
    return ne;
  }
  return en || ne || '';
}

export function getPanditTraditionLabel(
  tradition: string,
  labels: {
    hinduism: string;
    buddhism: string;
    kirat: string;
    newar: string;
  },
): string {
  const key = (tradition || '').trim().toLowerCase() as keyof typeof labels;
  return labels[key] || tradition;
}

export function getPanditBookingStatusStyle(
  bookingStatus: PanditBookingStatus,
  colors: ThemeColors,
  isDark: boolean,
): { bg: string; fg: string } {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  switch (bookingStatus) {
    case 'requested':
      return { bg: colors.warningLight, fg: colors.warning };
    case 'consulted':
      return { bg: colors.medallionBg, fg: isDark ? colors.accent : colors.secondary };
    case 'confirmed':
      return { bg: colors.primaryLight, fg: activeOnLightTint };
    case 'completed':
      return { bg: colors.successLight, fg: colors.success };
    case 'cancelled':
    case 'declined':
    default:
      return { bg: colors.errorLight, fg: colors.errorDark };
  }
}

export function formatDefaultTomorrowIsoDate(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
