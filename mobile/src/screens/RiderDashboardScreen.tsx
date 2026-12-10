import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  OrderItemsSummary,
  OrderPaymentBadge,
  OrderPaymentBadgeLabels,
  OrderStatusBadge,
} from '../components/orders/OrderCards';
import { useRiderGps } from '../components/orders/useRiderGps';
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
  TextInput,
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
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchRiderDeliveries,
  fetchRiderProfile,
  requiresCodCollection,
  riderDeliverOrder,
  riderPickupOrder,
  riderSendLocation,
  updateRiderAvailability,
} from '../services/orderService';
import { RiderDeliveryOrder, RiderProfile } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';

type RiderFilterTab = 'active' | 'completed';

export default function RiderDashboardScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [deliveries, setDeliveries] = useState<RiderDeliveryOrder[]>([]);
  const riderGps = useRiderGps(deliveries);
  const [activeTab, setActiveTab] = useState<RiderFilterTab>('active');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [actionError, setActionError] = useState('');

  // Send Update modal states
  const [updateOrder, setUpdateOrder] = useState<RiderDeliveryOrder | null>(null);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState('');
  const [customUpdateNote, setCustomUpdateNote] = useState('');
  const [sendingUpdate, setSendingUpdate] = useState(false);
  const [updateModalError, setUpdateModalError] = useState('');

  // Complete Delivery (PIN) modal states
  const [deliverOrder, setDeliverOrder] = useState<RiderDeliveryOrder | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [codCollected, setCodCollected] = useState(false);
  const [completingDelivery, setCompletingDelivery] = useState(false);
  const [deliverModalError, setDeliverModalError] = useState('');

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

  const checkpointOptions = [
    t.delivery.checkpointPickedUp,
    t.delivery.checkpointOnTheWay,
    t.delivery.checkpointAlmostThere,
    t.delivery.checkpointArrived,
  ];

  const loadData = useCallback(async () => {
    setLoadError('');
    try {
      const [riderProfile, list] = await Promise.all([
        fetchRiderProfile(),
        fetchRiderDeliveries(),
      ]);
      setProfile(riderProfile);
      setDeliveries(list);
      return list;
    } catch (error) {
      setLoadError(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadData();
    const unsubscribe = navigation.addListener('focus', () => {
      loadData();
    });
    return unsubscribe;
  }, [loadData, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionError('');
    setActionFeedback('');
    loadData();
  };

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

  const handleToggleAvailability = async (nextValue: boolean) => {
    if (!profile || togglingAvailability) return;
    const prevValue = profile.is_available;
    setProfile({ ...profile, is_available: nextValue });
    setTogglingAvailability(true);
    setActionError('');
    try {
      const updated = await updateRiderAvailability({ is_available: nextValue });
      setProfile(updated);
    } catch (error) {
      setProfile({ ...profile, is_available: prevValue });
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setTogglingAvailability(false);
    }
  };

  const handleConfirmPickup = async (order: RiderDeliveryOrder) => {
    if (!order.allowed_actions?.includes('pickup') || busyOrderId !== null) return;
    setBusyOrderId(order.id);
    setActionError('');
    setActionFeedback('');
    try {
      await riderPickupOrder(order.id);
      setActionFeedback(
        t.delivery.pickupConfirmedSuccess.replace(
          '{id}',
          language === 'ne' ? toNepaliDigits(order.id) : String(order.id),
        ),
      );
      await loadData();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
      await loadData();
    } finally {
      setBusyOrderId(null);
    }
  };

  const openUpdateModal = (order: RiderDeliveryOrder) => {
    setUpdateOrder(order);
    setSelectedCheckpoint(t.delivery.checkpointOnTheWay);
    setCustomUpdateNote('');
    setUpdateModalError('');
  };

  const handleSendUpdate = async () => {
    if (!updateOrder || sendingUpdate) return;
    const note = customUpdateNote.trim() || selectedCheckpoint;
    if (!note) return;

    setSendingUpdate(true);
    setUpdateModalError('');
    setActionFeedback('');
    try {
      await riderSendLocation(updateOrder.id, { note });
      setUpdateOrder(null);
      setActionFeedback(t.delivery.updateSentSuccess);
      await loadData();
    } catch (error) {
      setUpdateModalError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setSendingUpdate(false);
    }
  };

  const openDeliverModal = (order: RiderDeliveryOrder) => {
    if (!order.allowed_actions?.includes('deliver')) return;
    setDeliverOrder(order);
    setPinInput('');
    setCodCollected(false);
    setDeliverModalError('');
  };

  const handleCompleteDelivery = async () => {
    if (!deliverOrder?.allowed_actions?.includes('deliver') || completingDelivery) return;
    const cleanPin = pinInput.replace(/\D/g, '').slice(0, 4);
    if (cleanPin.length !== 4) {
      setDeliverModalError(t.delivery.invalidPinError);
      return;
    }

    const needsCodCollection = requiresCodCollection(deliverOrder);
    if (needsCodCollection && !codCollected) {
      setDeliverModalError(t.delivery.cashCollectedRequired);
      return;
    }

    setCompletingDelivery(true);
    setDeliverModalError('');
    setActionFeedback('');
    try {
      const completedId = deliverOrder.id;
      await riderDeliverOrder(completedId, {
        otp: cleanPin,
        ...(needsCodCollection ? { cod_collected: true } : {}),
      });
      riderGps.stop(completedId);
      setDeliverOrder(null);
      setActionFeedback(
        t.delivery.deliveryCompletedSuccess.replace(
          '{id}',
          language === 'ne' ? toNepaliDigits(completedId) : String(completedId),
        ),
      );
      await loadData();
    } catch (error) {
      const message = extractReadableError(error, t.common.error, t.common.networkError);
      const updatedDeliveries = await loadData();
      const updatedOrder = updatedDeliveries?.find((order) => order.id === deliverOrder.id);
      if (updatedDeliveries && !updatedOrder?.allowed_actions?.includes('deliver')) {
        setDeliverOrder(null);
        setPinInput('');
        setCodCollected(false);
        setActionError(message);
      } else {
        if (updatedOrder) setDeliverOrder(updatedOrder);
        setDeliverModalError(message);
      }
    } finally {
      setCompletingDelivery(false);
    }
  };

  const handleCallPhone = (phone?: string) => {
    const clean = (phone || '').trim();
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => {});
  };

  const activeDeliveries = deliveries.filter(
    (d) => d.status === 'packed' || d.status === 'out_for_delivery',
  );
  const completedDeliveries = deliveries.filter(
    (d) => d.status === 'delivered' || d.status === 'cancelled',
  );
  const visibleDeliveries =
    activeTab === 'active' ? activeDeliveries : completedDeliveries;

  const activeCountDisplay =
    language === 'ne'
      ? toNepaliDigits(activeDeliveries.length)
      : String(activeDeliveries.length);
  const completedCountDisplay =
    language === 'ne'
      ? toNepaliDigits(completedDeliveries.length)
      : String(completedDeliveries.length);

  if (loading) {
    return (
      <View style={styles.container}>
        <ScreenHeader
          title={t.delivery.riderDashboardTitle}
          subtitle={t.delivery.riderDashboardSubtitle}
          rightAccessory={<ProfileAvatarButton />}
        />
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  const listHeader = (
    <View style={styles.headerBlock}>
      {profile ? (
        <Card variant="default" padding="md">
          <View style={styles.availabilityRow}>
            <View style={styles.riderProfileLeft}>
              <View style={styles.riderAvatar}>
                <AppIcon
                  name={getVehicleIcon(profile.vehicle_type)}
                  size={ICON_SIZES.md}
                  color={colors.primary}
                />
              </View>
              <View style={styles.riderProfileInfo}>
                <Text numberOfLines={1} style={styles.riderName}>
                  {profile.full_name}
                </Text>
                <Text numberOfLines={1} style={styles.riderVehicleMeta}>
                  {localizeCity(profile.city, language)} ·{' '}
                  {getVehicleLabel(profile.vehicle_type)}
                  {profile.vehicle_number ? ` · ${profile.vehicle_number}` : ''}
                </Text>
                <View style={styles.statusPillRow}>
                  <View
                    style={[
                      styles.availabilityPill,
                      profile.is_available
                        ? styles.availabilityPillOnline
                        : styles.availabilityPillOffline,
                    ]}
                  >
                    <Text
                      style={[
                        styles.availabilityPillText,
                        profile.is_available
                          ? styles.availabilityTextOnline
                          : styles.availabilityTextOffline,
                      ]}
                    >
                      {profile.is_available
                        ? t.delivery.onlineStatus
                        : t.delivery.offlineStatus}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <Switch
              value={profile.is_available}
              onValueChange={handleToggleAvailability}
              disabled={togglingAvailability}
              trackColor={{ false: colors.border, true: colors.success }}
              thumbColor={colors.surface}
            />
          </View>
          <Text style={styles.availabilityHint}>{t.delivery.availabilityHint}</Text>
        </Card>
      ) : null}

      <View style={styles.segmentedRow}>
        {(
          [
            {
              key: 'active' as RiderFilterTab,
              label: t.delivery.tabActive.replace('{count}', activeCountDisplay),
            },
            {
              key: 'completed' as RiderFilterTab,
              label: t.delivery.tabCompleted.replace('{count}', completedCountDisplay),
            },
          ]
        ).map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.segmentBtn,
                selected && styles.segmentBtnActive,
                pressed && styles.pressedFade,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  selected && styles.segmentTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FeedbackBanner message={actionError} variant="error" />
      <FeedbackBanner message={actionFeedback} variant="success" />
    </View>
  );

  const deliverNeedsCod = Boolean(deliverOrder && requiresCodCollection(deliverOrder));
  const deliverAmountText = deliverOrder
    ? formatCurrencyNPR(
        deliverOrder.total,
        t.marketplace.currencyPrefix,
        language,
      )
    : '';

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t.delivery.riderDashboardTitle}
        subtitle={t.delivery.riderDashboardSubtitle}
        rightAccessory={<ProfileAvatarButton />}
      />

      <FlatList
        data={loadError ? [] : visibleDeliveries}
        keyExtractor={(item) => `rider-delivery-${item.id}`}
        ListHeaderComponent={listHeader}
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
          const sharingMode = riderGps.sharing?.orderId === item.id ? riderGps.sharing.mode : null;
          const gpsError = riderGps.error?.orderId === item.id
            ? t.delivery.gpsErrors[riderGps.error.reason]
            : '';
          const isBusy = busyOrderId === item.id;
          const canPickup = item.allowed_actions?.includes('pickup');
          const canDeliver = item.allowed_actions?.includes('deliver');
          const isUnpaidCod = (canPickup || canDeliver) && requiresCodCollection(item);
          const totalDisplay = formatCurrencyNPR(
            item.total,
            t.marketplace.currencyPrefix,
            language,
          );
          const recipient = (item.recipient_name || item.customer_name || '').trim();
          const customerAddr = [
            item.delivery_area,
            item.delivery_landmark,
            item.delivery_address,
            localizeCity(item.delivery_city, language),
          ]
            .map((part) => (part || '').trim())
            .filter(Boolean)
            .join(', ');
          const shopAddr = [
            item.shop_address,
            localizeCity(item.shop_city, language),
          ]
            .map((part) => (part || '').trim())
            .filter(Boolean)
            .join(', ');

          return (
            <Card variant="default" padding="lg" style={styles.deliveryCard}>
              <View style={styles.cardTopRow}>
                <View style={styles.cardTitleCol}>
                  <Text style={styles.orderIdText}>
                    {t.orders.orderNumber.replace(
                      '{id}',
                      language === 'ne' ? toNepaliDigits(item.id) : String(item.id),
                    )}
                  </Text>
                </View>
                <OrderStatusBadge
                  status={item.status}
                  label={t.orders.statuses[item.status]}
                />
              </View>

              {/* Pickup From */}
              <View style={styles.addressBlock}>
                <View style={styles.addressHeaderRow}>
                  <View style={styles.addressLabelWrap}>
                    <AppIcon
                      name="storefront"
                      size={ICON_SIZES.sm}
                      color={colors.secondary}
                    />
                    <Text style={styles.addressOverline}>
                      {t.delivery.pickupFromLabel}
                    </Text>
                  </View>
                  {item.shop_phone ? (
                    <Pressable
                      onPress={() => handleCallPhone(item.shop_phone)}
                      accessibilityRole="button"
                      accessibilityLabel={t.delivery.callShop}
                      style={({ pressed }) => [
                        styles.inlineCallBtn,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <AppIcon name="phone" size={ICON_SIZES.xs} color={colors.secondary} />
                      <Text style={styles.inlineCallText}>{t.delivery.callShop}</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Text style={styles.addressMain}>{item.shop_name}</Text>
                {shopAddr ? (
                  <Text style={styles.addressSub}>{shopAddr}</Text>
                ) : null}
              </View>

              {/* Deliver To */}
              <View style={styles.addressBlock}>
                <View style={styles.addressHeaderRow}>
                  <View style={styles.addressLabelWrap}>
                    <AppIcon
                      name="pin"
                      size={ICON_SIZES.sm}
                      color={colors.primary}
                    />
                    <Text style={styles.addressOverline}>
                      {t.delivery.deliverToLabel}
                    </Text>
                  </View>
                  {item.delivery_phone ? (
                    <Pressable
                      onPress={() => handleCallPhone(item.delivery_phone)}
                      accessibilityRole="button"
                      accessibilityLabel={t.delivery.callCustomer}
                      style={({ pressed }) => [
                        styles.inlineCallBtn,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <AppIcon name="phone" size={ICON_SIZES.xs} color={colors.primary} />
                      <Text style={styles.inlineCallText}>
                        {t.delivery.callCustomer}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {recipient ? (
                  <Text style={styles.addressMain}>{recipient}</Text>
                ) : null}
                <Text style={styles.addressSub}>{customerAddr}</Text>
              </View>

              <OrderItemsSummary
                items={item.items}
                currencyPrefix={t.marketplace.currencyPrefix}
                language={language}
              />

              <View style={styles.footerRow}>
                {isUnpaidCod ? (
                  <View style={styles.collectCodBadge}>
                    <AppIcon name="cash" size={ICON_SIZES.xs} color={colors.warning} />
                    <Text style={styles.collectCodText}>
                      {t.delivery.collectCodAmount.replace('{amount}', totalDisplay)}
                    </Text>
                  </View>
                ) : (
                  <OrderPaymentBadge
                    paymentMethod={item.payment_method}
                    paymentStatus={item.payment_status}
                    isPaid={item.is_paid}
                    labels={paymentBadgeLabels}
                  />
                )}

                <Text style={styles.totalText}>{totalDisplay}</Text>
              </View>

              {item.action_hold ? (
                <FeedbackBanner message={t.orders.actionHolds[item.action_hold]} variant="error" />
              ) : null}

              {canPickup ? (
                <View style={styles.actionsStack}>
                  <Button
                    title={t.delivery.confirmPickup}
                    onPress={() => handleConfirmPickup(item)}
                    variant="primary"
                    fullWidth
                    loading={isBusy}
                    disabled={busyOrderId !== null}
                    icon={
                      <AppIcon
                        name="package"
                        size={ICON_SIZES.sm}
                        color={colors.textOnPrimary}
                      />
                    }
                  />
                </View>
              ) : null}

              {item.status === 'out_for_delivery' ? (
                <View style={styles.actionsStack}>
                  <Button
                    title={sharingMode === 'gps' ? t.delivery.stopLiveGps : t.delivery.shareLiveGps}
                    onPress={() => { void riderGps.toggle(item, 'gps'); }}
                    variant={sharingMode === 'gps' ? 'destructiveOutline' : 'secondary'}
                    fullWidth
                    icon={<AppIcon
                      name="pin"
                      size={ICON_SIZES.sm}
                      color={sharingMode === 'gps' ? colors.errorDark : colors.secondary}
                    />}
                  />
                  <Button
                    title={sharingMode === 'demo' ? t.delivery.stopDemoRide : t.delivery.simulateLiveRide}
                    onPress={() => { void riderGps.toggle(item, 'demo'); }}
                    variant="ghost"
                    style={styles.demoGpsButton}
                  />
                  {gpsError ? (
                    <Text accessibilityLiveRegion="polite" style={styles.gpsError}>{gpsError}</Text>
                  ) : null}
                  {canDeliver ? (
                    <Button
                      title={t.delivery.completeDeliveryPin}
                      onPress={() => openDeliverModal(item)}
                      variant="primary"
                      fullWidth
                      disabled={busyOrderId !== null}
                      icon={
                        <AppIcon
                          name="key-variant"
                          size={ICON_SIZES.sm}
                          color={colors.textOnPrimary}
                        />
                      }
                    />
                  ) : null}
                  <Button
                    title={t.delivery.sendUpdate}
                    onPress={() => openUpdateModal(item)}
                    variant="secondary"
                    fullWidth
                    disabled={busyOrderId !== null}
                    icon={
                      <AppIcon
                        name="navigation"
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
          loadError ? (
            <ErrorState
              message={loadError}
              retryLabel={t.common.retry}
              onRetry={loadData}
              retrying={refreshing}
            />
          ) : (
            <EmptyState
              iconName="motorbike"
              message={
                activeTab === 'active'
                  ? t.delivery.noActiveDeliveries
                  : t.delivery.noCompletedDeliveries
              }
            />
          )
        }
      />

      {/* Send Update Modal */}
      <Modal
        visible={Boolean(updateOrder)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!sendingUpdate) setUpdateOrder(null);
        }}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={styles.modalBackdropTap}
            onPress={() => {
              if (!sendingUpdate) setUpdateOrder(null);
            }}
          />
          <View
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.md },
            ]}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t.delivery.sendUpdateTitle}</Text>
            {updateOrder ? (
              <Text style={styles.sheetSubtitle}>
                {t.delivery.sendUpdateSubtitle.replace(
                  '{id}',
                  language === 'ne'
                    ? toNepaliDigits(updateOrder.id)
                    : String(updateOrder.id),
                )}
              </Text>
            ) : null}

            <FeedbackBanner message={updateModalError} variant="error" />

            <Text style={styles.sheetSectionLabel}>
              {t.delivery.quickCheckpointLabel}
            </Text>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.checkpointChipsWrap}>
                {checkpointOptions.map((opt) => {
                  const selected = selectedCheckpoint === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => setSelectedCheckpoint(opt)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [
                        styles.checkpointChip,
                        selected && styles.checkpointChipActive,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <Text
                        style={[
                          styles.checkpointChipText,
                          selected && styles.checkpointChipTextActive,
                        ]}
                      >
                        {opt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                label={t.delivery.customNoteLabel}
                placeholder={t.delivery.customNotePlaceholder}
                value={customUpdateNote}
                onChangeText={setCustomUpdateNote}
                editable={!sendingUpdate}
              />

              <View style={styles.modalButtonsStack}>
                <Button
                  title={t.delivery.sendUpdateCta}
                  onPress={handleSendUpdate}
                  variant="primary"
                  fullWidth
                  loading={sendingUpdate}
                  disabled={sendingUpdate}
                />
                <Button
                  title={t.common.cancel}
                  onPress={() => setUpdateOrder(null)}
                  variant="ghost"
                  fullWidth
                  disabled={sendingUpdate}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Complete Delivery (PIN) Modal */}
      <Modal
        visible={Boolean(deliverOrder)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!completingDelivery) setDeliverOrder(null);
        }}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={styles.modalBackdropTap}
            onPress={() => {
              if (!completingDelivery) setDeliverOrder(null);
            }}
          />
          <View
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.md },
            ]}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t.delivery.completeDeliveryTitle}</Text>
            {deliverOrder ? (
              <Text style={styles.sheetSubtitle}>
                {t.delivery.completeDeliverySubtitle.replace(
                  '{id}',
                  language === 'ne'
                    ? toNepaliDigits(deliverOrder.id)
                    : String(deliverOrder.id),
                )}
              </Text>
            ) : null}

            <FeedbackBanner message={deliverModalError} variant="error" />

            <TextInput
              label={t.delivery.enterPinLabel}
              placeholder={t.delivery.enterPinPlaceholder}
              value={pinInput}
              onChangeText={(raw) => setPinInput(raw.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              maxLength={4}
              editable={!completingDelivery}
              required
            />

            {deliverNeedsCod ? (
              <Pressable
                onPress={() => setCodCollected((prev) => !prev)}
                disabled={completingDelivery}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: codCollected }}
                style={({ pressed }) => [
                  styles.codToggleRow,
                  codCollected && styles.codToggleRowActive,
                  pressed && styles.pressedFade,
                ]}
              >
                <View style={styles.codToggleLeft}>
                  <AppIcon
                    name="cash"
                    size={ICON_SIZES.md}
                    color={codCollected ? colors.success : colors.warning}
                  />
                  <Text style={styles.codToggleText}>
                    {t.delivery.cashCollectedLabel.replace(
                      '{amount}',
                      deliverAmountText,
                    )}
                  </Text>
                </View>
                <Switch
                  value={codCollected}
                  onValueChange={setCodCollected}
                  disabled={completingDelivery}
                  trackColor={{ false: colors.border, true: colors.success }}
                  thumbColor={colors.surface}
                />
              </Pressable>
            ) : null}

            <View style={styles.modalButtonsStack}>
              <Button
                title={t.delivery.confirmDeliveryCta}
                onPress={handleCompleteDelivery}
                variant="primary"
                fullWidth
                loading={completingDelivery}
                disabled={completingDelivery}
                icon={
                  <AppIcon
                    name="check-circle"
                    size={ICON_SIZES.sm}
                    color={colors.textOnPrimary}
                  />
                }
              />
              <Button
                title={t.common.cancel}
                onPress={() => setDeliverOrder(null)}
                variant="ghost"
                fullWidth
                disabled={completingDelivery}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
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
    headerBlock: {
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    availabilityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    riderProfileLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    riderAvatar: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    riderProfileInfo: {
      flex: 1,
      minWidth: 0,
    },
    riderName: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    riderVehicleMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    statusPillRow: {
      flexDirection: 'row',
      marginTop: SPACING.xs,
    },
    availabilityPill: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    availabilityPillOnline: {
      backgroundColor: colors.successLight,
    },
    availabilityPillOffline: {
      backgroundColor: colors.surfaceElevated,
    },
    availabilityPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    availabilityTextOnline: {
      color: colors.success,
    },
    availabilityTextOffline: {
      color: colors.textSecondary,
    },
    availabilityHint: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.sm,
    },
    segmentedRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    segmentBtn: {
      flex: 1,
      minHeight: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.sm,
    },
    segmentBtnActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    segmentText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    segmentTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    deliveryCard: {
      marginBottom: SPACING.md,
    },
    cardTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    cardTitleCol: {
      flex: 1,
      minWidth: 0,
    },
    orderIdText: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    addressBlock: {
      marginTop: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
    },
    addressHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.xxs,
    },
    addressLabelWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    addressOverline: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    inlineCallBtn: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    inlineCallText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    addressMain: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    addressSub: {
      ...TYPOGRAPHY.body,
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
    collectCodBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.warningLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    collectCodText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.warning,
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
    demoGpsButton: {
      alignSelf: 'flex-start',
    },
    gpsError: {
      ...TYPOGRAPHY.caption,
      color: colors.errorDark,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'flex-end',
    },
    modalBackdropTap: {
      flex: 1,
    },
    sheetCard: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: BORDER_RADIUS.xl,
      borderTopRightRadius: BORDER_RADIUS.xl,
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      maxHeight: '85%',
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
    sheetTitle: {
      ...TYPOGRAPHY.title,
      color: colors.textPrimary,
    },
    sheetSubtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
      marginBottom: SPACING.md,
    },
    sheetSectionLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      marginBottom: SPACING.sm,
    },
    checkpointChipsWrap: {
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    checkpointChip: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    checkpointChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    checkpointChipText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
    },
    checkpointChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    codToggleRow: {
      minHeight: TOUCH_TARGET.min + SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      marginBottom: SPACING.md,
    },
    codToggleRowActive: {
      backgroundColor: colors.successLight,
      borderColor: colors.success,
    },
    codToggleLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    codToggleText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    modalButtonsStack: {
      gap: SPACING.sm,
      marginTop: SPACING.sm,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
