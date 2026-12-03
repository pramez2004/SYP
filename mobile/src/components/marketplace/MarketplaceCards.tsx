import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon, Card } from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';
import { Product, ShopSummary } from '../../types/api';
import {
  formatCurrencyNPR,
  getLocalizedProductName,
} from '../../utils/marketplaceUtils';

export interface ProductCardProps {
  product: Product;
  language: string;
  currencyPrefix: string;
  inStockLabel: string;
  outOfStockLabel: string;
  unavailableLabel?: string;
  showShopInfo?: boolean;
  onPress: () => void;
}

export const ProductCard = memo(function ProductCard({
  product,
  language,
  currencyPrefix,
  inStockLabel,
  outOfStockLabel,
  unavailableLabel,
  showShopInfo = true,
  onPress,
}: ProductCardProps) {
  const displayName = getLocalizedProductName(product, language);
  const hasDiscount =
    product.discount_price !== null &&
    product.discount_price !== '' &&
    Number(product.discount_price) < Number(product.price);

  const effectivePriceLabel = formatCurrencyNPR(product.effective_price, currencyPrefix);
  const originalPriceLabel = formatCurrencyNPR(product.price, currencyPrefix);

  const statusConfig = !product.is_available
    ? {
        label: unavailableLabel || outOfStockLabel,
        bg: COLORS.statusEndedBg,
        fg: COLORS.statusEndedText,
      }
    : product.in_stock
      ? {
          label: inStockLabel,
          bg: COLORS.successLight,
          fg: COLORS.success,
        }
      : {
          label: outOfStockLabel,
          bg: COLORS.errorLight,
          fg: COLORS.errorDark,
        };

  return (
    <Card
      variant="default"
      padding="md"
      onPress={onPress}
      accessibilityLabel={`${displayName}, ${effectivePriceLabel}, ${statusConfig.label}`}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <Text numberOfLines={2} style={styles.titleText}>
          {displayName}
        </Text>
        <View style={[styles.statusBadge, { backgroundColor: statusConfig.bg }]}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
            style={[styles.statusText, { color: statusConfig.fg }]}
          >
            {statusConfig.label}
          </Text>
        </View>
      </View>

      {showShopInfo ? (
        <View style={styles.metaRow}>
          <AppIcon name="storefront" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
          <Text numberOfLines={1} style={styles.metaText}>
            {product.shop_name}
            {product.shop_city ? ` · ${product.shop_city}` : ''}
          </Text>
        </View>
      ) : null}

      <View style={styles.priceRow}>
        <Text style={styles.priceText}>{effectivePriceLabel}</Text>
        {hasDiscount ? (
          <Text style={styles.strikePriceText}>{originalPriceLabel}</Text>
        ) : null}
        {product.unit?.trim() ? (
          <Text numberOfLines={1} style={styles.unitText}>
            / {product.unit.trim()}
          </Text>
        ) : null}
      </View>
    </Card>
  );
});

export interface ShopCardProps {
  shop: ShopSummary;
  verifiedLabel: string;
  productCountLabel: string;
  onPress: () => void;
}

export const ShopCard = memo(function ShopCard({
  shop,
  verifiedLabel,
  productCountLabel,
  onPress,
}: ShopCardProps) {
  return (
    <Card
      variant="default"
      padding="md"
      onPress={onPress}
      accessibilityLabel={`${shop.name}, ${shop.city}, ${productCountLabel}`}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <Text numberOfLines={2} style={styles.titleText}>
          {shop.name}
        </Text>
        {shop.is_verified ? (
          <View style={styles.verifiedBadge}>
            <AppIcon name="verified" size={ICON_SIZES.xs} color={COLORS.success} />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
              style={styles.verifiedBadgeText}
            >
              {verifiedLabel}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.shopFooterRow}>
        <View style={styles.cityChip}>
          <AppIcon name="pin" size={ICON_SIZES.xs} color={COLORS.secondary} />
          <Text numberOfLines={1} style={styles.cityChipText}>
            {shop.city}
          </Text>
        </View>

        <View style={styles.countChip}>
          <AppIcon name="package" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
          <Text numberOfLines={1} style={styles.countChipText}>
            {productCountLabel}
          </Text>
        </View>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  titleText: {
    flex: 1,
    minWidth: SPACING.xxl * 2,
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    flexShrink: 0,
  },
  statusText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  priceText: {
    ...TYPOGRAPHY.title,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
  },
  strikePriceText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textDecorationLine: 'line-through',
  },
  unitText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    flexShrink: 0,
  },
  verifiedBadgeText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.success,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  shopFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  cityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  cityChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.secondary,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  countChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
  countChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
});
