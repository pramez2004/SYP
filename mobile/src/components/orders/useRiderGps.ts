import { isAxiosError } from 'axios';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { riderSendGps } from '../../services/orderService';
import { GpsCoordinates, RiderDeliveryOrder } from '../../types/api';

type SharingMode = 'gps' | 'demo';
type SharingError = 'permission' | 'unavailable' | 'send' | 'demoCity';

interface SharingSession {
  orderId: number;
  mode: SharingMode;
  watch?: Location.LocationSubscription;
  timer?: ReturnType<typeof setInterval>;
}

const DEMO_INTERVAL_MS = 4000;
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

export function useRiderGps(deliveries: RiderDeliveryOrder[]) {
  const session = useRef<SharingSession | null>(null);
  const pingInFlight = useRef(false);
  const [sharing, setSharing] = useState<SharingSession | null>(null);
  const [error, setError] = useState<{ orderId: number; reason: SharingError } | null>(null);

  const releaseSession = useCallback(() => {
    const active = session.current;
    session.current = null;
    active?.watch?.remove();
    if (active?.timer != null) clearInterval(active.timer);
  }, []);

  const stop = useCallback((orderId: number) => {
    if (session.current?.orderId !== orderId) return;
    releaseSession();
    setSharing(null);
    setError(null);
  }, [releaseSession]);

  useEffect(() => releaseSession, [releaseSession]);

  useEffect(() => {
    const active = session.current;
    if (active && !deliveries.some(
      (order) => order.id === active.orderId && order.status === 'out_for_delivery',
    )) {
      stop(active.orderId);
    }
  }, [deliveries, stop]);

  const toggle = async (order: RiderDeliveryOrder, mode: SharingMode) => {
    if (session.current?.orderId === order.id && session.current.mode === mode) {
      stop(order.id);
      return;
    }
    releaseSession();
    setError(null);
    const active: SharingSession = { orderId: order.id, mode };
    session.current = active;
    setSharing(active);

    const fail = (reason: SharingError) => {
      if (session.current !== active) return;
      stop(order.id);
      setError({ orderId: order.id, reason });
    };

    const send = async (coords: GpsCoordinates) => {
      // Skip a fix during a slow request to keep writes ordered across sharing modes.
      if (session.current !== active || pingInFlight.current) return;
      pingInFlight.current = true;
      try {
        await riderSendGps(order.id, coords);
        if (session.current === active) setError(null);
      } catch (requestError) {
        if (session.current !== active) return;
        if (isAxiosError(requestError) && [400, 403, 404].includes(requestError.response?.status ?? 0)) {
          fail('send');
        } else {
          setError({ orderId: order.id, reason: 'send' });
        }
      } finally {
        pingInFlight.current = false;
      }
    };

    if (mode === 'demo') {
      const latitude = order.shop_location?.latitude;
      const longitude = order.shop_location?.longitude;
      if (latitude == null || longitude == null) {
        fail('demoCity');
        return;
      }
      const origin = { latitude, longitude };
      const startedAt = performance.now();
      void send(origin);
      active.timer = setInterval(() => {
        void send(simulatePosition(origin, performance.now() - startedAt));
      }, DEMO_INTERVAL_MS);
      return;
    }

    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (session.current !== active) return;
      if (!permission.granted) {
        fail('permission');
        return;
      }
      const watch = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 6000,
          distanceInterval: 10,
        },
        ({ coords }) => { void send(coords); },
        () => fail('unavailable'),
      );
      // Stop, unmount, or a mode change can happen before the native watch resolves.
      if (session.current === active) active.watch = watch;
      else watch.remove();
    } catch {
      fail('unavailable');
    }
  };

  return { sharing, error, toggle, stop };
}
