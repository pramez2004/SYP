import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';

export interface RitualStepCardProps {
  stepNumber: number | string;
  title: string;
  description?: string | null;
  isLast?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function RitualStepCard({
  stepNumber,
  title,
  description,
  isLast = false,
  style,
  testID,
}: RitualStepCardProps) {
  const trimmedDescription = description?.trim();

  return (
    <View style={[styles.row, style]} testID={testID}>
      <View style={styles.timelineCol}>
        <View style={styles.circle}>
          <Text maxFontSizeMultiplier={1.3} style={styles.circleText}>
            {stepNumber}
          </Text>
        </View>
        {!isLast ? <View style={styles.line} /> : null}
      </View>

      <View style={[styles.contentCol, !isLast && styles.contentSpacing]}>
        <Text style={styles.title}>{title}</Text>
        {trimmedDescription ? (
          <Text style={styles.description}>{trimmedDescription}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  timelineCol: {
    width: COMPONENT_SIZES.ritualCircleSize,
    alignItems: 'center',
    flexShrink: 0,
  },
  circle: {
    width: COMPONENT_SIZES.ritualCircleSize,
    height: COMPONENT_SIZES.ritualCircleSize,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xxs,
  },
  circleText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textOnPrimary,
  },
  line: {
    flex: 1,
    width: COMPONENT_SIZES.ritualLineWidth,
    backgroundColor: COLORS.border,
    marginTop: SPACING.xs,
    marginBottom: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  contentCol: {
    flex: 1,
    minWidth: 0,
    marginLeft: SPACING.md,
  },
  contentSpacing: {
    paddingBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  description: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
  },
});
