import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { LiveRiderMap } from '../components/orders/LiveRiderMap';
import {
  ORDER_PROGRESS_STEPS,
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
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { fetchOrderTracking } from '../services/orderService';
import { OrderStatus, OrderTrackingResponse } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';

const ACTIVE_TRACKING_STATUSES: OrderStatus[] = [
  'placed',
  'confirmed',
  'packed',
  'out_for_delivery',
];
const ACTIVE_POLL_INTERVAL_MS = 15000;
const GPS_POLL_INTERVAL_MS = 5000;

export default function OrderTrackingScreen({ route }: any) {
  const orderId: number = route?.params?.orderId;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [tracking, setTracking] = useState<OrderTrackingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const trackingRequest = useRef<AbortController | null>(null);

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

  const loadTracking = useCallback(
    async (silent = false) => {
      if (!orderId) return;
      if (silent && trackingRequest.current) return;
      trackingRequest.current?.abort();
      const controller = new AbortController();
      trackingRequest.current = controller;
      if (!silent) {
        setErrorMessage('');
      }
      try {
        const data = await fetchOrderTracking(orderId, controller.signal);
        if (controller.signal.aborted) return;
        setTracking(data);
        setErrorMessage('');
      } catch (error) {
        if (!silent && !controller.signal.aborted) {
          setErrorMessage(
            extractReadableError(
              error,
              t.common.loadFailed,
              t.common.networkError,
            ),
          );
        }
      } finally {
        if (trackingRequest.current === controller) {
          trackingRequest.current = null;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [orderId, t.common.loadFailed, t.common.networkError],
  );

  useEffect(() => {
    if (!isFocused) return;
    loadTracking(false);
    return () => {
      trackingRequest.current?.abort();
      trackingRequest.current = null;
    };
  }, [isFocused, loadTracking]);

  const currentStatus = tracking?.order_id === orderId ? tracking.status : undefined;
  const isOrderActive = Boolean(
    currentStatus && ACTIVE_TRACKING_STATUSES.includes(currentStatus),
  );
  const pollInterval = currentStatus === 'out_for_delivery'
    ? GPS_POLL_INTERVAL_MS
    : ACTIVE_POLL_INTERVAL_MS;

  useEffect(() => {
    if (!isFocused || !isOrderActive) {
      return;
    }
    const timer = setInterval(() => {
      loadTracking(true);
    }, pollInterval);
    return () => {
      clearInterval(timer);
    };
  }, [isFocused, isOrderActive, loadTracking, pollInterval]);

  const onRefresh = () => {
    setRefreshing(true);
    loadTracking(false);
  };

  const formatTimestamp = (iso?: string | null): string => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const raw = `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}`;
      return language === 'ne' ? toNepaliDigits(raw) : raw;
    } catch {
      return '';
    }
  };

  const formatTimeOnly = (iso?: string | null): string => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const raw = d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      return language === 'ne' ? toNepaliDigits(raw) : raw;
    } catch {
      return '';
    }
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

  const handleCallRider = (phone?: string) => {
    const clean = (phone || '').trim();
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => {});
  };

  const handleViewOnMap = (lat: string, lng: string) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${lat},${lng}`,
    )}`;
    Linking.openURL(url).catch(() => {});
  };

  if (loading || (tracking && tracking.order_id !== orderId && !errorMessage)) {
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

  if (errorMessage || !tracking) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={() => loadTracking(false)}
          retrying={refreshing}
        />
      </View>
    );
  }

  const orderIdDisplay =
    language === 'ne' ? toNepaliDigits(tracking.order_id) : String(tracking.order_id);
  const currentStepIdx = ORDER_PROGRESS_STEPS.indexOf(tracking.status);
  const deliveryPin = tracking.delivery_otp ?? '';
  const showPinCard =
    Array.isArray(tracking.allowed_actions) &&
    tracking.fulfillment_type === 'delivery' &&
    /^[0-9]{4}$/.test(deliveryPin) &&
    (tracking.status === 'packed' || tracking.status === 'out_for_delivery');
  const pinDigits = showPinCard ? deliveryPin.split('') : [];
  const etaDisplay = formatTimeOnly(tracking.estimated_delivery_at);
  const latitude = Number(tracking.delivery_partner?.current_lat ?? NaN);
  const longitude = Number(tracking.delivery_partner?.current_lng ?? NaN);
  const hasCoords = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const showLiveMap = hasCoords
    && (currentStatus === 'packed' || currentStatus === 'out_for_delivery');
  const eventsDesc = [...(tracking.tracking_events || [])].reverse();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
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
      {/* Header Summary Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerTitleCol}>
            <Text style={styles.orderTitle}>
              {t.orders.orderNumber.replace('{id}', orderIdDisplay)}
            </Text>
            {isOrderActive ? (
              <View style={styles.liveRow}>
                <AppIcon
                  name="refresh"
                  size={ICON_SIZES.xs}
                  color={colors.textSecondary}
                />
                <Text style={styles.liveHintText}>
                  {t.delivery.liveRefreshingHint.replace(
                    '{seconds}',
                    language === 'ne'
                      ? toNepaliDigits(pollInterval / 1000)
                      : String(pollInterval / 1000),
                  )}
                </Text>
              </View>
            ) : null}
          </View>
          <OrderStatusBadge
            status={tracking.status}
            label={t.orders.statuses[tracking.status]}
          />
        </View>

        <View style={styles.metaPillsRow}>
          <OrderPaymentBadge
            paymentMethod={tracking.payment_method}
            paymentStatus={tracking.payment_status}
            isPaid={tracking.is_paid}
            labels={paymentBadgeLabels}
          />
          {etaDisplay && isOrderActive ? (
            <View style={styles.etaPill}>
              <AppIcon name="clock" size={ICON_SIZES.xs} color={colors.secondary} />
              <Text style={styles.etaPillText}>
                {t.delivery.estimatedDeliveryLabel}: {etaDisplay}
              </Text>
            </View>
          ) : null}
        </View>

        {tracking.action_hold ? (
          <FeedbackBanner message={t.orders.actionHolds[tracking.action_hold]} variant="error" />
        ) : null}

        {/* 5-Step Progress Bar */}
        {tracking.status === 'cancelled' ? (
          <View style={styles.cancelledBanner}>
            <AppIcon name="alert" size={ICON_SIZES.sm} color={colors.errorDark} />
            <Text style={styles.cancelledText}>{t.orders.statuses.cancelled}</Text>
          </View>
        ) : (
          <View style={styles.progressWrap}>
            {ORDER_PROGRESS_STEPS.map((step, index) => {
              const completed = index <= currentStepIdx;
              const isCurrent = index === currentStepIdx;
              const hasConnector = index < ORDER_PROGRESS_STEPS.length - 1;
              const connectorCompleted = index < currentStepIdx;
              return (
                <View key={step} style={styles.progressStepCol}>
                  <View style={styles.progressNodeRow}>
                    <View
                      style={[
                        styles.progressDot,
                        completed ? styles.progressDotActive : styles.progressDotIdle,
                        isCurrent && styles.progressDotCurrent,
                      ]}
                    >
                      {completed ? (
                        <AppIcon
                          name="check"
                          size={ICON_SIZES.xs}
                          color={colors.textOnPrimary}
                        />
                      ) : null}
                    </View>
                    {hasConnector ? (
                      <View
                        style={[
                          styles.progressLine,
                          connectorCompleted
                            ? styles.progressLineActive
                            : styles.progressLineIdle,
                        ]}
                      />
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={2}
                    maxFontSizeMultiplier={1.25}
                    style={[
                      styles.progressStepLabel,
                      completed && styles.progressStepLabelActive,
                    ]}
                  >
                    {t.orders.statuses[step]}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </Card>

      {/* 4-Digit Delivery Handoff PIN Card */}
      {showPinCard ? (
        <Card variant="default" padding="lg" style={styles.pinCard}>
          <View style={styles.pinHeaderRow}>
            <View style={styles.pinIconBadge}>
              <AppIcon
                name="key-variant"
                size={ICON_SIZES.sm}
                color={colors.statusUpcomingText}
              />
            </View>
            <Text style={styles.pinTitle}>{t.delivery.deliveryPinTitle}</Text>
          </View>

          <View style={styles.pinDigitsRow}>
            {pinDigits.map((digit, idx) => (
              <View key={`pin-${idx}`} style={styles.pinDigitBox}>
                <Text style={styles.pinDigitText}>
                  {language === 'ne' ? toNepaliDigits(digit) : digit}
                </Text>
              </View>
            ))}
          </View>

          <Text style={styles.pinHint}>{t.delivery.deliveryPinHint}</Text>
        </Card>
      ) : null}

      {showLiveMap ? (
        <LiveRiderMap
          latitude={latitude}
          longitude={longitude}
          shopLocation={tracking.shop_location}
          lastUpdatedAt={tracking.delivery_partner?.last_location_updated_at}
          isFocused={isFocused}
        />
      ) : null}

      {/* Assigned Rider Card */}
      {tracking.delivery_partner ? (
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <View style={styles.riderHeaderRow}>
            <View style={styles.riderAvatar}>
              <AppIcon
                name={getVehicleIcon(tracking.delivery_partner.vehicle_type)}
                size={ICON_SIZES.md}
                color={colors.primary}
              />
            </View>
            <View style={styles.riderInfoCol}>
              <Text style={styles.riderOverline}>
                {t.delivery.assignedRiderLabel}
              </Text>
              <Text style={styles.riderName}>
                {tracking.delivery_partner.name}
              </Text>
              <Text style={styles.riderMeta}>
                {getVehicleLabel(tracking.delivery_partner.vehicle_type)}
                {tracking.delivery_partner.vehicle_number
                  ? ` · ${tracking.delivery_partner.vehicle_number}`
                  : ''}
              </Text>
              {tracking.delivery_partner.phone ? (
                <Text style={styles.riderPhone}>
                  {language === 'ne'
                    ? toNepaliDigits(tracking.delivery_partner.phone)
                    : tracking.delivery_partner.phone}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.riderActionsRow}>
            {tracking.delivery_partner.phone ? (
              <View style={styles.riderActionBtnWrap}>
                <Button
                  title={t.delivery.callRider}
                  onPress={() => handleCallRider(tracking.delivery_partner?.phone)}
                  variant="primary"
                  fullWidth
                  icon={
                    <AppIcon
                      name="phone"
                      size={ICON_SIZES.sm}
                      color={colors.textOnPrimary}
                    />
                  }
                />
              </View>
            ) : null}
            {hasCoords && !showLiveMap ? (
              <View style={styles.riderActionBtnWrap}>
                <Button
                  title={t.delivery.viewOnMap}
                  onPress={() =>
                    handleViewOnMap(
                      tracking.delivery_partner?.current_lat || '',
                      tracking.delivery_partner?.current_lng || '',
                    )
                  }
                  variant="secondary"
                  fullWidth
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
          </View>
        </Card>
      ) : tracking.status !== 'cancelled' && tracking.status !== 'delivered' ? (
        <Card variant="default" padding="md" style={styles.sectionCard}>
          <View style={styles.infoNoteRow}>
            <AppIcon
              name={tracking.fulfillment_type === 'pickup' ? 'storefront' : 'info'}
              size={ICON_SIZES.sm}
              color={colors.secondary}
            />
            <Text style={styles.infoNoteText}>
              {tracking.fulfillment_type === 'pickup'
                ? t.delivery.pickupOrderTrackingNote
                : t.delivery.riderNotAssignedYet}
            </Text>
          </View>
        </Card>
      ) : null}

      {/* Chronological Tracking Timeline */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <View style={styles.timelineHeaderRow}>
          <AppIcon
            name="map-marker-path"
            size={ICON_SIZES.md}
            color={colors.secondary}
          />
          <Text style={styles.timelineTitle}>{t.delivery.timelineTitle}</Text>
        </View>

        {eventsDesc.length === 0 ? (
          <EmptyState iconName="clock" message={t.delivery.noTimelineEvents} />
        ) : (
          <View style={styles.timelineList}>
            {eventsDesc.map((event, index) => {
              const isLatest = index === 0;
              const isLast = index === eventsDesc.length - 1;
              return (
                <View key={event.id} style={styles.timelineRow}>
                  <View style={styles.timelineRail}>
                    <View
                      style={[
                        styles.timelineDot,
                        isLatest ? styles.timelineDotLatest : styles.timelineDotPast,
                      ]}
                    />
                    {!isLast ? <View style={styles.timelineConnector} /> : null}
                  </View>
                  <View style={styles.timelineContent}>
                    <View style={styles.timelineTopLine}>
                      <Text
                        style={[
                          styles.timelineEventTitle,
                          isLatest && styles.timelineEventTitleLatest,
                        ]}
                      >
                        {event.title}
                      </Text>
                      <Text style={styles.timelineTime}>
                        {formatTimestamp(event.created_at)}
                      </Text>
                    </View>
                    {event.description ? (
                      <Text style={styles.timelineDesc}>{event.description}</Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </Card>
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors, _isDark: boolean) {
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
    scrollContent: {
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    sectionCard: {
      marginBottom: SPACING.xs,
    },
    headerTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    headerTitleCol: {
      flex: 1,
      minWidth: 0,
    },
    orderTitle: {
      ...TYPOGRAPHY.title,
      color: colors.textPrimary,
    },
    liveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.xxs,
    },
    liveHintText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    metaPillsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
    },
    etaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    etaPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
    },
    cancelledBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.errorLight,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      marginTop: SPACING.md,
    },
    cancelledText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.errorDark,
    },
    progressWrap: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: SPACING.md,
      paddingTop: SPACING.md,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    progressStepCol: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
    },
    progressNodeRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.xs,
    },
    progressDot: {
      width: COMPONENT_SIZES.checkboxSize,
      height: COMPONENT_SIZES.checkboxSize,
      borderRadius: BORDER_RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2,
    },
    progressDotActive: {
      backgroundColor: colors.success,
    },
    progressDotCurrent: {
      backgroundColor: colors.primary,
    },
    progressDotIdle: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.border,
    },
    progressLine: {
      position: 'absolute',
      left: '50%',
      right: '-50%',
      height: COMPONENT_SIZES.stepLineThickness,
      zIndex: 1,
    },
    progressLineActive: {
      backgroundColor: colors.success,
    },
    progressLineIdle: {
      backgroundColor: colors.border,
    },
    progressStepLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      textAlign: 'center',
      paddingHorizontal: 2,
    },
    progressStepLabelActive: {
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    pinCard: {
      backgroundColor: colors.medallionBg,
      borderColor: colors.medallionRing,
      borderWidth: BORDER_WIDTH.medium,
      marginBottom: SPACING.xs,
    },
    pinHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    pinIconBadge: {
      width: 34,
      height: 34,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pinTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.statusUpcomingText,
      flex: 1,
    },
    pinDigitsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: SPACING.sm,
      marginVertical: SPACING.sm,
    },
    pinDigitBox: {
      minWidth: 52,
      minHeight: 56,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.sm,
    },
    pinDigitText: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.bold,
    },
    pinHint: {
      ...TYPOGRAPHY.body,
      color: colors.statusUpcomingText,
      textAlign: 'center',
    },
    riderHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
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
    riderInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    riderOverline: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    riderName: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    riderMeta: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    riderPhone: {
      ...TYPOGRAPHY.body,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.semibold,
      marginTop: SPACING.xxs,
    },
    riderActionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginTop: SPACING.md,
    },
    riderActionBtnWrap: {
      flex: 1,
      minWidth: COMPONENT_SIZES.roleOptionMinWidth,
    },
    infoNoteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    infoNoteText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    timelineHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    timelineTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    timelineList: {
      gap: SPACING.xs,
    },
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: SPACING.sm,
    },
    timelineRail: {
      width: COMPONENT_SIZES.checkboxSize,
      alignItems: 'center',
    },
    timelineDot: {
      width: 12,
      height: 12,
      borderRadius: BORDER_RADIUS.full,
      marginTop: SPACING.xs,
    },
    timelineDotLatest: {
      backgroundColor: colors.primary,
    },
    timelineDotPast: {
      backgroundColor: colors.success,
    },
    timelineConnector: {
      flex: 1,
      width: COMPONENT_SIZES.ritualLineWidth,
      backgroundColor: colors.border,
      marginTop: SPACING.xs,
      minHeight: SPACING.lg,
    },
    timelineContent: {
      flex: 1,
      minWidth: 0,
      paddingBottom: SPACING.md,
    },
    timelineTopLine: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: SPACING.xs,
    },
    timelineEventTitle: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    timelineEventTitleLatest: {
      color: colors.primary,
      fontWeight: FONT_WEIGHTS.bold,
    },
    timelineTime: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    timelineDesc: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
  });
}
