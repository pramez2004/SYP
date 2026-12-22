import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { TrackedCelebration } from '../../types/api';
import { useKathmanduToday } from '../../hooks/useKathmanduToday';
import { computeDaysRemainingFromIso, formatCountdownBadgeLabel } from '../../utils/plannerUtils';

interface PlanTrackActionCardProps {
  trackedMatch?: TrackedCelebration | null;
  onPress: () => void;
}

export function PlanTrackActionCard({
  trackedMatch,
  onPress,
}: PlanTrackActionCardProps) {
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const today = useKathmanduToday();
  const trackedCountdownLabel = trackedMatch
    ? t.planner.trackedBadge.replace(
        '{countdown}',
        formatCountdownBadgeLabel(
          computeDaysRemainingFromIso(trackedMatch.target_date_ad, today) ?? trackedMatch.days_remaining,
          t.planner,
          language,
        ),
      )
    : null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t.planner.detailCtaTitle}. ${t.planner.detailCtaSubtitle}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.iconTile}>
        <AppIcon name="clock" size={ICON_SIZES.md} color={colors.primary} />
      </View>

      <View style={styles.textCol}>
        {trackedCountdownLabel ? (
          <View style={styles.trackedPill}>
            <AppIcon
              name="check-circle"
              size={ICON_SIZES.xs}
              color={colors.success}
            />
            <Text style={styles.trackedPillText}>{trackedCountdownLabel}</Text>
          </View>
        ) : null}
        <Text style={styles.title}>{t.planner.detailCtaTitle}</Text>
        <Text numberOfLines={2} style={styles.subtitle}>
          {t.planner.detailCtaSubtitle}
        </Text>
      </View>

      <AppIcon
        name="chevron-right"
        size={ICON_SIZES.md}
        color={colors.secondary}
      />
    </Pressable>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    card: {
      minHeight: TOUCH_TARGET.min,
      marginBottom: SPACING.md,
      borderRadius: BORDER_RADIUS.lg,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.medallionRing,
      padding: SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      ...SHADOWS.sm,
    },
    cardPressed: {
      opacity: OPACITY.pressed,
      backgroundColor: isDark ? colors.surfaceElevated : colors.medallionBg,
    },
    iconTile: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    textCol: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    trackedPill: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.successLight,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
      borderRadius: BORDER_RADIUS.full,
      marginBottom: 2,
    },
    trackedPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.success,
    },
    title: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.textPrimary : colors.primaryDark,
    },
    subtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
  });
}
