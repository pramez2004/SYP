import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  OPACITY,
  SHADOWS,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useProfileDrawer } from '../../context/ProfileDrawerContext';
import { useTheme } from '../../context/ThemeContext';

const OUTER_RING_SIZE = 42;
const INNER_BADGE_SIZE = 38;
const RING_PADDING = 2;

export function getUserInitials(
  firstName?: string,
  lastName?: string,
  username?: string,
): string {
  const first = firstName?.trim();
  const last = lastName?.trim();
  const handle = username?.trim();

  if (first && last) {
    const a = Array.from(first)[0] || '';
    const b = Array.from(last)[0] || '';
    return `${a}${b}`.toUpperCase();
  }
  const source = first || handle || 'U';
  return (Array.from(source)[0] || 'U').toUpperCase();
}

export function ProfileAvatarButton() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { openProfileDrawer } = useProfileDrawer();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const initials = getUserInitials(
    user?.first_name,
    user?.last_name,
    user?.username,
  );

  return (
    <Pressable
      onPress={openProfileDrawer}
      accessibilityRole="button"
      accessibilityLabel={t.profile.openProfileMenu}
      style={({ pressed }) => [
        styles.touchTarget,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.outerRing}>
        <View style={styles.innerCircle}>
          <Text maxFontSizeMultiplier={1.2} style={styles.initialsText}>
            {initials}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    touchTarget: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: OPACITY.pressed,
    },
    outerRing: {
      width: OUTER_RING_SIZE,
      height: OUTER_RING_SIZE,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: RING_PADDING,
      alignItems: 'center',
      justifyContent: 'center',
      ...SHADOWS.sm,
    },
    innerCircle: {
      width: INNER_BADGE_SIZE,
      height: INNER_BADGE_SIZE,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: isDark ? colors.primaryDark : colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    initialsText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnPrimary,
    },
  });
}
