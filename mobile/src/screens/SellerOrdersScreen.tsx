import React, { useCallback, useEffect, useState } from 'react';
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
  OrderItemsSummary,
  OrderStatusBadge,
} from '../components/orders/OrderCards';
import {
  AppIcon,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ScreenHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import {
  getSellerOrdersWithDetails,
  updateOrderStatus,
} from '../services/orderService';
import { OrderDetail, OrderStatus } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR } from '../utils/marketplaceUtils';

export default function SellerOrdersScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const isStackScreen = route?.name === 'SellerOrders';

  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [actionError, setActionError] = useState('');

  const loadOrders = useCallback(async () => {
    setErrorMessage('');
    try {
      const data = await getSellerOrdersWithDetails(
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

  const onRefresh = () => {
    setRefreshing(true);
    setActionFeedback('');
    setActionError('');
    loadOrders();
  };

  const applyTransition = async (order: OrderDetail, nextStatus: OrderStatus) => {
    setUpdatingId(order.id);
    setActionError('');
    setActionFeedback('');
    try {
      await updateOrderStatus(order.id, nextStatus);
      setActionFeedback(
        t.orders.statusUpdatedSuccess
          .replace('{id}', String(order.id))
          .replace('{status}', t.orders.statuses[nextStatus]),
      );
      await loadOrders();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const confirmCancelOrder = (order: OrderDetail) => {
    Alert.alert(
      t.orders.sellerCancelConfirmTitle,
      t.orders.sellerCancelConfirmMessage.replace('{id}', String(order.id)),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.orders.cancelOrder,
          style: 'destructive',
          onPress: () => applyTransition(order, 'cancelled'),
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
        {!isStackScreen ? (
          <ScreenHeader
            title={t.orders.sellerTitle}
            subtitle={t.orders.sellerSubtitle}
          />
        ) : null}
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {!isStackScreen ? (
        <ScreenHeader
          title={t.orders.sellerTitle}
          subtitle={t.orders.sellerSubtitle}
        />
      ) : null}

      <FlatList
        data={errorMessage ? [] : orders}
        keyExtractor={(item) => `seller-order-${item.id}`}
        ListHeaderComponent={filterBar}
        contentContainerStyle={[
          styles.listContent,
          isStackScreen && styles.stackTopPadding,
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
        renderItem={({ item }) => {
          const isBusy = updatingId === item.id;
          const placedDate = new Date(item.placed_at).toLocaleDateString();
          const paymentLabel = `${t.orders.codBadge} · ${
            item.is_paid ? t.orders.paidBadge : t.orders.unpaidBadge
          }`;

          return (
            <Card variant="default" padding="lg" style={styles.orderCard}>
              <View style={styles.cardTopRow}>
                <View style={styles.titleCol}>
                  <Text style={styles.orderIdText}>
                    {t.orders.orderNumber.replace('{id}', String(item.id))}
                  </Text>
                  <Text style={styles.shopSubtitle}>{item.shop_name}</Text>
                  <Text style={styles.dateText}>{placedDate}</Text>
                </View>

                <OrderStatusBadge
                  status={item.status}
                  label={t.orders.statuses[item.status]}
                />
              </View>

              <View style={styles.customerInfoBox}>
                <View style={styles.metaRow}>
                  <AppIcon name="user" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
                  <Text style={styles.metaText}>
                    {t.orders.customerLabel}: {item.customer_name}
                  </Text>
                </View>

                <View style={styles.metaRow}>
                  <AppIcon name="pin" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
                  <Text style={styles.metaText}>
                    {t.orders.deliveryTo}: {item.delivery_address}, {item.delivery_city}
                  </Text>
                </View>

                <View style={styles.metaRow}>
                  <AppIcon name="phone" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
                  <Text style={styles.metaText}>{item.delivery_phone}</Text>
                </View>

                {item.customer_note?.trim() ? (
                  <View style={styles.metaRow}>
                    <AppIcon name="info" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
                    <Text style={styles.metaText}>
                      {t.orders.noteLabel}: {item.customer_note.trim()}
                    </Text>
                  </View>
                ) : null}
              </View>

              <OrderItemsSummary
                items={item.items}
                currencyPrefix={t.marketplace.currencyPrefix}
              />

              <View style={styles.footerRow}>
                <View style={styles.paymentChip}>
                  <Text style={styles.paymentChipText}>{paymentLabel}</Text>
                </View>
                <Text style={styles.totalText}>
                  {t.orders.totalLabel}:{' '}
                  {formatCurrencyNPR(item.total, t.marketplace.currencyPrefix)}
                </Text>
              </View>

              {/* State Machine Actions */}
              {item.status === 'placed' ? (
                <View style={styles.actionsStack}>
                  <Button
                    title={t.orders.confirmOrder}
                    onPress={() => applyTransition(item, 'confirmed')}
                    variant="primary"
                    fullWidth
                    loading={isBusy}
                    disabled={updatingId !== null}
                  />
                  <Button
                    title={t.orders.cancelOrder}
                    onPress={() => confirmCancelOrder(item)}
                    variant="destructiveOutline"
                    fullWidth
                    disabled={updatingId !== null}
                  />
                </View>
              ) : null}

              {item.status === 'confirmed' ? (
                <View style={styles.actionsStack}>
                  <Button
                    title={t.orders.markPacked}
                    onPress={() => applyTransition(item, 'packed')}
                    variant="primary"
                    fullWidth
                    loading={isBusy}
                    disabled={updatingId !== null}
                  />
                  <Button
                    title={t.orders.cancelOrder}
                    onPress={() => confirmCancelOrder(item)}
                    variant="destructiveOutline"
                    fullWidth
                    disabled={updatingId !== null}
                  />
                </View>
              ) : null}

              {item.status === 'packed' ? (
                <View style={styles.actionsStack}>
                  <Button
                    title={t.orders.markOutForDelivery}
                    onPress={() => applyTransition(item, 'out_for_delivery')}
                    variant="primary"
                    fullWidth
                    loading={isBusy}
                    disabled={updatingId !== null}
                  />
                </View>
              ) : null}

              {item.status === 'out_for_delivery' ? (
                <View style={styles.actionsStack}>
                  <Button
                    title={t.orders.markDelivered}
                    onPress={() => applyTransition(item, 'delivered')}
                    variant="primary"
                    fullWidth
                    loading={isBusy}
                    disabled={updatingId !== null}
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
                  : t.orders.noOrdersSeller
              }
            />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  skeletonWrap: {
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    flexGrow: 1,
  },
  stackTopPadding: {
    paddingTop: SPACING.md,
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
    backgroundColor: COLORS.surface,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  filterChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
    borderWidth: BORDER_WIDTH.medium,
  },
  filterChipText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    fontWeight: FONT_WEIGHTS.medium,
  },
  filterChipTextActive: {
    color: COLORS.primaryDark,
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
    color: COLORS.textPrimary,
  },
  shopSubtitle: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.secondary,
    marginTop: SPACING.xxs,
  },
  dateText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: SPACING.xxs,
  },
  customerInfoBox: {
    gap: SPACING.xs,
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.surfaceElevated,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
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
    borderTopColor: COLORS.divider,
  },
  paymentChip: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  paymentChipText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textSecondary,
  },
  totalText: {
    ...TYPOGRAPHY.subtitle,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
  },
  actionsStack: {
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
});
