import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { Button } from './Button';

interface PaginationFooterProps {
  list: {
    items: unknown[];
    hasMore: boolean;
    loadingMore: boolean;
    loading: boolean;
    initialError?: unknown;
    refreshing: boolean;
    count?: number;
    incrementalError?: unknown;
    refreshError?: unknown;
    loadMore: () => unknown;
    refresh: () => unknown;
  };
  section?: string;
  compact?: boolean;
}

export default function PaginationFooter({ list, section, compact }: PaginationFooterProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const initial = compact && !!list.initialError;
  const loading = list.loadingMore
    || (compact && (list.loading || (list.refreshing && list.items.length === 0)));
  const failed = initial || !!list.incrementalError || !!list.refreshError;
  if (list.count === undefined && !initial && !loading) return null;
  const title = failed ? t.common.retry : t.common.loadMore;
  const busyLabel = loading ? (list.loadingMore ? t.common.loadingMore : t.common.loading) : title;
  const onPress = initial || list.refreshError ? list.refresh : list.loadMore;
  const showButton = list.hasMore || failed || loading;
  if (!showButton && (compact || list.items.length === 0)) return null;

  return (
    <View style={styles.footer}>
      {failed ? (
        <Text accessibilityLiveRegion="polite" style={[styles.message, { color: colors.textPrimary }]}>
          {initial || list.refreshError ? t.common.loadFailed : t.common.loadMoreFailed}
        </Text>
      ) : null}
      {showButton ? (
        <Button
          title={title}
          accessibilityLabel={section ? `${busyLabel}, ${section}` : busyLabel}
          loading={loading}
          disabled={list.refreshing}
          variant="secondary"
          onPress={() => { void onPress(); }}
        />
      ) : (
        <Text style={[styles.message, { color: colors.textSecondary }]}>{t.common.endOfResults}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
});
