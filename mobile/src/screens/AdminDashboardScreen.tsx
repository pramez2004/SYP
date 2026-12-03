import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ALL_ORDER_STATUS_FILTERS,
  getOrderStatusStyle,
} from '../components/orders/OrderCards';
import {
  AppIcon,
  Card,
  EmptyState,
  ErrorState,
  SectionHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { getAdminSummary } from '../services/adminService';
import { AdminSummaryResponse, OrderStatus } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR } from '../utils/marketplaceUtils';

export default function AdminDashboardScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const [summary, setSummary] = useState<AdminSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadSummary = useCallback(async () => {
    setErrorMessage('');
    try {
      const data = await getAdminSummary();
      setSummary(data);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadSummary();
    const unsubscribe = navigation.addListener('focus', () => {
      loadSummary();
    });
    return unsubscribe;
  }, [loadSummary, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    loadSummary();
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  if (errorMessage || !summary) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={loadSummary}
          retrying={refreshing}
        />
      </View>
    );
  }

  const usersSubtitle = t.admin.usersBreakdown
    .replace('{customers}', String(summary.users.customers))
    .replace('{sellers}', String(summary.users.sellers))
    .replace('{admins}', String(summary.users.admins));

  const shopsSubtitle = t.admin.shopsBreakdown
    .replace('{verified}', String(summary.shops.verified))
    .replace('{pending}', String(summary.shops.pending_verification));

  const festivalsSubtitle = t.admin.festivalsBreakdown.replace(
    '{upcoming}',
    String(summary.festivals.upcoming),
  );

  const productsSubtitle = t.admin.productsBreakdown
    .replace('{available}', String(summary.products.available))
    .replace('{out}', String(summary.products.out_of_stock));

  const commissionRange = `${formatCurrencyNPR(
    summary.orders.estimated_commission_5pct,
    t.marketplace.currencyPrefix,
  )} – ${formatCurrencyNPR(
    summary.orders.estimated_commission_10pct,
    t.marketplace.currencyPrefix,
  )}`;

  const statusKeys = ALL_ORDER_STATUS_FILTERS.filter(
    (s): s is OrderStatus => s !== null,
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Responsive 2-Column KPI Grid */}
      <View style={styles.kpiGrid}>
        <Card variant="default" padding="md" style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="users" size={ICON_SIZES.sm} color={COLORS.secondary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiUsers}</Text>
          </View>
          <Text style={styles.kpiValue}>{summary.users.total}</Text>
          <Text style={styles.kpiMeta}>{usersSubtitle}</Text>
        </Card>

        <Card
          variant="default"
          padding="md"
          onPress={() => navigation.navigate('AdminShops')}
          accessibilityLabel={`${t.admin.kpiShops}: ${summary.shops.total}, ${shopsSubtitle}`}
          style={[
            styles.kpiCard,
            summary.shops.pending_verification > 0 && styles.pendingHighlightCard,
          ]}
        >
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="storefront" size={ICON_SIZES.sm} color={COLORS.primary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiShops}</Text>
            <AppIcon name="chevron-right" size={ICON_SIZES.xs} color={COLORS.primaryDark} />
          </View>
          <Text style={[styles.kpiValue, styles.kpiValueAccent]}>
            {summary.shops.total}
          </Text>
          <Text style={styles.kpiMeta}>{shopsSubtitle}</Text>
        </Card>

        <Card variant="default" padding="md" style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="calendar" size={ICON_SIZES.sm} color={COLORS.secondary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiFestivals}</Text>
          </View>
          <Text style={styles.kpiValue}>{summary.festivals.total}</Text>
          <Text style={styles.kpiMeta}>{festivalsSubtitle}</Text>
        </Card>

        <Card variant="default" padding="md" style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="package" size={ICON_SIZES.sm} color={COLORS.secondary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiProducts}</Text>
          </View>
          <Text style={styles.kpiValue}>{summary.products.total}</Text>
          <Text style={styles.kpiMeta}>{productsSubtitle}</Text>
        </Card>
      </View>

      {/* Orders & COD Revenue Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.admin.ordersRevenueTitle}
          icon={<AppIcon name="receipt" size={ICON_SIZES.md} color={COLORS.secondary} />}
        />

        <View style={styles.metricRow}>
          <Text style={styles.metricLabel}>{t.admin.totalOrders}</Text>
          <Text style={styles.metricValue}>{summary.orders.total}</Text>
        </View>

        <View style={styles.metricRow}>
          <Text style={styles.metricLabel}>{t.admin.deliveredRevenue}</Text>
          <Text style={[styles.metricValue, styles.revenueText]}>
            {formatCurrencyNPR(
              summary.orders.delivered_revenue,
              t.marketplace.currencyPrefix,
            )}
          </Text>
        </View>

        <View style={[styles.metricRow, styles.metricRowLast]}>
          <Text style={styles.metricLabel}>{t.admin.estimatedCommission}</Text>
          <Text style={styles.metricValue}>{commissionRange}</Text>
        </View>

        <View style={styles.statusChipsWrap}>
          {statusKeys.map((statusKey) => {
            const palette = getOrderStatusStyle(statusKey);
            const count = summary.orders.by_status[statusKey] ?? 0;
            return (
              <View
                key={statusKey}
                style={[styles.statusChip, { backgroundColor: palette.bg }]}
              >
                <Text style={[styles.statusChipText, { color: palette.fg }]}>
                  {t.orders.statuses[statusKey]}: {count}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>

      {/* Top Shops Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.admin.topShopsTitle}
          icon={<AppIcon name="star" size={ICON_SIZES.md} color={COLORS.secondary} />}
        />

        {summary.top_shops.length === 0 ? (
          <EmptyState
            iconName="storefront"
            message={t.admin.noDeliveredOrders}
            style={styles.inlineEmptyState}
          />
        ) : (
          summary.top_shops.map((shop, idx) => (
            <View
              key={shop.shop_id}
              style={[
                styles.topShopRow,
                idx < summary.top_shops.length - 1 && styles.topShopDivider,
              ]}
            >
              <View style={styles.rankBadge}>
                <Text style={styles.rankText}>#{idx + 1}</Text>
              </View>
              <View style={styles.topShopInfo}>
                <Text numberOfLines={1} style={styles.topShopName}>
                  {shop.shop_name}
                </Text>
                <Text numberOfLines={1} style={styles.topShopMeta}>
                  {shop.city} ·{' '}
                  {t.admin.deliveredOrdersCount.replace(
                    '{count}',
                    String(shop.delivered_orders),
                  )}
                </Text>
              </View>
              <Text style={styles.topShopRevenue}>
                {formatCurrencyNPR(
                  shop.delivered_revenue,
                  t.marketplace.currencyPrefix,
                )}
              </Text>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  skeletonWrap: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  content: {
    padding: SPACING.md,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  kpiCard: {
    flexGrow: 1,
    flexBasis: COMPONENT_SIZES.halfInputMinWidth,
    minWidth: COMPONENT_SIZES.halfInputMinWidth,
  },
  pendingHighlightCard: {
    borderColor: COLORS.primary,
    borderWidth: BORDER_WIDTH.medium,
  },
  kpiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  kpiTitle: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textSecondary,
  },
  kpiValue: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textPrimary,
  },
  kpiValueAccent: {
    color: COLORS.primary,
  },
  kpiMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: SPACING.xxs,
  },
  sectionCard: {
    marginBottom: SPACING.md,
  },
  metricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: BORDER_WIDTH.hairline,
    borderBottomColor: COLORS.divider,
  },
  metricRowLast: {
    borderBottomWidth: BORDER_WIDTH.none,
  },
  metricLabel: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  metricValue: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  revenueText: {
    color: COLORS.success,
    fontWeight: FONT_WEIGHTS.bold,
  },
  statusChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  statusChip: {
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  statusChipText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  inlineEmptyState: {
    paddingVertical: SPACING.md,
  },
  topShopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  topShopDivider: {
    borderBottomWidth: BORDER_WIDTH.hairline,
    borderBottomColor: COLORS.divider,
  },
  rankBadge: {
    width: COMPONENT_SIZES.ritualCircleSize,
    height: COMPONENT_SIZES.ritualCircleSize,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rankText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primaryDark,
  },
  topShopInfo: {
    flex: 1,
    minWidth: 0,
  },
  topShopName: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  topShopMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  topShopRevenue: {
    ...TYPOGRAPHY.subtitle,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
    flexShrink: 0,
  },
});
