import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProductCard } from '../components/marketplace/MarketplaceCards';
import {
  AppIcon,
  Card,
  EmptyState,
  ErrorState,
  SectionHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getProducts, getShopDetail } from '../services/marketplaceService';
import { Product, ShopDetail } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { localizeCity } from '../utils/marketplaceUtils';

export default function ShopDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { shopId } = route.params;
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadShop = useCallback(async () => {
    setErrorMessage('');
    try {
      const [shopData, shopProducts] = await Promise.all([
        getShopDetail(shopId),
        getProducts({ shop: shopId }),
      ]);
      setShop(shopData);
      setProducts(shopProducts);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [shopId, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadShop();
  }, [loadShop]);

  const onRefresh = () => {
    setRefreshing(true);
    loadShop();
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

  if (errorMessage || !shop) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={loadShop}
          retrying={refreshing}
        />
      </View>
    );
  }

  const headerComponent = (
    <View>
      <Card variant="default" padding="lg" style={styles.headerCard}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.shopName}>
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
                {t.marketplace.verifiedShop}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.metaList}>
          <View style={styles.metaRow}>
            <AppIcon name="pin" size={ICON_SIZES.sm} color={colors.secondary} />
            <Text style={styles.metaText}>{localizeCity(shop.city, language)}</Text>
          </View>

          {shop.address?.trim() ? (
            <View style={styles.metaRow}>
              <AppIcon name="info" size={ICON_SIZES.sm} color={colors.textSecondary} />
              <Text style={styles.metaText}>{shop.address.trim()}</Text>
            </View>
          ) : null}

          {shop.phone?.trim() ? (
            <View style={styles.metaRow}>
              <AppIcon name="phone" size={ICON_SIZES.sm} color={colors.textSecondary} />
              <Text style={styles.metaText}>
                {language === 'ne'
                  ? toNepaliDigits(shop.phone.trim())
                  : shop.phone.trim()}
              </Text>
            </View>
          ) : null}
        </View>

        {shop.description?.trim() ? (
          <Text style={styles.description}>{shop.description.trim()}</Text>
        ) : null}
      </Card>

      <SectionHeader
        title={t.marketplace.shopProducts}
        icon={<AppIcon name="package" size={ICON_SIZES.md} color={colors.secondary} />}
      />
    </View>
  );

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      data={products}
      keyExtractor={(item) => `shop-prod-${item.id}`}
      ListHeaderComponent={headerComponent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      renderItem={({ item }) => (
        <ProductCard
          product={item}
          language={language}
          currencyPrefix={t.marketplace.currencyPrefix}
          inStockLabel={t.marketplace.inStock}
          outOfStockLabel={t.marketplace.outOfStock}
          unavailableLabel={t.marketplace.unavailable}
          showShopInfo={false}
          onPress={() => navigation.navigate('ProductDetail', { productId: item.id })}
        />
      )}
      ListEmptyComponent={
        <EmptyState
          iconName="package"
          message={t.marketplace.noShopProducts}
        />
      }
    />
  );
}

function createStyles(colors: ThemeColors) {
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
    listContent: {
      padding: SPACING.md,
      flexGrow: 1,
    },
    headerCard: {
      marginBottom: SPACING.md,
    },
    titleRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    shopName: {
      flex: 1,
      minWidth: SPACING.xxl * 3,
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    verifiedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.successLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      flexShrink: 0,
    },
    verifiedBadgeText: {
      ...TYPOGRAPHY.caption,
      color: colors.success,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    metaList: {
      gap: SPACING.xs,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    metaText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    description: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textPrimary,
      marginTop: SPACING.md,
    },
  });
}
