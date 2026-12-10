import { isAxiosError } from 'axios';
import * as Location from 'expo-location';
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { isAuthSessionCurrent } from '../../services/apiClient';
import { riderSendGps } from '../../services/orderService';
import { GpsCoordinates, RiderDeliveryOrder } from '../../types/api';

type SharingMode = 'gps' | 'demo';
type SharingError = 'permission' | 'unavailable' | 'send' | 'demoCity' | 'ineligible';

interface SharingSession {
  orderId: number;
  mode: SharingMode;
  trackingContext: string;
  controller: AbortController;
  watch?: Location.LocationSubscription;
  demoTimer?: ReturnType<typeof setInterval>;
  eligibilityTimer?: ReturnType<typeof setInterval>;
  retryTimer?: ReturnType<typeof setTimeout>;
  expiryTimer?: ReturnType<typeof setTimeout>;
  validUntil: number;
  sending: boolean;
  verifying: boolean;
  lastSampledAt: number;
}

const DEMO_INTERVAL_MS = 4000;
const ELIGIBILITY_POLL_MS = 8000;
const ELIGIBILITY_WINDOW_MS = 15000;
const ELIGIBILITY_RETRY_MS = 1000;

export type DeliveryRefreshResult = RiderDeliveryOrder[] | 'superseded' | undefined;
const DEMO_METERS_PER_SECOND = 8;
const METERS_PER_DEGREE = 111_320;
// East/north waypoints in meters form a short loop around the shop's city center.
const DEMO_WAYPOINTS = [[0, 0], [125, 18], [154, 130], [28, 168], [-24, 66], [0, 0]];
const DEMO_LEGS = DEMO_WAYPOINTS.slice(1).map(([east, north], index) => {
  const [startEast, startNorth] = DEMO_WAYPOINTS[index];
  return { startEast, startNorth, east, north, length: Math.hypot(east - startEast, north - startNorth) };
});
const DEMO_LENGTH = DEMO_LEGS.reduce((length, leg) => length + leg.length, 0);

function simulatePosition(origin: GpsCoordinates, elapsedMs: number): GpsCoordinates {
  let distance = (elapsedMs / 1000 * DEMO_METERS_PER_SECOND) % DEMO_LENGTH;
  for (const leg of DEMO_LEGS) {
    if (distance <= leg.length) {
      const progress = distance / leg.length;
      const east = leg.startEast + progress * (leg.east - leg.startEast);
      const north = leg.startNorth + progress * (leg.north - leg.startNorth);
      const longitudeScale = METERS_PER_DEGREE * Math.cos(origin.latitude * Math.PI / 180);
      return {
        latitude: origin.latitude + north / METERS_PER_DEGREE,
        longitude: origin.longitude + east / longitudeScale,
      };
    }
    distance -= leg.length;
  }
  return origin;
}

function subscribeForeground(listener: () => void) {
  const subscription = AppState.addEventListener('change', listener);
  return () => subscription.remove();
}

export function useTrackingForeground() {
  return useSyncExternalStore(subscribeForeground, () => AppState.currentState === 'active');
}

export function riderTrackingContext(order: RiderDeliveryOrder | undefined): string | null {
  if (order?.status !== 'out_for_delivery' || order.fulfillment_type !== 'delivery'
    || order.delivered_at || order.action_hold || !order.assigned_at || !order.picked_up_at
    || typeof order.tracking_context !== 'string' || !order.tracking_context) return null;
  return order.tracking_context;
}

export function useRiderGps(
  deliveries: RiderDeliveryOrder[],
  authSession: number,
  refreshDeliveries: (signal: AbortSignal) => Promise<DeliveryRefreshResult>,
) {
  const session = useRef<SharingSession | null>(null);
  const orders = useRef(deliveries);
  const mounted = useRef(false);
  const [sharing, setSharing] = useState<Pick<SharingSession, 'orderId' | 'mode'> | null>(null);
  const [error, setError] = useState<{ orderId: number; reason: SharingError } | null>(null);

  const releaseSession = useCallback(() => {
    const active = session.current;
    session.current = null;
    if (!active) return;
    active.controller.abort();
    active.watch?.remove();
    clearInterval(active.demoTimer);
    clearInterval(active.eligibilityTimer);
    clearTimeout(active.retryTimer);
    clearTimeout(active.expiryTimer);
  }, []);

  const stop = useCallback((orderId: number) => {
    if (session.current?.orderId !== orderId) return;
    releaseSession();
    setSharing(null);
    setError(null);
  }, [releaseSession]);

  useLayoutEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', (state) => {
      const active = session.current;
      if (state !== 'active' && active) stop(active.orderId);
    });
    return () => {
      mounted.current = false;
      subscription.remove();
      releaseSession();
    };
  }, [releaseSession, stop]);

  useLayoutEffect(() => {
    orders.current = deliveries;
    const active = session.current;
    if (active && riderTrackingContext(deliveries.find((order) => order.id === active.orderId)) !== active.trackingContext) {
      stop(active.orderId);
    }
  }, [deliveries, stop]);

  const toggle = async (order: RiderDeliveryOrder, mode: SharingMode) => {
    const orderId = order.id;
    if (!mounted.current || AppState.currentState !== 'active' || !isAuthSessionCurrent(authSession)) return;
    if (session.current?.orderId === orderId && session.current.mode === mode) {
      stop(orderId);
      return;
    }
    const trackingContext = riderTrackingContext(order);
    if (!trackingContext || riderTrackingContext(orders.current.find((item) => item.id === orderId)) !== trackingContext) return;

    releaseSession();
    setError(null);
    setSharing({ orderId, mode });
    const active: SharingSession = {
      orderId,
      mode,
      trackingContext,
      controller: new AbortController(),
      validUntil: 0,
      sending: false,
      verifying: false,
      lastSampledAt: 0,
    };
    session.current = active;

    const isCurrent = () => mounted.current && session.current === active
      && !active.controller.signal.aborted && AppState.currentState === 'active'
      && isAuthSessionCurrent(authSession);
    const fail = (reason: SharingError) => {
      if (!isCurrent()) return;
      stop(orderId);
      setError({ orderId, reason });
    };

    const verifyEligibility = async () => {
      if (!isCurrent() || active.verifying) return;
      clearTimeout(active.retryTimer);
      active.verifying = true;
      const deadline = performance.now() + ELIGIBILITY_WINDOW_MS;
      try {
        const latest = await refreshDeliveries(active.controller.signal);
        if (!isCurrent()) return;
        if (latest === 'superseded') {
          // Only a completed eligibility check can start sharing or extend its deadline.
          const remaining = active.validUntil - performance.now();
          if (remaining > ELIGIBILITY_RETRY_MS) {
            active.retryTimer = setTimeout(() => { void verifyEligibility(); }, ELIGIBILITY_RETRY_MS);
          } else if (remaining <= 0) {
            fail('ineligible');
          }
          return;
        }
        const currentOrder = latest?.find((item) => item.id === orderId);
        if (!currentOrder || riderTrackingContext(currentOrder) !== trackingContext || performance.now() >= deadline) {
          fail('ineligible');
          return;
        }
        if (mode === 'gps' && active.watch) {
          const permission = await Location.getForegroundPermissionsAsync();
          if (!isCurrent()) return;
          if (!permission.granted) {
            fail('permission');
            return;
          }
        }
        if (performance.now() >= deadline) {
          fail('ineligible');
          return;
        }
        active.validUntil = deadline;
        clearTimeout(active.expiryTimer);
        active.expiryTimer = setTimeout(() => fail('ineligible'), Math.ceil(deadline - performance.now()));
        return currentOrder;
      } catch {
        fail('ineligible');
      } finally {
        active.verifying = false;
      }
    };

    const send = async (coords: GpsCoordinates, timestamp: number) => {
      if (!isCurrent() || active.sending) return;
      if (performance.now() >= active.validUntil
        || riderTrackingContext(orders.current.find((item) => item.id === orderId)) !== trackingContext) {
        fail('ineligible');
        return;
      }
      if (!(Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180)
        || !Number.isFinite(new Date(timestamp).getTime()) || timestamp <= active.lastSampledAt) return;
      active.sending = true;
      active.lastSampledAt = timestamp;
      try {
        await riderSendGps(orderId, {
          latitude: coords.latitude,
          longitude: coords.longitude,
          sampled_at: new Date(timestamp).toISOString(),
          source: mode === 'demo' ? 'demo' : 'device',
          tracking_context: trackingContext,
        }, { authSession, signal: active.controller.signal });
        if (isCurrent()) setError(null);
      } catch (requestError) {
        if (!isCurrent()) return;
        const status = isAxiosError(requestError) ? requestError.response?.status : undefined;
        if (status === 401 || status === 403 || status === 404 || status === 409) {
          fail('ineligible');
        } else if (status === 400) {
          fail('send');
        } else {
          setError({ orderId, reason: 'send' });
        }
      } finally {
        active.sending = false;
      }
    };

    const eligibleOrder = await verifyEligibility();
    if (!eligibleOrder || !isCurrent()) return;
    active.eligibilityTimer = setInterval(() => { void verifyEligibility(); }, ELIGIBILITY_POLL_MS);

    if (mode === 'demo') {
      const { latitude, longitude } = eligibleOrder.shop_location || {};
      if (typeof latitude !== 'number' || !(Math.abs(latitude) < 90)
        || typeof longitude !== 'number' || !(Math.abs(longitude) <= 180)) {
        fail('demoCity');
        return;
      }
      const origin = { latitude, longitude };
      const startedAt = performance.now();
      void send(origin, Date.now());
      if (isCurrent()) {
        active.demoTimer = setInterval(() => {
          void send(simulatePosition(origin, performance.now() - startedAt), Date.now());
        }, DEMO_INTERVAL_MS);
      }
      return;
    }

    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!isCurrent()) return;
      if (!permission.granted) {
        fail('permission');
        return;
      }
      if (performance.now() >= active.validUntil) {
        fail('ineligible');
        return;
      }
      const watch = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 6000,
          distanceInterval: 10,
        },
        ({ coords, timestamp }) => { void send(coords, timestamp); },
        () => fail('unavailable'),
      );
      if (isCurrent()) active.watch = watch;
      else watch.remove();
    } catch {
      fail('unavailable');
    }
  };

  return { sharing, error, toggle, stop };
}
