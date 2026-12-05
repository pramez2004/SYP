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
  OrderStatusBadge,
} from '../components/orders/OrderCards';
import {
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
  OPACITY,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  getSellerOrdersWithDetails,
  updateOrderStatus,
} from '../services/orderService';
import { OrderDetail, OrderStatus } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR } from '../utils/marketplaceUtils';

export default function SellerOrdersScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const isStackScreen = route?.name === 'SellerOrders';

  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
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
            rightAccessory={<ProfileAvatarButton />}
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
          rightAccessory={<ProfileAvatarButton />}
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
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => {
          const isBusy = updatingId === item.id;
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
                  <Text style={styles.shopSubtitle}>{item.shop_name}</Text>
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
                    title={
                      (item.payment_method ?? 'cod') !== 'cod' || item.is_paid
                        ? t.orders.markDeliveredPrepaid
                        : t.orders.markDelivered
                    }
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
    shopSubtitle: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
      marginTop: SPACING.xxs,
    },
    dateText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    customerInfoBox: {
      gap: SPACING.xs,
      marginTop: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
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
      color: colors.textSecondary,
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
    actionsStack: {
      gap: SPACING.sm,
      marginTop: SPACING.md,
    },
  });
}
