import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { BORDER_RADIUS, ICON_SIZES, SPACING, TYPOGRAPHY } from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { GpsCoordinates, ShopLocation } from '../../types/api';
import { toNepaliDigits } from '../../utils/bsCalendar';
import { AppIcon, Button } from '../ui';
import { useReducedMotion } from '../ui/useReducedMotion';

const OSM_COPYRIGHT = 'https://www.openstreetmap.org/copyright';
const LIVE_FIX_MAX_AGE_SECONDS = 30;

// A stable source keeps the WebView and its viewport intact between GPS fixes.
const MAP_SOURCE = {
  html: `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src data: https://unpkg.com https://tile.openstreetmap.org">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
  <style>
    html, body, #map { width: 100%; height: 100%; margin: 0; }
    .shop-pin {
      display: block; width: 19px; height: 19px; margin: 2px;
      background: crimson; border: 2px solid white;
      border-radius: 50% 50% 50% 0; transform: rotate(-45deg);
      box-shadow: 0 1px 4px rgba(0, 0, 0, .45);
    }
    .shop-pin::after {
      content: ''; position: absolute; inset: 5px; border-radius: 50%; background: white;
    }
    .rider-pin {
      position: absolute; inset: 5px; background: #076c49;
      border: 2px solid white; border-radius: 50%; box-shadow: 0 1px 3px rgba(0, 0, 0, .5);
    }
    .rider-pulse {
      position: absolute; inset: 0; background: #087f5b; border-radius: 50%;
      animation: pulse 1.8s ease-out infinite;
    }
    .reduce-motion .rider-pulse { animation: none; opacity: .25; }
    @keyframes pulse { from { opacity: .65; transform: scale(.7); } to { opacity: 0; transform: scale(1.7); } }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const send = (message) => window.ReactNativeWebView.postMessage(message);
    if (!window.L) {
      send('error');
    } else {
      const map = L.map('map');
      map.attributionControl.setPrefix(false);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="${OSM_COPYRIGHT}">OpenStreetMap</a> contributors'
      }).addTo(map);
      let anyTileLoaded = false;
      tiles.once('tileload', () => {
        anyTileLoaded = true;
        send('tiles-ready');
      });
      tiles.on('load', () => {
        if (!anyTileLoaded) send('tiles-error');
      });
      const shopIcon = L.divIcon({
        className: '', html: '<span class="shop-pin"></span>',
        iconSize: [24, 28], iconAnchor: [14, 27]
      });
      const riderIcon = L.divIcon({
        className: '', html: '<span class="rider-pulse"></span><span class="rider-pin"></span>',
        iconSize: [27, 27], iconAnchor: [13, 13]
      });
      let shopMarker, riderMarker, route, animation, destination;
      let followRider = true;
      for (const event of ['pointerdown', 'wheel', 'keydown']) {
        map.getContainer().addEventListener(event, () => { followRider = false; });
      }

      function label(marker, text) {
        const span = document.createElement('span');
        span.textContent = text;
        if (marker.getTooltip()) marker.setTooltipContent(span);
        else marker.bindTooltip(span);
        marker.getElement().setAttribute('aria-label', text);
      }

      window.updateRiderMap = ({ rider, shop, labels, reduceMotion, colors }) => {
        document.body.classList.toggle('reduce-motion', reduceMotion);
        map.getContainer().style.backgroundColor = colors.background;
        map.getContainer().setAttribute('aria-label', labels.map);
        for (const [control, title] of [['zoom-in', labels.zoomIn], ['zoom-out', labels.zoomOut]]) {
          const button = map.getContainer().querySelector('.leaflet-control-' + control);
          button.title = title;
          button.setAttribute('aria-label', title);
        }

        const target = L.latLng(rider);
        const firstFix = !riderMarker;
        if (firstFix) {
          if (shop) map.fitBounds([shop, rider], { padding: [28, 28], maxZoom: 16 });
          else map.setView(rider, 16);
          riderMarker = L.marker(rider, { icon: riderIcon, zIndexOffset: 100 }).addTo(map);
        }
        label(riderMarker, labels.rider);

        if (shop) {
          if (!shopMarker) {
            shopMarker = L.marker(shop, { icon: shopIcon }).addTo(map);
            route = L.polyline([], { dashArray: '6 7', weight: 3 }).addTo(map);
          }
          shopMarker.setLatLng(shop);
          label(shopMarker, labels.shop);
          route.setStyle({ color: colors.route });
          route.setLatLngs([shop, riderMarker.getLatLng()]);
        } else if (shopMarker) {
          shopMarker.remove();
          route.remove();
          shopMarker = route = undefined;
        }

        if (!reduceMotion && destination && destination.equals(target, 0)) return;
        destination = target;
        cancelAnimationFrame(animation);
        if (followRider && !firstFix) {
          map.panInside(target, { padding: L.point(28, 28), animate: !reduceMotion });
        }
        const start = riderMarker.getLatLng();
        const move = (position) => {
          riderMarker.setLatLng(position);
          if (route) route.setLatLngs([shopMarker.getLatLng(), position]);
        };
        if (reduceMotion || start.equals(target, 0)) {
          move(target);
          return;
        }

        const startedAt = performance.now();
        const tick = (now) => {
          const progress = Math.min(1, (now - startedAt) / 850);
          const eased = progress * (2 - progress);
          move([
            start.lat + (target.lat - start.lat) * eased,
            start.lng + (target.lng - start.lng) * eased
          ]);
          if (progress < 1) animation = requestAnimationFrame(tick);
        };
        animation = requestAnimationFrame(tick);
      };
      send('ready');
    }
  </script>
</body>
</html>`,
};

interface LiveRiderMapProps extends GpsCoordinates {
  shopLocation?: ShopLocation;
  lastUpdatedAt?: string | null;
  isFocused: boolean;
}

export function LiveRiderMap({
  latitude,
  longitude,
  shopLocation,
  lastUpdatedAt,
  isFocused,
}: LiveRiderMapProps) {
  const { colors, isDark } = useTheme();
  const { t, language } = useLanguage();
  const reduceMotion = useReducedMotion();
  const webView = useRef<WebView<object>>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const shopLat = shopLocation?.latitude;
  const shopLng = shopLocation?.longitude;
  const { liveMapLabel, liveMapRiderPin, liveMapShopPin, liveMapZoomIn, liveMapZoomOut } = t.delivery;

  useEffect(() => {
    if (!isFocused || !lastUpdatedAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isFocused, lastUpdatedAt]);

  useEffect(() => {
    if (!mapReady) return;
    const payload = JSON.stringify({
      rider: [latitude, longitude],
      shop: shopLat != null && shopLng != null ? [shopLat, shopLng] : null,
      labels: {
        map: liveMapLabel, rider: liveMapRiderPin, shop: liveMapShopPin,
        zoomIn: liveMapZoomIn, zoomOut: liveMapZoomOut,
      },
      reduceMotion,
      colors: { background: colors.surfaceElevated, route: isDark ? colors.primaryDark : colors.primary },
    });
    webView.current?.injectJavaScript(`window.updateRiderMap?.(${payload}); true;`);
  }, [
    mapReady, latitude, longitude, shopLat, shopLng, liveMapLabel, liveMapRiderPin,
    liveMapShopPin, liveMapZoomIn, liveMapZoomOut, reduceMotion, colors, isDark,
  ]);

  const timestamp = lastUpdatedAt ? Date.parse(lastUpdatedAt) : NaN;
  const age = Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 1000)) : null;
  const isLive = age !== null && age <= LIVE_FIX_MAX_AGE_SECONDS;
  const formatCount = (value: number) => language === 'ne' ? toNepaliDigits(value) : String(value);
  let status = t.delivery.liveMapLastKnown;
  if (age !== null) {
    const relativeAge = age < 60
      ? t.delivery.liveMapSecondsAgo.replace('{count}', formatCount(age))
      : age < 3600
        ? t.delivery.liveMapMinutesAgo.replace('{count}', formatCount(Math.floor(age / 60)))
        : t.delivery.liveMapHoursAgo.replace('{count}', formatCount(Math.floor(age / 3600)));
    status = (isLive ? t.delivery.liveMapFresh : t.delivery.liveMapStale)
      .replace('{age}', relativeAge);
  }

  const openGoogleMaps = () => {
    const query = encodeURIComponent(`${latitude},${longitude}`);
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`).catch(() => {});
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.header, { backgroundColor: isDark ? colors.surfaceElevated : colors.surface }]}>
        <View style={[styles.status, { backgroundColor: isLive ? colors.successLight : colors.background }]}>
          <View style={[styles.dot, { backgroundColor: isLive ? colors.success : colors.textMuted }]} />
          <Text style={[styles.statusText, { color: isLive ? colors.success : colors.textSecondary }]}>
            {status}
          </Text>
        </View>
        <Button
          title={t.delivery.openGoogleMaps}
          onPress={openGoogleMaps}
          variant="ghost"
          icon={<AppIcon name="navigation" size={ICON_SIZES.xs} color={colors.primary} />}
        />
      </View>
      <View style={[styles.map, { backgroundColor: colors.surfaceElevated }]}>
        <WebView<object>
          ref={webView}
          source={MAP_SOURCE}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={({ url }) => {
            if (url === 'about:blank') return true;
            if (url === OSM_COPYRIGHT) Linking.openURL(url).catch(() => {});
            return false;
          }}
          applicationNameForUserAgent="ChaadBaad"
          allowFileAccess={false}
          setSupportMultipleWindows={false}
          nestedScrollEnabled
          accessibilityLabel={liveMapLabel}
          onError={() => setMapError(true)}
          onMessage={({ nativeEvent: { data } }) => {
            if (data === 'ready') setMapReady(true);
            if (data === 'error') setMapError(true);
            if (data === 'tiles-ready') setTilesFailed(false);
            if (data === 'tiles-error') setTilesFailed(true);
          }}
        />
        {mapError || !mapReady ? (
          <View style={[styles.overlay, { backgroundColor: colors.surfaceElevated }]}>
            {mapError ? (
              <Text style={{ color: colors.textSecondary }}>{t.delivery.liveMapUnavailable}</Text>
            ) : (
              <ActivityIndicator color={colors.primary} accessibilityLabel={t.common.loading} />
            )}
          </View>
        ) : tilesFailed ? (
          <Text pointerEvents="none" style={[styles.tileNotice, {
            backgroundColor: colors.surface, color: colors.textSecondary,
          }]}>
            {t.delivery.liveMapUnavailable}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    maxWidth: '100%',
  },
  statusText: { ...TYPOGRAPHY.caption, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: BORDER_RADIUS.full },
  map: { height: 230, overflow: 'hidden' },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  tileNotice: {
    ...TYPOGRAPHY.caption,
    position: 'absolute',
    alignSelf: 'center',
    top: SPACING.sm,
    padding: SPACING.xs,
    borderRadius: BORDER_RADIUS.xs,
  },
});
