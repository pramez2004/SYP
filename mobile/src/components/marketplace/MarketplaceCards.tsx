import React, { memo, useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppIcon } from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Product, ShopSummary } from '../../types/api';
import { toNepaliDigits } from '../../utils/bsCalendar';
import {
  computeDiscountPercent,
  formatCurrencyNPR,
  formatQuantity,
  getLocalizedProductName,
  getLocalizedProductShortDescription,
  localizeCity,
} from '../../utils/marketplaceUtils';
import { MarketplaceImage } from './MarketplaceImage';

export interface ProductCardProps {
  product: Product;
  language: string;
  currencyPrefix: string;
  inStockLabel: string;
  outOfStockLabel: string;
  lowStockLabel?: string;
  unavailableLabel?: string;
  showShopInfo?: boolean;
  layout?: 'grid' | 'full';
  onQuickAdd?: () => void;
  addingToCart?: boolean;
  quickAddLabel?: string;
  discountOffTemplate?: string;
  onPress: () => void;
}

export const ProductCard = memo(function ProductCard({
  product,
  language,
  currencyPrefix,
  inStockLabel,
  outOfStockLabel,
  lowStockLabel,
  unavailableLabel,
  showShopInfo = true,
  layout = 'grid',
  onQuickAdd,
  addingToCart = false,
  quickAddLabel = 'Quick add to cart',
  discountOffTemplate = '-{percent}%',
  onPress,
}: ProductCardProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );

  const displayName = getLocalizedProductName(product, language);
  const shortDesc = getLocalizedProductShortDescription(product, language);
  const discountPercent = computeDiscountPercent(product);
  const hasDiscount =
    discountPercent > 0 ||
    (product.discount_price !== null &&
      product.discount_price !== '' &&
      Number(product.discount_price) < Number(product.price));

  const effectivePriceLabel = formatCurrencyNPR(
    product.effective_price,
    currencyPrefix,
    language,
  );
  const originalPriceLabel = formatCurrencyNPR(
    product.price,
    currencyPrefix,
    language,
  );
  const displayCity = localizeCity(product.shop_city, language);
  const displayUnit = formatQuantity(product.unit, language);

  const isLowStock = product.is_available && product.in_stock && product.stock <= 5;
  const statusConfig = !product.is_available
    ? {
        label: unavailableLabel || outOfStockLabel,
        bg: colors.statusEndedBg,
        fg: colors.statusEndedText,
      }
    : product.in_stock
      ? isLowStock && lowStockLabel
        ? {
            label: lowStockLabel,
            bg: colors.warningLight,
            fg: colors.warning,
          }
        : {
            label: inStockLabel,
            bg: colors.successLight,
            fg: colors.success,
          }
      : {
          label: outOfStockLabel,
          bg: colors.errorLight,
          fg: colors.errorDark,
        };

  const canQuickAdd = product.is_available && product.in_stock && product.stock > 0;
  const discountDigits =
    language === 'ne' ? toNepaliDigits(discountPercent) : String(discountPercent);
  const discountText = discountOffTemplate.replace('{percent}', discountDigits);

  return (
    <View
      style={[
        styles.productCardShell,
        layout === 'grid' ? styles.productCardGrid : styles.productCardFull,
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}, ${effectivePriceLabel}, ${statusConfig.label}`}
        style={({ pressed }) => [
          styles.productTopPress,
          pressed && styles.pressedFade,
        ]}
      >
        <View
          style={[
            styles.productImageBox,
            layout === 'full' && styles.productImageBoxFull,
          ]}
        >
          <MarketplaceImage
            uri={product.resolved_image_url || product.image_url}
            fallbackUri={product.image}
            categoryName={product.category_name}
            style={StyleSheet.absoluteFill}
          />

          {discountPercent > 0 ? (
            <View style={styles.discountBadge}>
              <Text maxFontSizeMultiplier={1.2} style={styles.discountBadgeText}>
                {discountText}
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.stockBadgeOverlay,
              { backgroundColor: statusConfig.bg },
            ]}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
              style={[styles.stockBadgeText, { color: statusConfig.fg }]}
            >
              {statusConfig.label}
            </Text>
          </View>
        </View>

        <View style={styles.productBody}>
          <Text numberOfLines={2} style={styles.productTitle}>
            {displayName}
          </Text>

          {shortDesc ? (
            <Text numberOfLines={2} style={styles.shortDescText}>
              {shortDesc}
            </Text>
          ) : null}

          {showShopInfo ? (
            <View style={styles.shopLineRow}>
              <AppIcon
                name="storefront"
                size={ICON_SIZES.xs}
                color={colors.textSecondary}
              />
              <Text numberOfLines={1} style={styles.shopLineText}>
                {product.shop_name}
                {displayCity ? ` · ${displayCity}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>

      <View style={styles.priceFooterRow}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={effectivePriceLabel}
          style={styles.priceInfoCol}
        >
          <Text numberOfLines={1} style={styles.priceText}>
            {effectivePriceLabel}
          </Text>
          {hasDiscount || displayUnit ? (
            <View style={styles.priceSubRow}>
              {hasDiscount ? (
                <Text numberOfLines={1} style={styles.strikePriceText}>
                  {originalPriceLabel}
                </Text>
              ) : null}
              {displayUnit ? (
                <Text numberOfLines={1} style={styles.unitText}>
                  / {displayUnit}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Pressable>

        {onQuickAdd ? (
          <Pressable
            onPress={onQuickAdd}
            disabled={!canQuickAdd || addingToCart}
            accessibilityRole="button"
            accessibilityLabel={`${quickAddLabel}: ${displayName}`}
            style={({ pressed }) => [
              styles.quickAddHitTarget,
              pressed && canQuickAdd && !addingToCart && styles.pressedFade,
            ]}
          >
            <View
              style={[
                styles.quickAddCircle,
                (!canQuickAdd || addingToCart) && styles.quickAddDisabled,
              ]}
            >
              {addingToCart ? (
                <ActivityIndicator size="small" color={colors.textOnPrimary} />
              ) : (
                <AppIcon
                  name="plus"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              )}
            </View>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

export interface ShopCardProps {
  shop: ShopSummary;
  language?: string;
  verifiedLabel: string;
  productCountLabel: string;
  visitShopLabel?: string;
  onPress: () => void;
}

export const ShopCard = memo(function ShopCard({
  shop,
  language = 'en',
  verifiedLabel,
  productCountLabel,
  visitShopLabel = 'Visit Shop',
  onPress,
}: ShopCardProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const displayCity = localizeCity(shop.city, language);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${shop.name}, ${displayCity}, ${productCountLabel}`}
      style={({ pressed }) => [
        styles.shopCardShell,
        pressed && styles.pressedFade,
      ]}
    >
      <View style={styles.shopBannerWrap}>
        <MarketplaceImage
          uri={shop.banner_url}
          fallbackIcon="storefront"
          iconSize={ICON_SIZES.xl}
          style={StyleSheet.absoluteFill}
        />

        {shop.is_verified ? (
          <View style={styles.shopVerifiedOverlay}>
            <AppIcon
              name="verified"
              size={ICON_SIZES.xs}
              color={colors.success}
            />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.25}
              style={styles.verifiedBadgeText}
            >
              {verifiedLabel}
            </Text>
          </View>
        ) : null}

        <View style={styles.shopCountOverlay}>
          <AppIcon
            name="package"
            size={ICON_SIZES.xs}
            color={colors.textPrimary}
          />
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.25}
            style={styles.shopCountOverlayText}
          >
            {productCountLabel}
          </Text>
        </View>
      </View>

      <View style={styles.shopCardBody}>
        <View style={styles.shopTitleRow}>
          <Text numberOfLines={1} style={styles.shopNameTitle}>
            {shop.name}
          </Text>
          <View style={styles.cityChip}>
            <AppIcon name="pin" size={ICON_SIZES.xs} color={colors.secondary} />
            <Text numberOfLines={1} style={styles.cityChipText}>
              {displayCity}
            </Text>
          </View>
        </View>

        {shop.description?.trim() ? (
          <Text numberOfLines={2} style={styles.shopDescText}>
            {shop.description.trim()}
          </Text>
        ) : null}

        <View style={styles.shopFooterDivider} />

        <View style={styles.visitShopRow}>
          <Text style={styles.visitShopText}>{visitShopLabel}</Text>
          <AppIcon
            name="chevron-right"
            size={ICON_SIZES.sm}
            color={isDark ? colors.primary : colors.primaryDark}
          />
        </View>
      </View>
    </Pressable>
  );
});

function createStyles(colors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    productCardShell: {
      borderRadius: BORDER_RADIUS.lg,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.divider,
      overflow: 'hidden',
      justifyContent: 'space-between',
      ...SHADOWS.sm,
    },
    productCardGrid: {
      width: '48.5%',
    },
    productCardFull: {
      width: '100%',
      marginBottom: SPACING.xs,
    },
    productTopPress: {
      flexGrow: 1,
    },
    productImageBox: {
      height: 132,
      width: '100%',
      position: 'relative',
      backgroundColor: colors.surfaceElevated,
    },
    productImageBoxFull: {
      height: 168,
    },
    discountBadge: {
      position: 'absolute',
      top: SPACING.xs,
      left: SPACING.xs,
      backgroundColor: colors.primary,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.xs + 2,
      paddingVertical: 2,
    },
    discountBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnPrimary,
    },
    stockBadgeOverlay: {
      position: 'absolute',
      top: SPACING.xs,
      right: SPACING.xs,
      maxWidth: '64%',
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.xs + 2,
      paddingVertical: 2,
    },
    stockBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    productBody: {
      paddingHorizontal: SPACING.sm,
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.xs,
      gap: SPACING.xxs,
    },
    productTitle: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      minHeight: 38,
    },
    shortDescText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      lineHeight: 16,
    },
    shopLineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xxs,
      marginTop: SPACING.xxs,
    },
    shopLineText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    priceFooterRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
      paddingBottom: SPACING.sm,
      paddingTop: SPACING.xxs,
    },
    priceInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    priceText: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    priceSubRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    strikePriceText: {
      ...TYPOGRAPHY.caption,
      color: colors.textMuted,
      textDecorationLine: 'line-through',
    },
    unitText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      flexShrink: 1,
    },
    quickAddHitTarget: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'flex-end',
      justifyContent: 'flex-end',
    },
    quickAddCircle: {
      width: 36,
      height: 36,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: isDark ? colors.primaryDark : colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      ...SHADOWS.sm,
    },
    quickAddDisabled: {
      opacity: OPACITY.disabled,
    },
    shopCardShell: {
      borderRadius: BORDER_RADIUS.lg,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.divider,
      overflow: 'hidden',
      marginBottom: SPACING.md,
      ...SHADOWS.md,
    },
    shopBannerWrap: {
      height: 136,
      width: '100%',
      position: 'relative',
      backgroundColor: colors.surfaceElevated,
    },
    shopVerifiedOverlay: {
      position: 'absolute',
      top: SPACING.sm,
      left: SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.successLight,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs + 1,
      borderRadius: BORDER_RADIUS.full,
    },
    verifiedBadgeText: {
      ...TYPOGRAPHY.caption,
      color: colors.success,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    shopCountOverlay: {
      position: 'absolute',
      top: SPACING.sm,
      right: SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs + 1,
      borderRadius: BORDER_RADIUS.full,
    },
    shopCountOverlayText: {
      ...TYPOGRAPHY.caption,
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    shopCardBody: {
      padding: SPACING.md,
      gap: SPACING.xs,
    },
    shopTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    shopNameTitle: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    cityChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xxs,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      flexShrink: 0,
    },
    cityChipText: {
      ...TYPOGRAPHY.caption,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    shopDescText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    shopFooterDivider: {
      height: BORDER_WIDTH.hairline,
      backgroundColor: colors.divider,
      marginTop: SPACING.xs,
    },
    visitShopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: SPACING.xs,
    },
    visitShopText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: isDark ? colors.primary : colors.primaryDark,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
