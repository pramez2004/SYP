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
  sindoor600: '#C5451A',
  sindoor700: '#9E3614',
  sindoor50: '#FCEEE8',
  brass800: '#7A3B1E',
  marigold700: '#B45309',
  marigold800: '#92400E',
  marigold100: '#FFF3D6',
  cotton50: '#FFFAF6',
  cotton100: '#FFF5EE',
  white: '#FFFFFF',
  stone900: '#1C1917',
  stone600: '#57534E',
  stone400: '#A8A29E',
  stone100: '#F5F5F4',
  sand300: '#E7DDD5',
  sand200: '#F0E6DE',
  leaf700: '#15803D',
  leaf50: '#DCFCE7',
  crimson600: '#DC2626',
  crimson700: '#B91C1C',
  crimson50: '#FEE2E2',
  amber50: '#FEF3C7',
  info600: '#0E7490',
} as const;

export const COLORS = {
  // Primary — warm sindoor vermilion
  primary: PALETTE.sindoor600,
  primaryDark: PALETTE.sindoor700,
  primaryLight: PALETTE.sindoor50,

  // Secondary — warm brass / earth
  secondary: PALETTE.brass800,
  secondaryLight: PALETTE.cotton100,

  // Accent — marigold (WCAG AA compliant on white)
  accent: PALETTE.marigold700,
  accentLight: PALETTE.marigold100,

  // Surfaces — unbleached cotton & crisp paper
  background: PALETTE.cotton50,
  surface: PALETTE.white,
  surfaceElevated: PALETTE.cotton100,

  // Text
  textPrimary: PALETTE.stone900,
  textSecondary: PALETTE.stone600,
  textMuted: PALETTE.stone400,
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
  border: PALETTE.sand300,
  divider: PALETTE.sand200,

  // Festival status pills
  statusTodayBg: PALETTE.sindoor600,
  statusTodayText: PALETTE.white,
  statusTomorrowBg: PALETTE.marigold100,
  statusTomorrowText: PALETTE.marigold800,
  statusUpcomingBg: PALETTE.cotton100,
  statusUpcomingText: PALETTE.brass800,
  statusEndedBg: PALETTE.stone100,
  statusEndedText: PALETTE.stone600,
} as const;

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
    shadowColor: PALETTE.stone900,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  sm: {
    shadowColor: PALETTE.stone900,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: PALETTE.stone900,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  lg: {
    shadowColor: PALETTE.stone900,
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
