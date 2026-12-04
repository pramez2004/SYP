import React, { useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  MOTION,
  SHADOWS,
  SPACING,
  ThemeColors,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from './useReducedMotion';

export type CardVariant = 'default' | 'elevated' | 'outlined';

export interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  padding?: keyof typeof SPACING;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

function getVariantStyles(colors: ThemeColors): Record<CardVariant, ViewStyle> {
  return {
    default: {
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.divider,
      ...SHADOWS.md,
    },
    elevated: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      ...SHADOWS.sm,
    },
    outlined: {
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      ...SHADOWS.none,
    },
  };
}

export function Card({
  children,
  variant = 'default',
  padding = 'lg',
  onPress,
  disabled = false,
  style,
  pressedStyle,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: CardProps) {
  const { colors } = useTheme();
  const variantStyles = useMemo(() => getVariantStyles(colors), [colors]);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReducedMotion();
  const scaleAnim = useRef(new Animated.Value(MOTION.scaleReset)).current;
  const [pressed, setPressed] = useState(false);

  const paddingStyle: ViewStyle = { padding: SPACING[padding] };

  if (!onPress) {
    return (
      <View
        style={[styles.base, variantStyles[variant], paddingStyle, style]}
        testID={testID}
      >
        {children}
      </View>
    );
  }

  const handlePressIn = () => {
    if (disabled) return;
    setPressed(true);
    if (!reduceMotion) {
      Animated.timing(scaleAnim, {
        toValue: MOTION.cardPressScale,
        duration: MOTION.pressDurationMs,
        easing: MOTION.easeOut,
        useNativeDriver: true,
      }).start();
    }
  };

  const handlePressOut = () => {
    setPressed(false);
    if (!reduceMotion) {
      Animated.timing(scaleAnim, {
        toValue: MOTION.scaleReset,
        duration: MOTION.pressDurationMs,
        easing: MOTION.easeOut,
        useNativeDriver: true,
      }).start();
    }
  };

  return (
    <Animated.View
      style={{
        transform: [{ scale: reduceMotion ? MOTION.scaleReset : scaleAnim }],
      }}
    >
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        testID={testID}
        style={[
          styles.base,
          variantStyles[variant],
          paddingStyle,
          style,
          pressed && (pressedStyle ?? styles.pressed),
        ]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    base: {
      borderRadius: BORDER_RADIUS.lg,
    },
    pressed: {
      backgroundColor: colors.surfaceElevated,
    },
  });
}
