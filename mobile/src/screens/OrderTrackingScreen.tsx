import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import {
  AppState,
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
import { useTrackingForeground } from '../components/orders/useRiderGps';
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
import { useAuth } from '../context/AuthContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import { fetchOrderTracking } from '../services/orderService';
import { GpsCoordinates, OrderStatus, OrderTrackingResponse, RiderLocationSource } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';

const PRE_PICKUP_STATUSES: OrderStatus[] = ['placed', 'confirmed', 'packed'];
const ACTIVE_POLL_INTERVAL_MS = 15000;
const GPS_POLL_INTERVAL_MS = 5000;
const MAX_LOCATION_AGE_MS = 30000;

type TrackingMetadata = Omit<OrderTrackingResponse, 'location'>;
type RiderMarker = GpsCoordinates & { source: RiderLocationSource; deadline: number; identity: string };

function readMarker(data: OrderTrackingResponse, requestStartedAt: number): RiderMarker | null {
  const { location } = data;
  if (!location || data.tracking_state !== 'live' || data.status !== 'out_for_delivery'
    || data.fulfillment_type !== 'delivery' || !data.assigned_at || !data.picked_up_at
    || data.delivered_at || data.action_hold
    || (location.source !== 'device' && location.source !== 'demo')) return null;

  if (typeof location.latitude !== 'string' || !location.latitude.trim()
    || typeof location.longitude !== 'string' || !location.longitude.trim()) return null;
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;

  const serverTime = Date.parse(data.server_time);
  const sampledAt = Date.parse(location.sampled_at);
  const receivedAt = Date.parse(location.received_at);
  const expiresAt = Date.parse(location.expires_at);
  // Use the request start to count transport delay, and round down server sub-millisecond precision.
  const remaining = Math.min(expiresAt, Math.min(sampledAt, receivedAt) + MAX_LOCATION_AGE_MS)
    - serverTime - 1;
  if (!Number.isFinite(remaining) || remaining <= 0) return null;

  return {
    latitude,
    longitude,
    source: location.source,
    deadline: requestStartedAt + Math.min(remaining, MAX_LOCATION_AGE_MS),
    identity: JSON.stringify([data.assigned_at, location.sampled_at, location.received_at, location.expires_at]),
  };
}

export default function OrderTrackingScreen({ route }: { route: { params: { orderId: number; personal?: boolean } } }) {
  const orderId = route.params?.orderId;
  const isFocused = useIsFocused();
  const isForeground = useTrackingForeground();
  const { user, authSession } = useAuth();
  if (!user || !isFocused || !isForeground || !isAuthSessionCurrent(authSession)
    || !orderId || !Number.isSafeInteger(orderId) || orderId < 1) return null;

  return (
    <OrderTrackingContent
      key={JSON.stringify([authSession, user.id, user.role, orderId, route.params.personal])}
      authSession={authSession}
      orderId={orderId}
      isBuyerView={route.params.personal === true || user.role === 'customer'}
    />
  );
}

function OrderTrackingContent({ orderId, authSession, isBuyerView }: {
  orderId: number;
  authSession: number;
  isBuyerView: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [tracking, setTracking] = useState<TrackingMetadata | null>(null);
  const [marker, setMarker] = useState<RiderMarker | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const trackingRequest = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const lastDeadline = useRef<Pick<RiderMarker, 'identity' | 'deadline'> | null>(null);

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
      if (!mounted.current || AppState.currentState !== 'active' || !isAuthSessionCurrent(authSession)) return;
      if (silent && trackingRequest.current) return;
      trackingRequest.current?.abort();
      const controller = new AbortController();
      trackingRequest.current = controller;
      if (!silent) {
        setErrorMessage('');
      }
      const startedAt = performance.now();
      const isCurrent = () => mounted.current && !controller.signal.aborted
        && trackingRequest.current === controller && isAuthSessionCurrent(authSession)
        && AppState.currentState === 'active';
      try {
        const data = await fetchOrderTracking(orderId, {
          authSession, signal: controller.signal,
          params: isBuyerView ? { scope: 'personal' } : undefined,
        });
        if (!isCurrent()) return;
        if (data.order_id !== orderId) {
          setTracking(null);
          setMarker(null);
          setErrorMessage(t.common.loadFailed);
          return;
        }

        const { location: _location, ...metadata } = data;
        const nextMarker = isBuyerView ? readMarker(data, startedAt) : null;
        if (nextMarker) {
          if (lastDeadline.current?.identity === nextMarker.identity) {
            nextMarker.deadline = Math.min(nextMarker.deadline, lastDeadline.current.deadline);
          }
          lastDeadline.current = { identity: nextMarker.identity, deadline: nextMarker.deadline };
        }
        setMarker(nextMarker && performance.now() < nextMarker.deadline ? nextMarker : null);
        setTracking(metadata);
        setErrorMessage('');
      } catch (error) {
        if (!isCurrent()) return;
        const status = isAxiosError(error) ? error.response?.status : undefined;
        const denied = status === 401 || status === 403 || status === 404 || status === 409;
        if (denied) {
          setTracking(null);
          setMarker(null);
        }
        if (denied || !silent) {
          setErrorMessage(
            extractReadableError(
              error,
              t.common.loadFailed,
              t.common.networkError,
            ),
          );
        }
      } finally {
        if (isCurrent()) {
          trackingRequest.current = null;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [authSession, isBuyerView, orderId, t.common.loadFailed, t.common.networkError],
  );

  useLayoutEffect(() => {
    mounted.current = true;
    void loadTracking(false);
    return () => {
      mounted.current = false;
      trackingRequest.current?.abort();
      trackingRequest.current = null;
    };
  }, [loadTracking]);

  useEffect(() => {
    if (!marker) return;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      const remaining = marker.deadline - performance.now();
      if (remaining <= 0) setMarker((current) => current === marker ? null : current);
      else timer = setTimeout(expire, Math.ceil(remaining));
    };
    expire();
    return () => clearTimeout(timer);
  }, [marker]);

  const currentStatus = tracking?.status;
  const beforePickup = currentStatus !== undefined && PRE_PICKUP_STATUSES.includes(currentStatus);
  const trackingState = tracking?.tracking_state;
  const trackingEligible = isBuyerView && tracking?.fulfillment_type === 'delivery'
    && currentStatus === 'out_for_delivery' && !tracking.action_hold && !tracking.delivered_at
    && (trackingState === 'live' || trackingState === 'stale' || trackingState === 'unavailable');
  const pollInterval = trackingEligible ? GPS_POLL_INTERVAL_MS : beforePickup ? ACTIVE_POLL_INTERVAL_MS : null;

  useEffect(() => {
    if (!pollInterval) return;
    const timer = setInterval(() => {
      loadTracking(true);
    }, pollInterval);
    return () => {
      clearInterval(timer);
    };
  }, [loadTracking, pollInterval]);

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
    if (!mounted.current || AppState.currentState !== 'active' || !isAuthSessionCurrent(authSession)) return;
    const clean = (phone || '').trim();
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => {});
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
  const activeDeliveryStatus = currentStatus === 'packed' || currentStatus === 'out_for_delivery';
  const riderPhone = activeDeliveryStatus ? tracking.delivery_partner?.phone : undefined;
  const visibleMarker = marker && trackingEligible && performance.now() < marker.deadline ? marker : null;
  let locationStatus = t.delivery.trackingLocationUnavailable;
  if (trackingState === 'ended' || currentStatus === 'delivered' || currentStatus === 'cancelled') {
    locationStatus = t.delivery.trackingLocationEnded;
  } else if (trackingState === 'live' || trackingState === 'stale') {
    locationStatus = t.delivery.trackingLocationStale;
  } else if (beforePickup) {
    locationStatus = t.delivery.trackingLocationBeforePickup;
  }
  const checkpointLabels = {
    picked_up: t.delivery.checkpointPickedUp,
    on_the_way: t.delivery.checkpointOnTheWay,
    almost_there: t.delivery.checkpointAlmostThere,
    arrived: t.delivery.checkpointArrived,
  };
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
            {pollInterval ? (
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
          {etaDisplay && (beforePickup || activeDeliveryStatus) ? (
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

      {visibleMarker ? (
        <LiveRiderMap
          latitude={visibleMarker.latitude}
          longitude={visibleMarker.longitude}
          shopLocation={tracking.shop_location}
          source={visibleMarker.source}
        />
      ) : isBuyerView && tracking.fulfillment_type === 'delivery' ? (
        <Card variant="default" padding="md" style={styles.sectionCard}>
          <Text accessibilityLiveRegion="polite" style={styles.infoNoteText}>{locationStatus}</Text>
        </Card>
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
              {riderPhone ? (
                <Text style={styles.riderPhone}>
                  {language === 'ne' ? toNepaliDigits(riderPhone) : riderPhone}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.riderActionsRow}>
            {riderPhone ? (
              <View style={styles.riderActionBtnWrap}>
                <Button
                  title={t.delivery.callRider}
                  onPress={() => handleCallRider(riderPhone)}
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
              const isCheckpoint = event.event_type === 'location_update';
              const description = isCheckpoint
                ? (event.checkpoint_code && Object.hasOwn(checkpointLabels, event.checkpoint_code)
                  ? checkpointLabels[event.checkpoint_code] : '')
                : event.description;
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
                        {isCheckpoint ? t.delivery.trackingCheckpointUpdate : event.title}
                      </Text>
                      <Text style={styles.timelineTime}>
                        {formatTimestamp(event.created_at)}
                      </Text>
                    </View>
                    {description ? (
                      <Text style={styles.timelineDesc}>{description}</Text>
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
