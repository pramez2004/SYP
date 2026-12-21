import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import { getAdminSummary } from '../services/adminService';
import { AdminSummaryResponse, OrderStatus } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR } from '../utils/marketplaceUtils';

export default function AdminDashboardScreen(props: any) {
  const { authSession } = useAuth();
  return <AdminDashboardContent key={authSession} {...props} />;
}

function AdminDashboardContent({ navigation }: any) {
  const { authSession } = useAuth();
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [summary, setSummary] = useState<AdminSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadSummary = useCallback(async () => {
    if (!isAuthSessionCurrent(authSession)) return;
    setErrorMessage('');
    try {
      const data = await getAdminSummary();
      if (isAuthSessionCurrent(authSession)) setSummary(data);
    } catch (error) {
      if (!isAuthSessionCurrent(authSession)) return;
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authSession, t.common.loadFailed, t.common.networkError]);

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

  const formatCount = (count: number) => language === 'ne' ? toNepaliDigits(count) : String(count);
  const roleCounts = [
    [t.auth.customer, summary.users.customers],
    [t.auth.seller, summary.users.sellers],
    [t.admin.deliveryRider, summary.users.riders],
    [t.auth.pandit, summary.users.pandits],
    [t.admin.administrator, summary.users.admins],
  ] as const;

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
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Responsive 2-Column KPI Grid */}
      <View style={styles.kpiGrid}>
        <Card variant="default" padding="md" style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="users" size={ICON_SIZES.sm} color={colors.secondary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiUsers}</Text>
          </View>
          <Text style={styles.kpiValue}>{formatCount(summary.users.total)}</Text>
          {roleCounts.map(([label, count]) => (
            <Text key={label} style={styles.kpiMeta}>
              {label}: {count == null ? t.pandits.unavailableValue : formatCount(count)}
            </Text>
          ))}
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
            <AppIcon name="storefront" size={ICON_SIZES.sm} color={colors.primary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiShops}</Text>
            <AppIcon
              name="chevron-right"
              size={ICON_SIZES.xs}
              color={isDark ? colors.primary : colors.primaryDark}
            />
          </View>
          <Text style={[styles.kpiValue, styles.kpiValueAccent]}>
            {summary.shops.total}
          </Text>
          <Text style={styles.kpiMeta}>{shopsSubtitle}</Text>
        </Card>

        <Card variant="default" padding="md" style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="calendar" size={ICON_SIZES.sm} color={colors.secondary} />
            <Text style={styles.kpiTitle}>{t.admin.kpiFestivals}</Text>
          </View>
          <Text style={styles.kpiValue}>{summary.festivals.total}</Text>
          <Text style={styles.kpiMeta}>{festivalsSubtitle}</Text>
        </Card>

        <Card variant="default" padding="md" style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <AppIcon name="package" size={ICON_SIZES.sm} color={colors.secondary} />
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
          icon={<AppIcon name="receipt" size={ICON_SIZES.md} color={colors.secondary} />}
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
            const palette = getOrderStatusStyle(statusKey, colors, isDark);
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

      {/* Pandit Mediation Commission Card */}
      {summary.pandit_mediation ? (
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.pandits.adminCommissionTitle}
            icon={<AppIcon name="hands-pray" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <View style={styles.metricRow}>
            <Text style={styles.metricLabel}>{t.pandits.adminTotalBookings}</Text>
            <Text style={styles.metricValue}>
              {summary.pandit_mediation.total_bookings}
            </Text>
          </View>

          <View style={styles.metricRow}>
            <Text style={styles.metricLabel}>{t.pandits.adminCompletedBookings}</Text>
            <Text style={styles.metricValue}>
              {summary.pandit_mediation.completed_bookings}
            </Text>
          </View>

          <View style={styles.metricRow}>
            <Text style={styles.metricLabel}>{t.pandits.legacyCompletedBookings}</Text>
            <Text style={styles.metricValue}>{summary.pandit_mediation.legacy_completed_bookings}</Text>
          </View>
          {([
            [t.pandits.agreedServiceFees, summary.pandit_mediation.agreed_service_fees],
            [t.pandits.completedBookingValue, summary.pandit_mediation.completed_booking_value],
            [t.pandits.estimatedCommission, summary.pandit_mediation.estimated_platform_commission],
            [t.pandits.estimatedEntitlement, summary.pandit_mediation.estimated_pandit_entitlement],
            [t.pandits.verifiedCollections, summary.pandit_mediation.verified_collections],
            [t.pandits.actualPayouts, summary.pandit_mediation.actual_payouts],
          ] as const).map(([label, amount]) => (
            <View style={styles.metricRow} key={label}>
              <Text style={styles.metricLabel}>{label}</Text>
              <Text style={styles.metricValue}>
                {amount == null ? t.pandits.unavailableValue
                  : formatCurrencyNPR(amount, t.marketplace.currencyPrefix, language)}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {/* Top Shops Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.admin.topShopsTitle}
          icon={<AppIcon name="star" size={ICON_SIZES.md} color={colors.secondary} />}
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

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: colors.background,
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
      borderColor: colors.primary,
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
      color: colors.textSecondary,
    },
    kpiValue: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
    },
    kpiValueAccent: {
      color: colors.primary,
    },
    kpiMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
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
      borderBottomColor: colors.divider,
    },
    metricRowLast: {
      borderBottomWidth: BORDER_WIDTH.none,
    },
    metricLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    metricValue: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    revenueText: {
      color: colors.success,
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
      borderBottomColor: colors.divider,
    },
    rankBadge: {
      width: COMPONENT_SIZES.ritualCircleSize,
      height: COMPONENT_SIZES.ritualCircleSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    rankText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    topShopInfo: {
      flex: 1,
      minWidth: 0,
    },
    topShopName: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    topShopMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    topShopRevenue: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
      flexShrink: 0,
    },
  });
}
