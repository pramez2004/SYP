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
import { AppIcon } from './AppIcon';
import { Button } from './Button';

export interface ErrorStateProps {
  message: string;
  retryLabel: string;
  onRetry: () => void;
  title?: string;
  retrying?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function ErrorState({
  message,
  retryLabel,
  onRetry,
  title,
  retrying = false,
  style,
  testID,
}: ErrorStateProps) {
  return (
    <View
      style={[styles.container, style]}
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <View style={styles.iconCircle}>
        <AppIcon name="alert" size={ICON_SIZES.lg} color={COLORS.error} />
      </View>

      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Text style={styles.message}>{message}</Text>

      <View style={styles.actionWrap}>
        <Button
          title={retryLabel}
          onPress={onRetry}
          variant="primary"
          loading={retrying}
        />
      </View>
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
    backgroundColor: COLORS.errorLight,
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
    ...TYPOGRAPHY.bodyLarge,
    color: COLORS.error,
    textAlign: 'center',
  },
  actionWrap: {
    marginTop: SPACING.md,
  },
});
