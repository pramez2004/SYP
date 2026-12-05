import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  COMPONENT_SIZES,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AppIcon, AppIconName } from './AppIcon';
import { Button } from './Button';

export interface EmptyStateProps {
  message: string;
  title?: string;
  iconName?: AppIconName;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function EmptyState({
  message,
  title,
  iconName = 'calendar',
  icon,
  actionLabel,
  onAction,
  style,
  testID,
}: EmptyStateProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.container, style]} testID={testID}>
      <View style={styles.iconCircle}>
        {icon ?? (
          <AppIcon
            name={iconName}
            size={ICON_SIZES.lg}
            color={colors.secondary}
          />
        )}
      </View>

      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Text style={styles.message}>{message}</Text>

      {actionLabel && onAction ? (
        <View style={styles.actionWrap}>
          <Button title={actionLabel} onPress={onAction} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.xl,
    },
    iconCircle: {
      width: COMPONENT_SIZES.badgeContainerSize,
      height: COMPONENT_SIZES.badgeContainerSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.md,
    },
    title: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
      textAlign: 'center',
      marginBottom: SPACING.xs,
    },
    message: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    actionWrap: {
      marginTop: SPACING.md,
    },
  });
}
