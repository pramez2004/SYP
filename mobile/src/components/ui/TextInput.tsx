import React, { ComponentRef, forwardRef, useMemo, useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  TextInputProps as RNTextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AppIcon } from './AppIcon';

export interface TextInputProps extends Omit<RNTextInputProps, 'style'> {
  label: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  leftAccessory?: React.ReactNode;
  rightAccessory?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(
  function TextInput(
    {
      label,
      error,
      helperText,
      required = false,
      disabled = false,
      leftAccessory,
      rightAccessory,
      containerStyle,
      inputStyle,
      onFocus,
      onBlur,
      editable,
      accessibilityLabel,
      ...rest
    },
    ref,
  ) {
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [focused, setFocused] = useState(false);

    const isDisabled = disabled || editable === false;
    const hasError = Boolean(error && error.trim().length > 0);

    const borderStyle = hasError
      ? styles.inputBoxError
      : focused && !isDisabled
        ? styles.inputBoxFocused
        : styles.inputBoxDefault;

    return (
      <View style={[styles.container, containerStyle]}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>
            {label}
            {required ? <Text style={styles.requiredMark}> *</Text> : null}
          </Text>
        </View>

        <View
          style={[
            styles.inputBox,
            borderStyle,
            isDisabled && styles.inputBoxDisabled,
          ]}
        >
          {leftAccessory ? (
            <View style={styles.leftAccessory}>{leftAccessory}</View>
          ) : null}
          <RNTextInput
            ref={ref}
            style={[styles.input, inputStyle]}
            placeholderTextColor={colors.textMuted}
            editable={!isDisabled}
            accessibilityLabel={accessibilityLabel ?? label}
            accessibilityState={{ disabled: isDisabled }}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
            {...rest}
          />
          {rightAccessory ? (
            <View style={styles.rightAccessory}>{rightAccessory}</View>
          ) : null}
        </View>

        {hasError ? (
          <View style={styles.feedbackRow} accessibilityLiveRegion="polite">
            <AppIcon name="alert" size={ICON_SIZES.xs} color={colors.errorDark} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : helperText ? (
          <Text style={styles.helperText}>{helperText}</Text>
        ) : null}
      </View>
    );
  },
);

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      marginBottom: SPACING.md,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: SPACING.xs,
    },
    label: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
    },
    requiredMark: {
      color: colors.primary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    inputBox: {
      minHeight: COMPONENT_SIZES.inputMinHeight,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surface,
    },
    inputBoxDefault: {
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
    },
    inputBoxFocused: {
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
      paddingHorizontal: SPACING.md - BORDER_WIDTH.hairline,
    },
    inputBoxError: {
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.errorDark,
      paddingHorizontal: SPACING.md - BORDER_WIDTH.hairline,
    },
    inputBoxDisabled: {
      backgroundColor: colors.surfaceElevated,
      opacity: OPACITY.disabled,
    },
    input: {
      flex: 1,
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textPrimary,
      paddingVertical: SPACING.sm,
      minHeight: COMPONENT_SIZES.inputMinHeight - BORDER_WIDTH.focus * 2,
    },
    leftAccessory: {
      marginRight: SPACING.sm,
      flexShrink: 0,
      justifyContent: 'center',
    },
    rightAccessory: {
      marginLeft: SPACING.sm,
      flexShrink: 0,
    },
    feedbackRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.xs,
    },
    errorText: {
      flex: 1,
      ...TYPOGRAPHY.caption,
      color: colors.errorDark,
    },
    helperText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
  });
}
