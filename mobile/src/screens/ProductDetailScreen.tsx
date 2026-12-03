import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppIcon,
  Card,
  ErrorState,
  SectionHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { getProductDetail } from '../services/marketplaceService';
import { Product } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import {
  formatCurrencyNPR,
  getLocalizedProductDescription,
  getLocalizedProductName,
} from '../utils/marketplaceUtils';

export default function ProductDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { productId } = route.params;
  const { t, language } = useLanguage();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadProduct = useCallback(async () => {
    setErrorMessage('');
    try {
      const data = await getProductDetail(productId);
      setProduct(data);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [productId, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  const onRefresh = () => {
    setRefreshing(true);
    loadProduct();
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  if (errorMessage || !product) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={loadProduct}
          retrying={refreshing}
        />
      </View>
    );
  }

  const name = getLocalizedProductName(product, language);
  const description = getLocalizedProductDescription(product, language);
  const hasDiscount =
    product.discount_price !== null &&
    product.discount_price !== '' &&
    Number(product.discount_price) < Number(product.price);

  const effectivePriceLabel = formatCurrencyNPR(
    product.effective_price,
    t.marketplace.currencyPrefix,
  );
  const originalPriceLabel = formatCurrencyNPR(
    product.price,
    t.marketplace.currencyPrefix,
  );

  const stockLabel = !product.is_available
    ? t.marketplace.unavailable
    : product.in_stock
      ? t.marketplace.stockRemaining.replace('{count}', String(product.stock))
      : t.marketplace.outOfStock;

  const stockBg = !product.is_available
    ? COLORS.statusEndedBg
    : product.in_stock
      ? COLORS.successLight
      : COLORS.errorLight;

  const stockFg = !product.is_available
    ? COLORS.statusEndedText
    : product.in_stock
      ? COLORS.success
      : COLORS.errorDark;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Primary Product Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        {product.category_name ? (
          <View style={styles.categoryChip}>
            <AppIcon name="tag" size={ICON_SIZES.xs} color={COLORS.secondary} />
            <Text style={styles.categoryChipText}>{product.category_name}</Text>
          </View>
        ) : null}

        <Text accessibilityRole="header" style={styles.productName}>
          {name}
        </Text>

        <View style={styles.priceBlock}>
          <Text style={styles.priceText}>{effectivePriceLabel}</Text>
          {hasDiscount ? (
            <Text style={styles.strikePriceText}>{originalPriceLabel}</Text>
          ) : null}
          {product.unit?.trim() ? (
            <Text style={styles.unitText}>/ {product.unit.trim()}</Text>
          ) : null}
        </View>

        <View style={[styles.stockBadge, { backgroundColor: stockBg }]}>
          <Text style={[styles.stockText, { color: stockFg }]}>{stockLabel}</Text>
        </View>
      </Card>

      {/* Description Card (omitted cleanly when empty) */}
      {description ? (
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.marketplace.description}
            icon={<AppIcon name="book" size={ICON_SIZES.md} color={COLORS.secondary} />}
          />
          <Text style={styles.description}>{description}</Text>
        </Card>
      ) : null}

      {/* Tappable Shop Card */}
      <Card
        variant="default"
        padding="lg"
        onPress={() => navigation.navigate('ShopDetail', { shopId: product.shop })}
        accessibilityLabel={`${t.marketplace.soldBy}: ${product.shop_name}, ${product.shop_city}`}
        style={styles.shopCard}
      >
        <View style={styles.shopRow}>
          <View style={styles.shopIconCircle}>
            <AppIcon name="storefront" size={ICON_SIZES.md} color={COLORS.primary} />
          </View>
          <View style={styles.shopInfo}>
            <Text style={styles.soldByLabel}>{t.marketplace.soldBy}</Text>
            <Text style={styles.shopNameText}>{product.shop_name}</Text>
            {product.shop_city ? (
              <View style={styles.shopCityRow}>
                <AppIcon name="pin" size={ICON_SIZES.xs} color={COLORS.textSecondary} />
                <Text style={styles.shopCityText}>{product.shop_city}</Text>
              </View>
            ) : null}
          </View>
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={COLORS.textSecondary} />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  skeletonWrap: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  content: {
    padding: SPACING.md,
  },
  sectionCard: {
    marginBottom: SPACING.md,
  },
  categoryChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  categoryChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.secondary,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  productName: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  priceBlock: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  priceText: {
    ...TYPOGRAPHY.heading,
    color: COLORS.primary,
  },
  strikePriceText: {
    ...TYPOGRAPHY.bodyLarge,
    color: COLORS.textSecondary,
    textDecorationLine: 'line-through',
  },
  unitText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  stockBadge: {
    alignSelf: 'flex-start',
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  stockText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  description: {
    ...TYPOGRAPHY.bodyLarge,
    color: COLORS.textSecondary,
  },
  shopCard: {
    minHeight: TOUCH_TARGET.min,
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  shopIconCircle: {
    width: COMPONENT_SIZES.dayBadgeSize,
    height: COMPONENT_SIZES.dayBadgeSize,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  shopInfo: {
    flex: 1,
    minWidth: 0,
  },
  soldByLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  shopNameText: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
    marginTop: SPACING.xxs,
  },
  shopCityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xxs,
  },
  shopCityText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
});
