import React, { useRef, useState } from 'react';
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
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  MOTION,
  OPACITY,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';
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

const VARIANT_STYLES: Record<
  ButtonVariant,
  {
    container: ViewStyle;
    pressed: ViewStyle;
    text: TextStyle;
    spinnerColor: string;
  }
> = {
  primary: {
    container: {
      backgroundColor: COLORS.primary,
      borderWidth: BORDER_WIDTH.none,
      ...SHADOWS.sm,
    },
    pressed: {
      backgroundColor: COLORS.primaryDark,
    },
    text: {
      color: COLORS.textOnPrimary,
    },
    spinnerColor: COLORS.textOnPrimary,
  },
  secondary: {
    container: {
      backgroundColor: COLORS.surface,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: COLORS.secondary,
    },
    pressed: {
      backgroundColor: COLORS.surfaceElevated,
    },
    text: {
      color: COLORS.secondary,
    },
    spinnerColor: COLORS.secondary,
  },
  ghost: {
    container: {
      backgroundColor: 'transparent',
      borderWidth: BORDER_WIDTH.none,
    },
    pressed: {
      backgroundColor: COLORS.surfaceElevated,
    },
    text: {
      color: COLORS.primary,
    },
    spinnerColor: COLORS.primary,
  },
  destructive: {
    container: {
      backgroundColor: COLORS.error,
      borderWidth: BORDER_WIDTH.none,
      ...SHADOWS.sm,
    },
    pressed: {
      backgroundColor: COLORS.errorDark,
    },
    text: {
      color: COLORS.textOnError,
    },
    spinnerColor: COLORS.textOnError,
  },
  destructiveOutline: {
    container: {
      backgroundColor: COLORS.surface,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: COLORS.error,
    },
    pressed: {
      backgroundColor: COLORS.errorLight,
    },
    text: {
      color: COLORS.errorDark,
    },
    spinnerColor: COLORS.errorDark,
  },
};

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
  const reduceMotion = useReducedMotion();
  const scaleAnim = useRef(new Animated.Value(MOTION.scaleReset)).current;
  const [isPressed, setIsPressed] = useState(false);

  const isInteractiveDisabled = disabled || loading;
  const variantToken = VARIANT_STYLES[variant];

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
