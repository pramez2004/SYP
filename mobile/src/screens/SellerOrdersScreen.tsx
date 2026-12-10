import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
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
  AppIcon,
  AppIconName,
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
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import PaginationFooter from '../components/ui/PaginationFooter';
import { API_ENDPOINTS } from '../constants/config';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePagedCollection } from '../hooks/usePagedCollection';
import { isAuthSessionCurrent } from '../services/apiClient';
import { fetchOrderDetailPage } from '../services/fetchPage';
import { useTheme } from '../context/ThemeContext';
import {
  assignRider,
  completeShopPickup,
  fetchDeliveryPartners,
  getOrderDetail,
  requiresCodCollection,
  updateOrderStatus,
} from '../services/orderService';
import {
  DeliveryPartnerOption,
  OrderDetail,
  OrderStatus,
  SellerOrderStatus,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';

export default function SellerOrdersScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { authSession } = useAuth();
  const focused = useIsFocused();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const isStackScreen = route?.name === 'SellerOrders';

  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [actionFeedback, setActionFeedback] = useState('');
  const [actionError, setActionError] = useState('');

  const orderParams = { status: selectedStatus ?? undefined };
  const list = usePagedCollection<OrderDetail>(API_ENDPOINTS.ORDERS_SELLER, orderParams, {
    protected: true,
    refreshOnFocus: true,
    read: (request) => fetchOrderDetailPage(API_ENDPOINTS.ORDERS_SELLER, orderParams, request),
  });
  const { items: orders, loading, refreshing, refresh: loadOrders, refreshAfterMutation } = list;
  const errorMessage = list.initialError
    ? extractReadableError(list.initialError.cause, t.common.loadFailed, t.common.networkError)
    : '';

  // Rider dispatch bottom sheet states
  const [dispatchOrder, setDispatchOrder] = useState<OrderDetail | null>(null);
  const [riderCityScope, setRiderCityScope] = useState<'city' | 'all'>('city');
  const [riders, setRiders] = useState<DeliveryPartnerOption[]>([]);
  const [loadingRiders, setLoadingRiders] = useState(false);
  const [ridersError, setRidersError] = useState('');
  const [assigningRiderId, setAssigningRiderId] = useState<number | null>(null);
  const [autoAssigning, setAutoAssigning] = useState(false);

  const riderRequest = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    setDispatchOrder(null);
    setRiders([]);
    setRidersError('');
    setLoadingRiders(false);
    return () => {
      riderRequest.current?.abort();
      riderRequest.current = null;
    };
  }, [focused, authSession]);

  const getVehicleIcon = (vehicleType?: string): AppIconName => {
    if (vehicleType === 'scooter') return 'scooter';
    if (vehicleType === 'bicycle') return 'bicycle';
    if (vehicleType === 'van') return 'van';
    return 'motorbike';
  };

  const getVehicleLabel = (vehicleType?: string): string => {
    if (vehicleType === 'scooter') return t.delivery.vehicles.scooter;
    if (vehicleType === 'bicycle') return t.delivery.vehicles.bicycle;
    if (vehicleType === 'van') return t.delivery.vehicles.van;
    return t.delivery.vehicles.motorbike;
  };

  const loadRidersForOrder = async (
    order: OrderDetail,
    scope: 'city' | 'all',
  ) => {
    riderRequest.current?.abort();
    const controller = new AbortController();
    riderRequest.current = controller;
    const isCurrent = () => riderRequest.current === controller
      && !controller.signal.aborted && isAuthSessionCurrent(authSession);
    setRidersError('');
    setRiders([]);
    setLoadingRiders(true);
    try {
      const list = await fetchDeliveryPartners(
        scope === 'city' ? order.delivery_city : undefined,
        { authSession, signal: controller.signal },
      );
      if (isCurrent()) setRiders(list);
    } catch (error) {
      if (isCurrent()) {
        setRidersError(extractReadableError(error, t.common.loadFailed, t.common.networkError));
      }
    } finally {
      if (isCurrent()) setLoadingRiders(false);
    }
  };

  const openDispatchSheet = async (order: OrderDetail) => {
    if (!order.allowed_actions?.includes('assign_rider')) return;
    setDispatchOrder(order);
    setRiderCityScope('city');
    setRiders([]);
    await loadRidersForOrder(order, 'city');
  };

  const handleChangeRiderScope = async (nextScope: 'city' | 'all') => {
    if (!dispatchOrder || riderCityScope === nextScope) {
      return;
    }
    setRiderCityScope(nextScope);
    await loadRidersForOrder(dispatchOrder, nextScope);
  };

  const closeDispatchSheet = () => {
    if (autoAssigning || assigningRiderId !== null) {
      return;
    }
    riderRequest.current?.abort();
    riderRequest.current = null;
    setDispatchOrder(null);
    setRidersError('');
  };

  const handleAssignRider = async (
    payload: { rider_id?: number; auto_assign?: boolean },
  ) => {
    if (!dispatchOrder?.allowed_actions?.includes('assign_rider') || autoAssigning || assigningRiderId !== null) {
      return;
    }
    const previousRiderId = dispatchOrder.delivery_partner_summary?.id;
    setRidersError('');
    setActionError('');
    setActionFeedback('');
    if (payload.auto_assign) {
      setAutoAssigning(true);
    } else if (payload.rider_id) {
      setAssigningRiderId(payload.rider_id);
    }
    try {
      const updated = await assignRider(dispatchOrder.id, payload);
      const assignedName = updated.delivery_partner_summary?.name || t.auth.deliveryPartner;
      const isReassigned =
        Boolean(previousRiderId) &&
        updated.delivery_partner_summary?.id !== previousRiderId;
      setDispatchOrder(null);
      setActionFeedback(
        (isReassigned
          ? t.delivery.riderReassignedSuccess
          : t.delivery.riderAssignedSuccess
        )
          .replace('{name}', assignedName)
          .replace(
            '{id}',
            language === 'ne' ? toNepaliDigits(updated.id) : String(updated.id),
          ),
      );
      await refreshAfterMutation();
    } catch (error) {
      const message = extractReadableError(error, t.common.error, t.common.networkError);
      const [updatedOrder] = await Promise.all([
        getOrderDetail(dispatchOrder.id, { authSession }).catch(() => undefined),
        refreshAfterMutation(),
      ]);
      if (updatedOrder && !updatedOrder.allowed_actions?.includes('assign_rider')) {
        setDispatchOrder(null);
        setActionError(message);
      } else {
        setRidersError(message);
      }
    } finally {
      setAutoAssigning(false);
      setAssigningRiderId(null);
    }
  };

  const handleCallPhone = (phone?: string) => {
    const clean = (phone || '').trim();
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => {});
  };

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

  const onRefresh = () => {
    setActionFeedback('');
    setActionError('');
    loadOrders();
  };

  const updateOrder = async (
    order: OrderDetail,
    nextStatus: OrderStatus,
    submit: () => Promise<OrderDetail>,
  ) => {
    if (updatingId !== null) return;
    setUpdatingId(order.id);
    setActionError('');
    setActionFeedback('');
    try {
      await submit();
      setActionFeedback(
        t.orders.statusUpdatedSuccess
          .replace('{id}', String(order.id))
          .replace('{status}', t.orders.statuses[nextStatus]),
      );
      await refreshAfterMutation();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
      await refreshAfterMutation();
    } finally {
      setUpdatingId(null);
    }
  };

  const applyTransition = (order: OrderDetail, nextStatus: SellerOrderStatus) => {
    const action = nextStatus === 'confirmed' ? 'confirm' : nextStatus === 'packed' ? 'pack' : 'cancel';
    if (!order.allowed_actions?.includes(action)) return;
    return updateOrder(order, nextStatus, () => updateOrderStatus(order.id, nextStatus));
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

  const confirmShopPickup = (order: OrderDetail) => {
    if (!order.allowed_actions?.includes('complete_pickup') || updatingId !== null) return;
    const needsCash = requiresCodCollection(order);
    const orderId = language === 'ne' ? toNepaliDigits(order.id) : String(order.id);
    const message = needsCash
      ? t.orders.confirmPickupCashMessage.replace(
          '{amount}', formatCurrencyNPR(order.total, t.marketplace.currencyPrefix, language),
        )
      : t.orders.confirmPickupHandoffMessage;
    Alert.alert(
      t.orders.completeShopPickup,
      message.replace('{id}', orderId),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: needsCash ? t.orders.confirmPickupCashAndHandoff : t.orders.confirmPickupHandoff,
          onPress: () => updateOrder(
            order, 'delivered',
            () => completeShopPickup(order.id, needsCash ? { cod_collected: true } : {}),
          ),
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
        <View
          style={styles.skeletonWrap}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t.common.loading}
          accessibilityState={{ busy: true }}
        >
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
        ListFooterComponent={<PaginationFooter list={list} />}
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
          const actions = item.allowed_actions ?? [];
          const canAssign = actions.includes('assign_rider');
          const showActions = (canAssign && !item.delivery_partner_summary) ||
            actions.includes('confirm') || actions.includes('pack') ||
            actions.includes('cancel') || actions.includes('complete_pickup');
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

              {/* Assigned Rider Summary Strip */}
              {item.delivery_partner_summary ? (
                <View style={styles.riderStrip}>
                  <View style={styles.riderStripLeft}>
                    <View style={styles.riderStripIconWrap}>
                      <AppIcon
                        name={getVehicleIcon(item.delivery_partner_summary.vehicle_type)}
                        size={ICON_SIZES.sm}
                        color={colors.primary}
                      />
                    </View>
                    <View style={styles.riderStripTextCol}>
                      <Text style={styles.riderStripOverline}>
                        {t.delivery.assignedRiderLabel}
                      </Text>
                      <Text numberOfLines={1} style={styles.riderStripName}>
                        {item.delivery_partner_summary.name}
                      </Text>
                      <Text numberOfLines={1} style={styles.riderStripMeta}>
                        {getVehicleLabel(item.delivery_partner_summary.vehicle_type)}
                        {item.delivery_partner_summary.vehicle_number
                          ? ` · ${item.delivery_partner_summary.vehicle_number}`
                          : ''}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.riderStripActions}>
                    {canAssign ? (
                      <Pressable
                        onPress={() => openDispatchSheet(item)}
                        disabled={updatingId !== null}
                        accessibilityRole="button"
                        accessibilityLabel={t.delivery.changeRider}
                        accessibilityState={{ disabled: updatingId !== null }}
                        style={({ pressed }) => [
                          styles.changeRiderBtn,
                          pressed && styles.pressedFade,
                        ]}
                      >
                        <Text style={styles.changeRiderBtnText}>
                          {t.delivery.changeRider}
                        </Text>
                      </Pressable>
                    ) : null}

                    {item.delivery_partner_summary.phone ? (
                      <Pressable
                        onPress={() => handleCallPhone(item.delivery_partner_summary?.phone)}
                        accessibilityRole="button"
                        accessibilityLabel={t.delivery.callRider}
                        style={({ pressed }) => [
                          styles.riderCallBtn,
                          pressed && styles.pressedFade,
                        ]}
                      >
                        <AppIcon
                          name="phone"
                          size={ICON_SIZES.sm}
                          color={colors.primary}
                        />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : null}

              {item.action_hold ? (
                <FeedbackBanner message={t.orders.actionHolds[item.action_hold]} variant="error" />
              ) : null}

              {showActions ? (
                <View style={styles.actionsStack}>
                  {actions.includes('confirm') ? (
                    <Button
                      title={t.orders.confirmOrder}
                      onPress={() => applyTransition(item, 'confirmed')}
                      variant="primary"
                      fullWidth
                      loading={isBusy}
                      disabled={updatingId !== null}
                    />
                  ) : null}
                  {actions.includes('pack') ? (
                    <Button
                      title={t.orders.markPacked}
                      onPress={() => applyTransition(item, 'packed')}
                      variant="primary"
                      fullWidth
                      loading={isBusy}
                      disabled={updatingId !== null}
                    />
                  ) : null}
                  {actions.includes('cancel') ? (
                    <Button
                      title={t.orders.cancelOrder}
                      onPress={() => confirmCancelOrder(item)}
                      variant="destructiveOutline"
                      fullWidth
                      disabled={updatingId !== null}
                    />
                  ) : null}
                  {canAssign && !item.delivery_partner_summary ? (
                    <Button
                      title={t.delivery.assignDeliveryRider}
                      onPress={() => openDispatchSheet(item)}
                      variant="primary"
                      fullWidth
                      disabled={updatingId !== null}
                      icon={
                        <AppIcon
                          name="motorbike"
                          size={ICON_SIZES.sm}
                          color={colors.textOnPrimary}
                        />
                      }
                    />
                  ) : null}
                  {actions.includes('complete_pickup') ? (
                    <Button
                      title={t.orders.completeShopPickup}
                      onPress={() => confirmShopPickup(item)}
                      variant="primary"
                      fullWidth
                      loading={isBusy}
                      disabled={updatingId !== null}
                    />
                  ) : null}
                </View>
              ) : null}

              {item.delivery_partner_summary ? (
                <View style={styles.trackActionWrap}>
                  <Button
                    title={t.delivery.trackDelivery}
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

      {/* Assign Rider Bottom Sheet Modal */}
      <Modal
        visible={Boolean(dispatchOrder)}
        transparent
        animationType="slide"
        onRequestClose={closeDispatchSheet}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={styles.sheetBackdropTap}
            onPress={closeDispatchSheet}
          />
          <View
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.md },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeaderRow}>
              <View style={styles.sheetHeaderTextCol}>
                <Text style={styles.sheetTitle}>
                  {t.delivery.assignRiderSheetTitle}
                </Text>
                {dispatchOrder ? (
                  <Text style={styles.sheetSubtitle}>
                    {t.delivery.assignRiderSheetSubtitle.replace(
                      '{id}',
                      language === 'ne'
                        ? toNepaliDigits(dispatchOrder.id)
                        : String(dispatchOrder.id),
                    )}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={closeDispatchSheet}
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  pressed && styles.pressedFade,
                ]}
              >
                <AppIcon
                  name="close"
                  size={ICON_SIZES.md}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <FeedbackBanner message={ridersError} variant="error" />

            <Button
              title={t.delivery.autoAssignBest}
              onPress={() => handleAssignRider({ auto_assign: true })}
              variant="primary"
              fullWidth
              loading={autoAssigning}
              disabled={autoAssigning || assigningRiderId !== null}
              icon={
                <AppIcon
                  name="auto-fix"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              }
            />

            <View style={styles.sheetScopeRow}>
              {(
                [
                  { key: 'city' as const, label: t.delivery.filterThisCity },
                  { key: 'all' as const, label: t.delivery.filterAllCities },
                ]
              ).map((tab) => {
                const selected = riderCityScope === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => handleChangeRiderScope(tab.key)}
                    disabled={loadingRiders || autoAssigning || assigningRiderId !== null}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.sheetScopeChip,
                      selected && styles.sheetScopeChipActive,
                      pressed && styles.pressedFade,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetScopeText,
                        selected && styles.sheetScopeTextActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sheetSectionLabel}>
              {t.delivery.availableRidersTitle}
            </Text>

            {loadingRiders ? (
              <View style={styles.sheetLoadingWrap}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : riders.length === 0 ? (
              <Text style={styles.sheetEmptyText}>
                {t.delivery.noRidersAvailable}
              </Text>
            ) : (
              <ScrollView
                style={styles.sheetList}
                contentContainerStyle={styles.sheetListContent}
                showsVerticalScrollIndicator={false}
              >
                {riders.map((rider) => {
                  const isCurrentRider =
                    dispatchOrder?.delivery_partner_summary?.id === rider.id;
                  const isBusyRider = assigningRiderId === rider.id;
                  const countText = t.delivery.activeDeliveriesCount.replace(
                    '{count}',
                    language === 'ne'
                      ? toNepaliDigits(rider.active_deliveries_count)
                      : String(rider.active_deliveries_count),
                  );
                  return (
                    <Pressable
                      key={rider.id}
                      onPress={() => handleAssignRider({ rider_id: rider.id })}
                      disabled={autoAssigning || assigningRiderId !== null}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.riderOptionRow,
                        isCurrentRider && styles.riderOptionRowCurrent,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <View style={styles.riderOptionIconWrap}>
                        <AppIcon
                          name={getVehicleIcon(rider.vehicle_type)}
                          size={ICON_SIZES.md}
                          color={colors.primary}
                        />
                      </View>
                      <View style={styles.riderOptionInfoCol}>
                        <Text numberOfLines={1} style={styles.riderOptionName}>
                          {rider.full_name}
                        </Text>
                        <Text numberOfLines={1} style={styles.riderOptionMeta}>
                          {localizeCity(rider.city, language)} ·{' '}
                          {getVehicleLabel(rider.vehicle_type)}
                          {rider.vehicle_number ? ` · ${rider.vehicle_number}` : ''}
                        </Text>
                        <Text numberOfLines={1} style={styles.riderOptionPhone}>
                          {language === 'ne'
                            ? toNepaliDigits(rider.phone)
                            : rider.phone}
                        </Text>
                      </View>
                      <View style={styles.riderRowBadgesCol}>
                        {isCurrentRider ? (
                          <View style={styles.riderAssignedBadge}>
                            <Text style={styles.riderAssignedBadgeText}>
                              {t.delivery.assignedBadge}
                            </Text>
                          </View>
                        ) : null}
                        <View style={styles.riderActiveBadge}>
                          {isBusyRider ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <Text style={styles.riderActiveBadgeText}>
                              {countText}
                            </Text>
                          )}
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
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
    trackActionWrap: {
      marginTop: SPACING.sm,
    },
    riderStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    riderStripLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    riderStripIconWrap: {
      width: TOUCH_TARGET.min - SPACING.sm,
      height: TOUCH_TARGET.min - SPACING.sm,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    riderStripTextCol: {
      flex: 1,
      minWidth: 0,
    },
    riderStripOverline: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    riderStripName: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    riderStripMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    riderStripActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      flexShrink: 0,
    },
    changeRiderBtn: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.primary,
    },
    changeRiderBtnText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    riderCallBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'flex-end',
    },
    sheetBackdropTap: {
      flex: 1,
    },
    sheetCard: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: BORDER_RADIUS.xl,
      borderTopRightRadius: BORDER_RADIUS.xl,
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      maxHeight: '82%',
      ...SHADOWS.lg,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.border,
      marginBottom: SPACING.md,
    },
    sheetHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    sheetHeaderTextCol: {
      flex: 1,
      minWidth: 0,
    },
    sheetTitle: {
      ...TYPOGRAPHY.title,
      color: colors.textPrimary,
    },
    sheetSubtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    sheetCloseBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetScopeRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginTop: SPACING.md,
    },
    sheetScopeChip: {
      flex: 1,
      minHeight: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.sm,
    },
    sheetScopeChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    sheetScopeText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    sheetScopeTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    sheetSectionLabel: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
      marginTop: SPACING.md,
      marginBottom: SPACING.sm,
    },
    sheetLoadingWrap: {
      paddingVertical: SPACING.lg,
      alignItems: 'center',
    },
    sheetEmptyText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      paddingVertical: SPACING.md,
      textAlign: 'center',
    },
    sheetList: {
      maxHeight: 280,
    },
    sheetListContent: {
      gap: SPACING.sm,
      paddingBottom: SPACING.sm,
    },
    riderOptionRow: {
      minHeight: TOUCH_TARGET.min + SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
    },
    riderOptionRowCurrent: {
      borderColor: colors.success,
      borderWidth: BORDER_WIDTH.medium,
    },
    riderOptionIconWrap: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    riderOptionInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    riderOptionName: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    riderOptionMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    riderOptionPhone: {
      ...TYPOGRAPHY.caption,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.medium,
      marginTop: SPACING.xxs,
    },
    riderRowBadgesCol: {
      alignItems: 'flex-end',
      gap: SPACING.xs,
      flexShrink: 0,
    },
    riderAssignedBadge: {
      backgroundColor: colors.successLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    riderAssignedBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.success,
    },
    riderActiveBadge: {
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      flexShrink: 0,
    },
    riderActiveBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
  });
}
