import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon, Card } from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Product, ShopSummary } from '../../types/api';
import {
  formatCurrencyNPR,
  formatQuantity,
  getLocalizedProductName,
  localizeCity,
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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const displayName = getLocalizedProductName(product, language);
  const hasDiscount =
    product.discount_price !== null &&
    product.discount_price !== '' &&
    Number(product.discount_price) < Number(product.price);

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

  const statusConfig = !product.is_available
    ? {
        label: unavailableLabel || outOfStockLabel,
        bg: colors.statusEndedBg,
        fg: colors.statusEndedText,
      }
    : product.in_stock
      ? {
          label: inStockLabel,
          bg: colors.successLight,
          fg: colors.success,
        }
      : {
          label: outOfStockLabel,
          bg: colors.errorLight,
          fg: colors.errorDark,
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
          <AppIcon name="storefront" size={ICON_SIZES.xs} color={colors.textSecondary} />
          <Text numberOfLines={1} style={styles.metaText}>
            {product.shop_name}
            {displayCity ? ` · ${displayCity}` : ''}
          </Text>
        </View>
      ) : null}

      <View style={styles.priceRow}>
        <Text style={styles.priceText}>{effectivePriceLabel}</Text>
        {hasDiscount ? (
          <Text style={styles.strikePriceText}>{originalPriceLabel}</Text>
        ) : null}
        {displayUnit ? (
          <Text numberOfLines={1} style={styles.unitText}>
            / {displayUnit}
          </Text>
        ) : null}
      </View>
    </Card>
  );
});

export interface ShopCardProps {
  shop: ShopSummary;
  language?: string;
  verifiedLabel: string;
  productCountLabel: string;
  onPress: () => void;
}

export const ShopCard = memo(function ShopCard({
  shop,
  language = 'en',
  verifiedLabel,
  productCountLabel,
  onPress,
}: ShopCardProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const displayCity = localizeCity(shop.city, language);

  return (
    <Card
      variant="default"
      padding="md"
      onPress={onPress}
      accessibilityLabel={`${shop.name}, ${displayCity}, ${productCountLabel}`}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <Text numberOfLines={2} style={styles.titleText}>
          {shop.name}
        </Text>
        {shop.is_verified ? (
          <View style={styles.verifiedBadge}>
            <AppIcon name="verified" size={ICON_SIZES.xs} color={colors.success} />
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
          <AppIcon name="pin" size={ICON_SIZES.xs} color={colors.secondary} />
          <Text numberOfLines={1} style={styles.cityChipText}>
            {displayCity}
          </Text>
        </View>

        <View style={styles.countChip}>
          <AppIcon name="package" size={ICON_SIZES.xs} color={colors.textSecondary} />
          <Text numberOfLines={1} style={styles.countChipText}>
            {productCountLabel}
          </Text>
        </View>
      </View>
    </Card>
  );
});

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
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
      color: colors.textPrimary,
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
      color: colors.textSecondary,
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
      color: colors.primary,
    },
    strikePriceText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      textDecorationLine: 'line-through',
    },
    unitText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      flexShrink: 1,
    },
    verifiedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.successLight,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
      flexShrink: 0,
    },
    verifiedBadgeText: {
      ...TYPOGRAPHY.caption,
      color: colors.success,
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
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    cityChipText: {
      ...TYPOGRAPHY.caption,
      color: colors.secondary,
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
      color: colors.textSecondary,
    },
  });
}
