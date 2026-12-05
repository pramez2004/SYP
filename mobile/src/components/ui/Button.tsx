import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  MOTION,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from './useReducedMotion';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'destructiveOutline';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

function getVariantStyles(colors: ThemeColors): Record<
  ButtonVariant,
  {
    container: ViewStyle;
    pressed: ViewStyle;
    text: TextStyle;
    spinnerColor: string;
  }
> {
  return {
    primary: {
      container: {
        backgroundColor: colors.primary,
        borderWidth: BORDER_WIDTH.none,
        ...SHADOWS.sm,
      },
      pressed: {
        backgroundColor: colors.primaryDark,
      },
      text: {
        color: colors.textOnPrimary,
      },
      spinnerColor: colors.textOnPrimary,
    },
    secondary: {
      container: {
        backgroundColor: colors.surface,
        borderWidth: BORDER_WIDTH.medium,
        borderColor: colors.secondary,
      },
      pressed: {
        backgroundColor: colors.surfaceElevated,
      },
      text: {
        color: colors.secondary,
      },
      spinnerColor: colors.secondary,
    },
    ghost: {
      container: {
        backgroundColor: 'transparent',
        borderWidth: BORDER_WIDTH.none,
      },
      pressed: {
        backgroundColor: colors.surfaceElevated,
      },
      text: {
        color: colors.primary,
      },
      spinnerColor: colors.primary,
    },
    destructive: {
      container: {
        backgroundColor: colors.error,
        borderWidth: BORDER_WIDTH.none,
        ...SHADOWS.sm,
      },
      pressed: {
        backgroundColor: colors.errorDark,
      },
      text: {
        color: colors.textOnError,
      },
      spinnerColor: colors.textOnError,
    },
    destructiveOutline: {
      container: {
        backgroundColor: colors.surface,
        borderWidth: BORDER_WIDTH.medium,
        borderColor: colors.errorDark,
      },
      pressed: {
        backgroundColor: colors.errorLight,
      },
      text: {
        color: colors.errorDark,
      },
      spinnerColor: colors.errorDark,
    },
  };
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  icon,
  fullWidth = false,
  style,
  textStyle,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();
  const variantStyles = useMemo(() => getVariantStyles(colors), [colors]);
  const reduceMotion = useReducedMotion();
  const scaleAnim = useRef(new Animated.Value(MOTION.scaleReset)).current;
  const [isPressed, setIsPressed] = useState(false);

  const isInteractiveDisabled = disabled || loading;
  const variantToken = variantStyles[variant];

  const handlePressIn = () => {
    if (isInteractiveDisabled) return;
    setIsPressed(true);
    if (!reduceMotion) {
      Animated.timing(scaleAnim, {
        toValue: MOTION.pressScale,
        duration: MOTION.pressDurationMs,
        easing: MOTION.easeOut,
        useNativeDriver: true,
      }).start();
    }
  };

  const handlePressOut = () => {
    setIsPressed(false);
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
      style={[
        fullWidth && styles.fullWidth,
        { transform: [{ scale: reduceMotion ? MOTION.scaleReset : scaleAnim }] },
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={isInteractiveDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: isInteractiveDisabled, busy: loading }}
        testID={testID}
        style={[
          styles.base,
          variantToken.container,
          isPressed && !isInteractiveDisabled && variantToken.pressed,
          disabled && styles.disabled,
          loading && styles.loading,
          fullWidth && styles.fullWidth,
          style,
        ]}
      >
        {loading ? (
          <View style={styles.spinnerWrap}>
            <ActivityIndicator size="small" color={variantToken.spinnerColor} />
          </View>
        ) : (
          <View style={styles.contentRow}>
            {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
            <Text style={[styles.label, variantToken.text, textStyle]}>{title}</Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: COMPONENT_SIZES.buttonMinHeight,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  iconWrap: {
    flexShrink: 0,
  },
  spinnerWrap: {
    minHeight: TYPOGRAPHY.bodyLarge.lineHeight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    ...TYPOGRAPHY.bodyLarge,
    fontWeight: FONT_WEIGHTS.semibold,
    textAlign: 'center',
    flexShrink: 1,
  },
  disabled: {
    opacity: OPACITY.disabled,
  },
  loading: {
    opacity: OPACITY.loading,
  },
});
