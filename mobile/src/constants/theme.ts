import { Easing } from 'react-native';

/**
 * Design tokens for Chaad Baad (चाडबाड).
 *
 * Three-layer token architecture:
 * 1. Primitives (PALETTE) -> raw color values grounded in Nepali puja materials.
 * 2. Semantic tokens (COLORS, TYPOGRAPHY, SPACING, BORDER_RADIUS, SHADOWS, MOTION) -> purpose-based aliases.
 * 3. Component tokens (COMPONENT_SIZES, TOUCH_TARGET, BORDER_WIDTH, OPACITY, ICON_SIZES) -> shared UI sizing.
 */

export const PALETTE = {
  mandir700: '#9B1C1C',
  mandir800: '#7A1515',
  mandir50: '#F8EBEB',
  brass800: '#784212',
  brass100: '#F3E8D2',
  medallionBg: '#F4E4C1',
  medallionRing: '#C8A055',
  medallionInnerRing: '#D9B978',
  heroGoldOrnament: 'rgba(236, 215, 163, 0.22)',
  antiqueGoldBg: '#ECD7A3',
  antiqueTomorrowBg: '#F2DFA8',
  antiqueGoldText: '#5C320D',
  gold700: '#9A5B0A',
  gold800: '#78350F',
  gold100: '#F5E6C4',
  ivory50: '#FAF7F2',
  ivory100: '#F5EFE6',
  white: '#FFFFFF',
  charcoal900: '#18181B',
  slate600: '#52525B',
  taupe400: '#8C857B',
  stone600: '#57534E',
  stone100: '#F5F5F4',
  ivoryBorder: '#E6DDD1',
  ivoryDivider: '#EFE7DC',
  leaf700: '#15803D',
  leaf50: '#DCFCE7',
  crimson600: '#DC2626',
  crimson700: '#B91C1C',
  crimson50: '#FEE2E2',
  marigold700: '#B45309',
  amber50: '#FEF3C7',
  info600: '#0E7490',
} as const;

export type ThemeId = 'crimson' | 'paper' | 'dark' | 'ocean' | 'tulsi';

export const THEME_IDS: readonly ThemeId[] = [
  'crimson',
  'paper',
  'dark',
  'ocean',
  'tulsi',
];

export interface ThemeColors {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  secondary: string;
  secondaryLight: string;
  accent: string;
  accentLight: string;
  medallionBg: string;
  medallionRing: string;
  medallionInnerRing: string;
  heroGoldOrnament: string;
  modalBackdrop: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;
  textOnSecondary: string;
  textOnError: string;
  success: string;
  successLight: string;
  warning: string;
  warningLight: string;
  error: string;
  errorDark: string;
  errorLight: string;
  info: string;
  border: string;
  divider: string;
  statusTodayBg: string;
  statusTodayText: string;
  statusTomorrowBg: string;
  statusTomorrowText: string;
  statusUpcomingBg: string;
  statusUpcomingText: string;
  statusEndedBg: string;
  statusEndedText: string;
}

export const THEME_IS_DARK: Record<ThemeId, boolean> = {
  crimson: false,
  paper: false,
  dark: true,
  ocean: false,
  tulsi: false,
};

const CRIMSON_COLORS: ThemeColors = {
  // Primary — Mandir Crimson
  primary: PALETTE.mandir700,
  primaryDark: PALETTE.mandir800,
  primaryLight: PALETTE.mandir50,

  // Secondary — Temple Brass
  secondary: PALETTE.brass800,
  secondaryLight: PALETTE.ivory100,

  // Accent — Burnished Gold (WCAG AA compliant on white)
  accent: PALETTE.gold700,
  accentLight: PALETTE.gold100,

  // Medallion & Hero Ornamental Gold Tokens
  medallionBg: PALETTE.medallionBg,
  medallionRing: PALETTE.medallionRing,
  medallionInnerRing: PALETTE.medallionInnerRing,
  heroGoldOrnament: PALETTE.heroGoldOrnament,
  modalBackdrop: 'rgba(24, 24, 27, 0.45)',

  // Surfaces — Warm Ivory & Warm Parchment
  background: PALETTE.ivory50,
  surface: PALETTE.white,
  surfaceElevated: PALETTE.ivory100,

  // Text
  textPrimary: PALETTE.charcoal900,
  textSecondary: PALETTE.slate600,
  textMuted: PALETTE.taupe400,
  textOnPrimary: PALETTE.white,
  textOnSecondary: PALETTE.white,
  textOnError: PALETTE.white,

  // Semantic feedback
  success: PALETTE.leaf700,
  successLight: PALETTE.leaf50,
  warning: PALETTE.marigold700,
  warningLight: PALETTE.amber50,
  error: PALETTE.crimson600,
  errorDark: PALETTE.crimson700,
  errorLight: PALETTE.crimson50,
  info: PALETTE.info600,

  // Borders & dividers
  border: PALETTE.ivoryBorder,
  divider: PALETTE.ivoryDivider,

  // Festival status pills
  statusTodayBg: PALETTE.mandir700,
  statusTodayText: PALETTE.white,
  statusTomorrowBg: PALETTE.antiqueTomorrowBg,
  statusTomorrowText: PALETTE.antiqueGoldText,
  statusUpcomingBg: PALETTE.antiqueGoldBg,
  statusUpcomingText: PALETTE.antiqueGoldText,
  statusEndedBg: PALETTE.stone100,
  statusEndedText: PALETTE.stone600,
};

const PAPER_COLORS: ThemeColors = {
  primary: '#8C3B2B',
  primaryDark: '#6D2C20',
  primaryLight: '#F3E5E0',

  secondary: '#6B4E31',
  secondaryLight: '#EDE5D7',

  accent: '#8D5817',
  accentLight: '#F2E5CD',

  medallionBg: '#EFE2C9',
  medallionRing: '#B79458',
  medallionInnerRing: '#CCB07A',
  heroGoldOrnament: 'rgba(229, 207, 162, 0.22)',
  modalBackdrop: 'rgba(31, 26, 23, 0.45)',

  background: '#F3EDE2',
  surface: '#FAF6EE',
  surfaceElevated: '#EBE3D5',

  textPrimary: '#1F1A17',
  textSecondary: '#574F49',
  textMuted: '#857B72',
  textOnPrimary: PALETTE.white,
  textOnSecondary: PALETTE.white,
  textOnError: PALETTE.white,

  success: PALETTE.leaf700,
  successLight: '#E3F3E6',
  warning: '#9C4A0C',
  warningLight: '#F8EBD4',
  error: PALETTE.crimson600,
  errorDark: PALETTE.crimson700,
  errorLight: '#FBE4E4',
  info: PALETTE.info600,

  border: '#DDD3C3',
  divider: '#E6DDD0',

  statusTodayBg: '#8C3B2B',
  statusTodayText: PALETTE.white,
  statusTomorrowBg: '#EADABA',
  statusTomorrowText: '#553714',
  statusUpcomingBg: '#E7D8BC',
  statusUpcomingText: '#553714',
  statusEndedBg: '#E6DFD3',
  statusEndedText: '#574F49',
};

const DARK_COLORS: ThemeColors = {
  primary: '#E05252',
  primaryDark: '#C93B3B',
  primaryLight: '#3A1E1E',

  secondary: '#E0A44B',
  secondaryLight: '#292522',

  accent: '#E0A44B',
  accentLight: '#382A14',

  medallionBg: '#2F261A',
  medallionRing: '#C8A055',
  medallionInnerRing: '#8F6F38',
  heroGoldOrnament: 'rgba(224, 164, 75, 0.18)',
  modalBackdrop: 'rgba(0, 0, 0, 0.72)',

  background: '#121110',
  surface: '#1D1B19',
  surfaceElevated: '#292522',

  textPrimary: '#F5F2EE',
  textSecondary: '#B8B0A6',
  textMuted: '#7D766E',
  textOnPrimary: PALETTE.white,
  textOnSecondary: '#121110',
  textOnError: PALETTE.white,

  success: '#86EFAC',
  successLight: '#163322',
  warning: '#FCD34D',
  warningLight: '#382A14',
  error: PALETTE.crimson600,
  errorDark: '#FCA5A5',
  errorLight: '#3A1D1D',
  info: '#38BDF8',

  border: '#34302C',
  divider: '#2A2623',

  statusTodayBg: '#C93B3B',
  statusTodayText: PALETTE.white,
  statusTomorrowBg: '#382A14',
  statusTomorrowText: '#FCD34D',
  statusUpcomingBg: '#2F261A',
  statusUpcomingText: '#E0A44B',
  statusEndedBg: '#292522',
  statusEndedText: '#B8B0A6',
};

const OCEAN_COLORS: ThemeColors = {
  primary: '#1B4965',
  primaryDark: '#13364B',
  primaryLight: '#E1EFF6',

  secondary: '#0E7490',
  secondaryLight: '#E6F0F6',

  accent: '#9A5B0A',
  accentLight: '#F3E8D0',

  medallionBg: '#DFF0F8',
  medallionRing: '#5FA8D3',
  medallionInnerRing: '#89C2E3',
  heroGoldOrnament: 'rgba(225, 239, 246, 0.22)',
  modalBackdrop: 'rgba(15, 23, 42, 0.48)',

  background: '#F2F7FA',
  surface: PALETTE.white,
  surfaceElevated: '#E6F0F6',

  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#7C8FA3',
  textOnPrimary: PALETTE.white,
  textOnSecondary: PALETTE.white,
  textOnError: PALETTE.white,

  success: PALETTE.leaf700,
  successLight: PALETTE.leaf50,
  warning: PALETTE.marigold700,
  warningLight: PALETTE.amber50,
  error: PALETTE.crimson600,
  errorDark: PALETTE.crimson700,
  errorLight: PALETTE.crimson50,
  info: '#0E7490',

  border: '#D3E2EC',
  divider: '#E2EDF4',

  statusTodayBg: '#1B4965',
  statusTodayText: PALETTE.white,
  statusTomorrowBg: '#D8EDF6',
  statusTomorrowText: '#13364B',
  statusUpcomingBg: '#E1EFF6',
  statusUpcomingText: '#1B4965',
  statusEndedBg: '#E8EFF4',
  statusEndedText: '#475569',
};

const TULSI_COLORS: ThemeColors = {
  primary: '#1B5E3F',
  primaryDark: '#13452E',
  primaryLight: '#E3F2EA',

  secondary: '#9A4324',
  secondaryLight: '#F3EAE4',

  accent: '#9A5B0A',
  accentLight: '#F4E8CA',

  medallionBg: '#E1EFE5',
  medallionRing: '#68A382',
  medallionInnerRing: '#8BBCA0',
  heroGoldOrnament: 'rgba(227, 242, 234, 0.22)',
  modalBackdrop: 'rgba(22, 33, 27, 0.48)',

  background: '#F4F8F4',
  surface: PALETTE.white,
  surfaceElevated: '#E8F0E8',

  textPrimary: '#16211B',
  textSecondary: '#4B5950',
  textMuted: '#7B8A80',
  textOnPrimary: PALETTE.white,
  textOnSecondary: PALETTE.white,
  textOnError: PALETTE.white,

  success: PALETTE.leaf700,
  successLight: PALETTE.leaf50,
  warning: PALETTE.marigold700,
  warningLight: PALETTE.amber50,
  error: PALETTE.crimson600,
  errorDark: PALETTE.crimson700,
  errorLight: PALETTE.crimson50,
  info: PALETTE.info600,

  border: '#D4E2D7',
  divider: '#E3EDE5',

  statusTodayBg: '#1B5E3F',
  statusTodayText: PALETTE.white,
  statusTomorrowBg: '#F1E2CC',
  statusTomorrowText: '#5C320D',
  statusUpcomingBg: '#DFEFE5',
  statusUpcomingText: '#13452E',
  statusEndedBg: '#E7EEE9',
  statusEndedText: '#4B5950',
};

export const THEMES: Record<ThemeId, ThemeColors> = {
  crimson: CRIMSON_COLORS,
  paper: PAPER_COLORS,
  dark: DARK_COLORS,
  ocean: OCEAN_COLORS,
  tulsi: TULSI_COLORS,
};

export const COLORS: ThemeColors = THEMES.crimson;

export const SPACING = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const FONT_SIZES = {
  caption: 12,
  body: 14,
  bodyLarge: 16,
  subtitle: 17,
  title: 20,
  heading: 24,
  hero: 32,
} as const;

export const LINE_HEIGHTS = {
  caption: 16,
  body: 20,
  bodyLarge: 24,
  subtitle: 24,
  title: 28,
  heading: 32,
  hero: 40,
} as const;

export const FONT_WEIGHTS = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
};

/**
 * Full typography scale with Devanagari-safe line heights (1.4x-1.5x on body sizes)
 * and readable font weights (400-700, avoiding ultra-thin or extra-black).
 */
export const TYPOGRAPHY = {
  hero: {
    fontSize: FONT_SIZES.hero,
    lineHeight: LINE_HEIGHTS.hero,
    fontWeight: FONT_WEIGHTS.bold,
  },
  heading: {
    fontSize: FONT_SIZES.heading,
    lineHeight: LINE_HEIGHTS.heading,
    fontWeight: FONT_WEIGHTS.bold,
  },
  title: {
    fontSize: FONT_SIZES.title,
    lineHeight: LINE_HEIGHTS.title,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  subtitle: {
    fontSize: FONT_SIZES.subtitle,
    lineHeight: LINE_HEIGHTS.subtitle,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  bodyLarge: {
    fontSize: FONT_SIZES.bodyLarge,
    lineHeight: LINE_HEIGHTS.bodyLarge,
    fontWeight: FONT_WEIGHTS.regular,
  },
  body: {
    fontSize: FONT_SIZES.body,
    lineHeight: LINE_HEIGHTS.body,
    fontWeight: FONT_WEIGHTS.regular,
  },
  caption: {
    fontSize: FONT_SIZES.caption,
    lineHeight: LINE_HEIGHTS.caption,
    fontWeight: FONT_WEIGHTS.medium,
  },
} as const;

export const BORDER_RADIUS = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const BORDER_WIDTH = {
  none: 0,
  hairline: 1,
  medium: 1.5,
  focus: 2,
} as const;

export const SHADOWS = {
  none: {
    shadowColor: PALETTE.charcoal900,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  sm: {
    shadowColor: PALETTE.charcoal900,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: PALETTE.charcoal900,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  lg: {
    shadowColor: PALETTE.charcoal900,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
} as const;

export const ICON_SIZES = {
  xs: 14,
  sm: 18,
  md: 22,
  brand: 24,
  lg: 26,
  xl: 30,
} as const;

export const TOUCH_TARGET = {
  min: 48,
} as const;

export const OPACITY = {
  full: 1,
  loading: 0.85,
  pressed: 0.85,
  skeletonMax: 1,
  skeletonReduced: 0.7,
  disabled: 0.5,
  skeletonMin: 0.45,
} as const;

export const COMPONENT_SIZES = {
  buttonMinHeight: TOUCH_TARGET.min,
  inputMinHeight: TOUCH_TARGET.min,
  checkboxSize: 24,
  ritualCircleSize: 28,
  ritualLineWidth: 2,
  stepCircleSize: 28,
  stepLineThickness: 2,
  statusPillPaddingX: 10,
  statusPillPaddingY: 4,
  badgeContainerSize: 56,
  medallionSize: 56,
  authBadgeSize: 48,
  authCardMaxWidth: 480,
  dayBadgeSize: 48,
  profileAvatarSize: 68,
  tabBarMinHeight: 60,
  progressBarHeight: 8,
  calendarYearMinWidth: 144,
  calendarMonthMinWidth: 180,
  langButtonMinWidth: 120,
  cardTitleMinWidth: 120,
  detailTitleMinWidth: 180,
  halfInputMinWidth: 130,
  roleOptionMinWidth: 120,
  skeletonLineHeight: 12,
  skeletonHeroHeight: 144,
  iconStrokeWidth: 2,
} as const;

export const MOTION = {
  pressDurationMs: 100,
  pressScale: 0.97,
  cardPressScale: 0.985,
  tickDurationMs: 150,
  tickPeakScale: 1.1,
  tickInitialScale: 0.85,
  skeletonDurationMs: 1200,
  scaleReset: 1,
  easeOut: Easing.bezier(0.23, 1, 0.32, 1),
  linear: Easing.linear,
} as const;
