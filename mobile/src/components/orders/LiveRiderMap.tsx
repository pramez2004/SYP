import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BORDER_RADIUS, BORDER_WIDTH, FONT_WEIGHTS, ICON_SIZES, SPACING, TYPOGRAPHY } from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { GpsCoordinates, RiderLocationSource, ShopLocation } from '../../types/api';
import { AppIcon, Card } from '../ui';

const METERS_PER_DEGREE = 111_320;
const MARKER_SIZE = ICON_SIZES.xl;
const FRAME_PADDING_PERCENT = 12;

interface LiveRiderMapProps extends GpsCoordinates {
  shopLocation?: ShopLocation;
  source: RiderLocationSource;
}

export function LiveRiderMap({ latitude, longitude, shopLocation, source }: LiveRiderMapProps) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const shopLat = shopLocation?.latitude;
  const shopLng = shopLocation?.longitude;
  const hasShop = typeof shopLat === 'number' && Math.abs(shopLat) <= 90
    && typeof shopLng === 'number' && Math.abs(shopLng) <= 180;
  const north = hasShop ? (latitude - shopLat) * METERS_PER_DEGREE : 0;
  const longitudeDelta = hasShop ? ((longitude - shopLng + 540) % 360) - 180 : 0;
  const east = hasShop
    ? longitudeDelta * METERS_PER_DEGREE * Math.cos(shopLat * Math.PI / 180)
    : 0;
  const halfSpan = Math.max(240, Math.abs(north), Math.abs(east));
  const markerOffset = 50 - FRAME_PADDING_PERCENT;
  const left = 50 + markerOffset * east / halfSpan;
  const top = 50 - markerOffset * north / halfSpan;
  const status = source === 'demo' ? t.delivery.trackingLocationDemo : t.delivery.trackingLocationLive;

  return (
    <Card variant="default" padding="md">
      <Text accessibilityLiveRegion="polite" style={[styles.status, { color: colors.textPrimary }]}>
        {status}
      </Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        {hasShop ? t.delivery.trackingLocationSchematic : t.delivery.trackingLocationNoShop}
      </Text>
      <View
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.plot, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
      >
        <View style={[styles.northSouth, { backgroundColor: colors.border }]} />
        <View style={[styles.eastWest, { backgroundColor: colors.border }]} />
        {hasShop ? (
          <View style={[styles.marker, { top: '50%', left: '50%', backgroundColor: colors.surface }]}>
            <AppIcon name="storefront" size={ICON_SIZES.sm} color={colors.secondary} />
          </View>
        ) : null}
        <View style={[
          styles.marker,
          { top: `${top}%`, left: `${left}%`, backgroundColor: colors.primary },
        ]}>
          <AppIcon name="motorbike" size={ICON_SIZES.sm} color={colors.textOnPrimary} />
        </View>
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <AppIcon name="motorbike" size={ICON_SIZES.sm} color={colors.primary} />
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{t.delivery.liveMapRiderPin}</Text>
        </View>
        {hasShop ? (
          <View style={styles.legendItem}>
            <AppIcon name="storefront" size={ICON_SIZES.sm} color={colors.secondary} />
            <Text style={[styles.caption, { color: colors.textSecondary }]}>{t.delivery.liveMapShopPin}</Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  status: { ...TYPOGRAPHY.body, fontWeight: FONT_WEIGHTS.semibold },
  caption: { ...TYPOGRAPHY.caption, flexShrink: 1 },
  plot: {
    marginVertical: SPACING.sm,
    aspectRatio: 1.7,
    minHeight: ICON_SIZES.xl * 4,
    borderWidth: BORDER_WIDTH.hairline,
    borderRadius: BORDER_RADIUS.md,
    overflow: 'hidden',
  },
  northSouth: { position: 'absolute', left: '50%', height: '100%', width: BORDER_WIDTH.hairline },
  eastWest: { position: 'absolute', top: '50%', width: '100%', height: BORDER_WIDTH.hairline },
  marker: {
    position: 'absolute',
    width: MARKER_SIZE,
    height: MARKER_SIZE,
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateX: -MARKER_SIZE / 2 }, { translateY: -MARKER_SIZE / 2 }],
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, maxWidth: '100%' },
});
