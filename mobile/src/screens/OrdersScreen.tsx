import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  ALL_ORDER_STATUS_FILTERS,
  OrderDeliveryDetailsBox,
  OrderItemsSummary,
  OrderPaymentBadge,
  OrderPaymentBadgeLabels,
  OrderProgressTracker,
  OrderStatusBadge,
} from '../components/orders/OrderCards';
import {
  AppIcon,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ProfileAvatarButton,
  ScreenHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  cancelOrder,
  getOrdersWithDetails,
} from '../services/orderService';
import { OrderDetail, OrderStatus } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR } from '../utils/marketplaceUtils';

export default function OrdersScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [actionError, setActionError] = useState('');

  const paymentBadgeLabels: OrderPaymentBadgeLabels = {
    cod: t.orders.codBadge,
    esewa: t.orders.esewaBadge,
    khalti: t.orders.khaltiBadge,
    paid: t.orders.paidBadge,
    pending: t.orders.paymentPendingBadge,
    failed: t.orders.paymentFailedBadge,
    refunded: t.orders.paymentRefundedBadge,
    payOnDelivery: t.orders.payOnDeliveryBadge,
  };

  const loadOrders = useCallback(async () => {
    setErrorMessage('');
    try {
      const data = await getOrdersWithDetails(
        selectedStatus ? { status: selectedStatus } : undefined,
      );
      setOrders(data);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedStatus, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadOrders();
    const unsubscribe = navigation.addListener('focus', () => {
      loadOrders();
    });
    return unsubscribe;
  }, [loadOrders, navigation]);

  useEffect(() => {
    const justPlacedCount = route?.params?.justPlacedCount;
    if (typeof justPlacedCount === 'number' && justPlacedCount > 0) {
      setActionError('');
      setActionFeedback(
        justPlacedCount > 1
          ? t.orders.multiOrderPlacedBanner.replace(
              '{count}',
              language === 'ne'
                ? toNepaliDigits(justPlacedCount)
                : String(justPlacedCount),
            )
          : t.orders.orderPlacedBanner,
      );
      setSelectedStatus(null);
      setRefreshing(true);
      getOrdersWithDetails(undefined)
        .then((data) => {
          setOrders(data);
          setErrorMessage('');
        })
        .catch((error) => {
          setErrorMessage(
            extractReadableError(error, t.common.loadFailed, t.common.networkError),
          );
        })
        .finally(() => {
          setLoading(false);
          setRefreshing(false);
        });
      navigation.setParams({ justPlacedCount: undefined });
    }
  }, [
    navigation,
    route?.params?.justPlacedCount,
    t.common.loadFailed,
    t.common.networkError,
    t.orders.multiOrderPlacedBanner,
    t.orders.orderPlacedBanner,
  ]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionFeedback('');
    setActionError('');
    loadOrders();
  };

  const handleCancelOrder = (order: OrderDetail) => {
    if (!order.allowed_actions?.includes('cancel') || cancellingId !== null) return;
    Alert.alert(
      t.orders.cancelConfirmTitle,
      t.orders.cancelConfirmMessage.replace('{id}', String(order.id)),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.orders.cancelOrder,
          style: 'destructive',
          onPress: async () => {
            setCancellingId(order.id);
            setActionError('');
            setActionFeedback('');
            try {
              await cancelOrder(order.id);
              setActionFeedback(
                t.orders.orderCancelledSuccess.replace('{id}', String(order.id)),
              );
              await loadOrders();
            } catch (error) {
              setActionError(
                extractReadableError(error, t.common.error, t.common.networkError),
              );
              await loadOrders();
            } finally {
              setCancellingId(null);
            }
          },
        },
      ],
    );
  };

  const filterBar = (
    <View style={styles.headerBlock}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {ALL_ORDER_STATUS_FILTERS.map((statusOption) => {
          const isSelected = selectedStatus === statusOption;
          const label = statusOption
            ? t.orders.statuses[statusOption]
            : t.orders.allStatuses;
          return (
            <Pressable
              key={statusOption || 'all'}
              onPress={() => setSelectedStatus(statusOption)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              style={({ pressed }) => [
                styles.filterChip,
                isSelected && styles.filterChipActive,
                pressed && styles.pressedFade,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.filterChipText,
                  isSelected && styles.filterChipTextActive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <FeedbackBanner message={actionError} variant="error" />
      <FeedbackBanner message={actionFeedback} variant="success" />
    </View>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        <ScreenHeader
          title={t.orders.title}
          rightAccessory={<ProfileAvatarButton />}
        />
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t.orders.title}
        rightAccessory={<ProfileAvatarButton />}
      />

      <FlatList
        data={errorMessage ? [] : orders}
        keyExtractor={(item) => `cust-order-${item.id}`}
        ListHeaderComponent={filterBar}
        contentContainerStyle={[
          styles.listContent,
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
        renderItem={({ item }) => {
          const rawDate = new Date(item.placed_at).toLocaleDateString();
          const placedDate =
            language === 'ne' ? toNepaliDigits(rawDate) : rawDate;

          return (
            <Card variant="default" padding="lg" style={styles.orderCard}>
              <View style={styles.cardTopRow}>
                <View style={styles.titleCol}>
                  <Text style={styles.orderIdText}>
                    {t.orders.orderNumber.replace(
                      '{id}',
                      language === 'ne' ? toNepaliDigits(item.id) : String(item.id),
                    )}
                  </Text>
                  <View style={styles.shopRow}>
                    <AppIcon
                      name="storefront"
                      size={ICON_SIZES.xs}
                      color={colors.secondary}
                    />
                    <Text numberOfLines={1} style={styles.shopNameText}>
                      {item.shop_name}
                    </Text>
                  </View>
                  <Text style={styles.dateText}>{placedDate}</Text>
                </View>

                <OrderStatusBadge
                  status={item.status}
                  label={t.orders.statuses[item.status]}
                />
              </View>

              <OrderDeliveryDetailsBox
                order={item}
                language={language}
                recipientLabel={t.orders.recipientLabel}
                deliverToLabel={t.orders.deliveryTo}
                pickupLabel={t.orders.pickupAt}
                fulfillmentDeliveryLabel={t.orders.fulfillmentDelivery}
                fulfillmentPickupLabel={t.orders.fulfillmentPickup}
                homeLabel={t.orders.addressLabelHome}
                officeLabel={t.orders.addressLabelOffice}
                noteLabel={t.orders.noteLabel}
              />

              <OrderItemsSummary
                items={item.items}
                currencyPrefix={t.marketplace.currencyPrefix}
                language={language}
              />

              <View style={styles.footerRow}>
                <OrderPaymentBadge
                  paymentMethod={item.payment_method}
                  paymentStatus={item.payment_status}
                  isPaid={item.is_paid}
                  labels={paymentBadgeLabels}
                />

                <Text style={styles.totalText}>
                  {t.orders.totalLabel}:{' '}
                  {formatCurrencyNPR(
                    item.total,
                    t.marketplace.currencyPrefix,
                    language,
                  )}
                </Text>
              </View>

              <OrderProgressTracker
                currentStatus={item.status}
                statusLabels={t.orders.statuses}
              />

              {item.action_hold ? (
                <FeedbackBanner message={t.orders.actionHolds[item.action_hold]} variant="error" />
              ) : null}

              {item.delivery_partner_summary ? (
                <View style={styles.riderStrip}>
                  <AppIcon
                    name={
                      item.delivery_partner_summary.vehicle_type === 'scooter'
                        ? 'scooter'
                        : item.delivery_partner_summary.vehicle_type === 'bicycle'
                          ? 'bicycle'
                          : item.delivery_partner_summary.vehicle_type === 'van'
                            ? 'van'
                            : 'motorbike'
                    }
                    size={ICON_SIZES.sm}
                    color={colors.primary}
                  />
                  <Text numberOfLines={1} style={styles.riderStripText}>
                    {t.delivery.assignedRiderLabel}: {item.delivery_partner_summary.name}
                    {item.delivery_partner_summary.vehicle_number
                      ? ` (${item.delivery_partner_summary.vehicle_number})`
                      : ''}
                  </Text>
                </View>
              ) : null}

              {item.status !== 'cancelled' ? (
                <View style={styles.trackWrap}>
                  <Button
                    title={t.delivery.trackOrder}
                    onPress={() =>
                      navigation.navigate('OrderTracking', { orderId: item.id })
                    }
                    variant="secondary"
                    fullWidth
                    icon={
                      <AppIcon
                        name="map-marker-path"
                        size={ICON_SIZES.sm}
                        color={colors.secondary}
                      />
                    }
                  />
                </View>
              ) : null}

              {item.allowed_actions?.includes('cancel') ? (
                <View style={styles.cancelWrap}>
                  <Button
                    title={t.orders.cancelOrder}
                    onPress={() => handleCancelOrder(item)}
                    variant="destructiveOutline"
                    fullWidth
                    loading={cancellingId === item.id}
                    disabled={cancellingId !== null}
                  />
                </View>
              ) : null}
            </Card>
          );
        }}
        ListEmptyComponent={
          errorMessage ? (
            <ErrorState
              message={errorMessage}
              retryLabel={t.common.retry}
              onRetry={loadOrders}
              retrying={refreshing}
            />
          ) : (
            <EmptyState
              iconName="receipt"
              message={
                selectedStatus
                  ? t.orders.noFilteredOrders
                  : t.orders.noOrdersCustomer
              }
            />
          )
        }
      />
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    skeletonWrap: {
      paddingHorizontal: SPACING.md,
      gap: SPACING.sm,
    },
    listContent: {
      paddingHorizontal: SPACING.md,
      flexGrow: 1,
    },
    headerBlock: {
      marginBottom: SPACING.sm,
      gap: SPACING.sm,
    },
    chipsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    filterChip: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    filterChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    filterChipText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    filterChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
    orderCard: {
      marginBottom: SPACING.md,
    },
    cardTopRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    titleCol: {
      flex: 1,
      minWidth: COMPONENT_SIZES.dayBadgeSize * 3,
    },
    orderIdText: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    shopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.xxs,
    },
    shopNameText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
    },
    dateText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    footerRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
      paddingTop: SPACING.sm,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    totalText: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    cancelWrap: {
      marginTop: SPACING.md,
    },
    trackWrap: {
      marginTop: SPACING.md,
    },
    riderStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: colors.surfaceElevated,
    },
    riderStripText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
  });
}
