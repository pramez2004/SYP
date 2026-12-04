import React, { memo, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  MOTION,
  OPACITY,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
  ThemeColors,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AppIcon } from './AppIcon';
import { useReducedMotion } from './useReducedMotion';

export interface ChecklistRowProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
  badgeLabel: string;
  isEssential?: boolean;
  quantity?: string | null;
  quantityLabel?: string;
  disabled?: boolean;
  isLast?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const ChecklistRow = memo(function ChecklistRow({
  label,
  checked,
  onToggle,
  badgeLabel,
  isEssential = false,
  quantity,
  quantityLabel,
  disabled = false,
  isLast = false,
  style,
  testID,
}: ChecklistRowProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const reduceMotion = useReducedMotion();
  const prevCheckedRef = useRef(checked);
  const boxScale = useRef(new Animated.Value(MOTION.scaleReset)).current;
  const checkOpacity = useRef(
    new Animated.Value(checked ? OPACITY.full : 0),
  ).current;

  useEffect(() => {
    const wasChecked = prevCheckedRef.current;
    prevCheckedRef.current = checked;

    if (reduceMotion) {
      boxScale.setValue(MOTION.scaleReset);
      checkOpacity.setValue(checked ? OPACITY.full : 0);
      return;
    }

    if (checked && !wasChecked) {
      boxScale.setValue(MOTION.tickInitialScale);
      Animated.parallel([
        Animated.sequence([
          Animated.timing(boxScale, {
            toValue: MOTION.tickPeakScale,
            duration: MOTION.tickDurationMs,
            easing: MOTION.easeOut,
            useNativeDriver: true,
          }),
          Animated.timing(boxScale, {
            toValue: MOTION.scaleReset,
            duration: MOTION.pressDurationMs,
            easing: MOTION.easeOut,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(checkOpacity, {
          toValue: OPACITY.full,
          duration: MOTION.tickDurationMs,
          easing: MOTION.easeOut,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (!checked && wasChecked) {
      Animated.timing(checkOpacity, {
        toValue: 0,
        duration: MOTION.pressDurationMs,
        easing: MOTION.easeOut,
        useNativeDriver: true,
      }).start();
    }
  }, [boxScale, checkOpacity, checked, reduceMotion]);

  const trimmedQty = quantity?.trim();
  const formattedQty = trimmedQty
    ? quantityLabel
      ? `${quantityLabel}: ${trimmedQty}`
      : trimmedQty
    : undefined;

  const accessibilityLabel = formattedQty
    ? `${label}, ${badgeLabel}, ${formattedQty}`
    : `${label}, ${badgeLabel}`;

  return (
    <Pressable
      onPress={onToggle}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        !isLast && styles.divider,
        pressed && !disabled && styles.rowPressed,
        disabled && styles.rowDisabled,
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.checkbox,
          checked ? styles.checkboxChecked : styles.checkboxUnchecked,
          { transform: [{ scale: boxScale }] },
        ]}
      >
        <Animated.View style={{ opacity: checkOpacity }}>
          <AppIcon
            name="check"
            size={ICON_SIZES.xs}
            color={colors.textOnPrimary}
          />
        </Animated.View>
      </Animated.View>

      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={[styles.label, checked && styles.labelChecked]}>
            {label}
          </Text>
          <View
            style={[
              styles.chip,
              isEssential ? styles.essentialChip : styles.optionalChip,
            ]}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
              style={[
                styles.chipText,
                isEssential
                  ? styles.essentialChipText
                  : styles.optionalChipText,
              ]}
            >
              {badgeLabel}
            </Text>
          </View>
        </View>

        {formattedQty ? (
          <Text style={styles.quantity}>{formattedQty}</Text>
        ) : null}
      </View>
    </Pressable>
  );
});

function createStyles(colors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    row: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingVertical: SPACING.sm,
      paddingHorizontal: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
    },
    divider: {
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
    },
    rowPressed: {
      backgroundColor: colors.surfaceElevated,
    },
    rowDisabled: {
      opacity: OPACITY.disabled,
    },
    checkbox: {
      width: COMPONENT_SIZES.checkboxSize,
      height: COMPONENT_SIZES.checkboxSize,
      borderRadius: BORDER_RADIUS.xs,
      borderWidth: BORDER_WIDTH.focus,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: SPACING.md,
      marginTop: SPACING.xxs,
      flexShrink: 0,
    },
    checkboxUnchecked: {
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    checkboxChecked: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    content: {
      flex: 1,
      minWidth: 0,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    label: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
      flexShrink: 1,
    },
    labelChecked: {
      textDecorationLine: 'line-through',
      color: colors.textMuted,
    },
    chip: {
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      flexShrink: 0,
    },
    essentialChip: {
      backgroundColor: colors.primaryLight,
    },
    optionalChip: {
      backgroundColor: colors.surfaceElevated,
    },
    chipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    essentialChipText: {
      color: isDark ? colors.textPrimary : colors.primaryDark,
    },
    optionalChipText: {
      color: colors.textSecondary,
    },
    quantity: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
  });
}
