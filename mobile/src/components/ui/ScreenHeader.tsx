import React, { useMemo } from 'react';
import {
  StatusBar,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, TYPOGRAPHY } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';

export interface ScreenHeaderProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  rightAccessory?: React.ReactNode;
  includeTopInset?: boolean;
  style?: StyleProp<ViewStyle>;
  eyebrowStyle?: StyleProp<TextStyle>;
  titleStyle?: StyleProp<TextStyle>;
}

export function ScreenHeader({
  title,
  eyebrow,
  subtitle,
  rightAccessory,
  includeTopInset = true,
  style,
  eyebrowStyle,
  titleStyle,
}: ScreenHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const topPadding = includeTopInset
    ? Math.max(insets.top, StatusBar.currentHeight ?? 0, SPACING.md) + SPACING.md
    : SPACING.md;

  return (
    <View style={[styles.container, { paddingTop: topPadding }, style]}>
      <View style={styles.row}>
        <View style={styles.textColumn}>
          {eyebrow ? (
            <Text
              numberOfLines={2}
              ellipsizeMode="tail"
              style={[styles.eyebrow, eyebrowStyle]}
            >
              {eyebrow}
            </Text>
          ) : null}
          <Text accessibilityRole="header" style={[styles.title, titleStyle]}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {rightAccessory ? (
          <View style={styles.rightAccessory}>{rightAccessory}</View>
        ) : null}
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.md,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: SPACING.md,
    },
    textColumn: {
      flex: 1,
      minWidth: 0,
    },
    eyebrow: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginBottom: SPACING.xxs,
    },
    title: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
    },
    subtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
    rightAccessory: {
      flexShrink: 0,
    },
  });
}
