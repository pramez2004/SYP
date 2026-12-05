import React, { useMemo } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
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
import { useTheme } from '../../context/ThemeContext';
import { AppIcon } from '../ui';
export {
  ChaadBaadBrandHero,
  type ChaadBaadBrandHeroProps,
} from './ChaadBaadBrandHero';

export function getAuthTopPadding(insetTop: number): number {
  return Math.max(insetTop, StatusBar.currentHeight ?? 0) + SPACING.md;
}

interface AuthTopBarProps {
  languageLabel: string;
  languageAccessibilityLabel: string;
  onToggleLanguage: () => void;
  onBack?: () => void;
  backLabel?: string;
}

export function AuthTopBar({
  languageLabel,
  languageAccessibilityLabel,
  onToggleLanguage,
  onBack,
  backLabel,
}: AuthTopBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.topBar}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.controlPressed,
          ]}
        >
          <AppIcon
            name="arrow-left"
            size={ICON_SIZES.sm}
            color={colors.textPrimary}
          />
          {backLabel ? (
            <Text numberOfLines={1} style={styles.backText}>
              {backLabel}
            </Text>
          ) : null}
        </Pressable>
      ) : (
        <View />
      )}

      <Pressable
        onPress={onToggleLanguage}
        accessibilityRole="button"
        accessibilityLabel={languageAccessibilityLabel}
        style={({ pressed }) => [
          styles.langPill,
          pressed && styles.controlPressed,
        ]}
      >
        <AppIcon name="globe" size={ICON_SIZES.sm} color={colors.primary} />
        <Text numberOfLines={1} style={styles.langText}>
          {languageLabel}
        </Text>
      </Pressable>
    </View>
  );
}

interface FeedbackBannerProps {
  message: string;
  variant: 'error' | 'success';
}

export function FeedbackBanner({ message, variant }: FeedbackBannerProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  if (!message) return null;

  const isError = variant === 'error';
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        isError ? styles.errorBanner : styles.successBanner,
      ]}
    >
      <View style={styles.bannerIcon}>
        <AppIcon
          name={isError ? 'alert' : 'check'}
          size={ICON_SIZES.sm}
          color={isError ? colors.errorDark : colors.success}
        />
      </View>
      <Text
        style={[
          styles.bannerText,
          isError ? styles.errorBannerText : styles.successBannerText,
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

interface PasswordToggleProps {
  visible: boolean;
  onToggle: () => void;
  showLabel: string;
  hideLabel: string;
}

export function PasswordToggle({
  visible,
  onToggle,
  showLabel,
  hideLabel,
}: PasswordToggleProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={visible ? hideLabel : showLabel}
      style={({ pressed }) => [
        styles.eyeButton,
        pressed && styles.eyeButtonPressed,
      ]}
    >
      <AppIcon
        name={visible ? 'eye-off' : 'eye'}
        size={ICON_SIZES.sm}
        color={colors.textSecondary}
      />
    </Pressable>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    topBar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
      zIndex: 2,
    },
    backButton: {
      minHeight: TOUCH_TARGET.min,
      minWidth: TOUCH_TARGET.min,
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
      borderRadius: BORDER_RADIUS.full,
    },
    backText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
      flexShrink: 1,
    },
    langPill: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surface,
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      ...SHADOWS.sm,
    },
    langText: {
      ...TYPOGRAPHY.body,
      color: colors.primary,
      fontWeight: FONT_WEIGHTS.semibold,
      flexShrink: 1,
    },
    controlPressed: {
      opacity: OPACITY.pressed,
      backgroundColor: colors.surfaceElevated,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      padding: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      borderLeftWidth: BORDER_WIDTH.focus * 2,
      marginBottom: SPACING.md,
    },
    errorBanner: {
      backgroundColor: colors.errorLight,
      borderLeftColor: colors.error,
    },
    successBanner: {
      backgroundColor: colors.successLight,
      borderLeftColor: colors.success,
    },
    bannerIcon: {
      marginTop: SPACING.xxs,
      flexShrink: 0,
    },
    bannerText: {
      flex: 1,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
    },
    errorBannerText: {
      color: colors.errorDark,
    },
    successBannerText: {
      color: colors.success,
    },
    eyeButton: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
    },
    eyeButtonPressed: {
      backgroundColor: colors.surfaceElevated,
    },
  });
}
