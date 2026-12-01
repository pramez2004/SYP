import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  COLORS,
  COMPONENT_SIZES,
  ICON_SIZES,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';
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
  return (
    <View style={[styles.container, style]} testID={testID}>
      <View style={styles.iconCircle}>
        {icon ?? (
          <AppIcon
            name={iconName}
            size={ICON_SIZES.lg}
            color={COLORS.secondary}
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

const styles = StyleSheet.create({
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
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: SPACING.xs,
  },
  message: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  actionWrap: {
    marginTop: SPACING.md,
  },
});
