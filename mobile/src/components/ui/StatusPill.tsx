import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';

export type StatusPillVariant = 'today' | 'tomorrow' | 'upcoming' | 'ended';

export interface StatusPillProps {
  label: string;
  variant?: StatusPillVariant;
  daysUntil?: number;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * Derive StatusPill semantic variant from backend `days_until` integer.
 */
export function getStatusPillVariant(daysUntil: number): StatusPillVariant {
  if (daysUntil < 0) return 'ended';
  if (daysUntil === 0) return 'today';
  if (daysUntil === 1) return 'tomorrow';
  return 'upcoming';
}

function getPillStyles(colors: ThemeColors): Record<
  StatusPillVariant,
  { backgroundColor: string; textColor: string }
> {
  return {
    today: {
      backgroundColor: colors.statusTodayBg,
      textColor: colors.statusTodayText,
    },
    tomorrow: {
      backgroundColor: colors.statusTomorrowBg,
      textColor: colors.statusTomorrowText,
    },
    upcoming: {
      backgroundColor: colors.statusUpcomingBg,
      textColor: colors.statusUpcomingText,
    },
    ended: {
      backgroundColor: colors.statusEndedBg,
      textColor: colors.statusEndedText,
    },
  };
}

export function StatusPill({
  label,
  variant,
  daysUntil,
  icon,
  style,
  textStyle,
  testID,
}: StatusPillProps) {
  const { colors } = useTheme();
  const pillStyles = useMemo(() => getPillStyles(colors), [colors]);
  const resolvedVariant =
    variant ?? (typeof daysUntil === 'number' ? getStatusPillVariant(daysUntil) : 'upcoming');
  const palette = pillStyles[resolvedVariant];

  return (
    <View
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[
        styles.pill,
        { backgroundColor: palette.backgroundColor },
        style,
      ]}
    >
      {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.35}
        style={[styles.text, { color: palette.textColor }, textStyle]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 0,
    maxWidth: '100%',
    gap: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: COMPONENT_SIZES.statusPillPaddingX,
    paddingVertical: COMPONENT_SIZES.statusPillPaddingY,
  },
  iconWrap: {
    flexShrink: 0,
  },
  text: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    flexShrink: 1,
  },
});
