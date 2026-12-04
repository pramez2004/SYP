import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { SPACING, ThemeColors, TYPOGRAPHY } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
}

export function SectionHeader({
  title,
  subtitle,
  icon,
  action,
  style,
  titleStyle,
}: SectionHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.container, style]}>
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
          <Text accessibilityRole="header" style={[styles.title, titleStyle]}>
            {title}
          </Text>
        </View>
        {action ? <View style={styles.actionWrap}>{action}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      marginBottom: SPACING.md,
    },
    topRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    titleRow: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    iconWrap: {
      flexShrink: 0,
    },
    title: {
      ...TYPOGRAPHY.title,
      color: colors.secondary,
      flexShrink: 1,
    },
    actionWrap: {
      flexShrink: 0,
    },
    subtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
  });
}
