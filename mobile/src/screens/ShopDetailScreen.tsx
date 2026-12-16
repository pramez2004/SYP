import { canShop } from '../utils/shopping';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { ProductCard } from '../components/marketplace/MarketplaceCards';
import { MarketplaceImage } from '../components/marketplace/MarketplaceImage';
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
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { API_ENDPOINTS } from '../constants/config';
import PaginationFooter from '../components/ui/PaginationFooter';
import { useLanguage } from '../context/LanguageContext';
import { usePagedCollection } from '../hooks/usePagedCollection';
import { fetchPage } from '../services/fetchPage';
import { useTheme } from '../context/ThemeContext';
import { getShopDetail } from '../services/marketplaceService';
import { addToCart } from '../services/orderService';
import { Product, ShopDetail } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { getLocalizedProductName, localizeCity } from '../utils/marketplaceUtils';

export default function ShopDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { shopId } = route.params;
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const isBuyer = canShop(user?.role);

  const [addingProductId, setAddingProductId] = useState<number | null>(null);
  const [cartSuccess, setCartSuccess] = useState('');
  const [cartError, setCartError] = useState('');

  const shopProducts = usePagedCollection<Product, ShopDetail>(API_ENDPOINTS.MARKETPLACE_PRODUCTS, { shop: shopId }, {
    read: async (request) => {
      const page = fetchPage<Product>(API_ENDPOINTS.MARKETPLACE_PRODUCTS, { shop: shopId }, request);
      if (request.page !== 1) return page;
      const { authSession, signal } = request;
      const [response, shop] = await Promise.all([page, getShopDetail(shopId, { authSession, signal })]);
      return { ...response, meta: shop };
    },
  });
  const { items: products, meta: shop, loading, refreshing, refresh: loadShop } = shopProducts;
  const errorMessage = shopProducts.initialError
    ? extractReadableError(shopProducts.initialError.cause, t.common.loadFailed, t.common.networkError)
    : '';

  const onRefresh = () => {
    setCartSuccess('');
    setCartError('');
    void loadShop();
  };

  const handleCallShop = async (phone: string) => {
    const cleaned = phone.replace(/[^\d+]/g, '');
    if (!cleaned) {
      Alert.alert(t.common.error, t.marketplace.callFailed);
      return;
    }
    const url = `tel:${cleaned}`;
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert(t.common.error, t.marketplace.callFailed);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert(t.common.error, t.marketplace.callFailed);
    }
  };

  const handleQuickAdd = async (product: Product) => {
    if (!isBuyer || !product.is_available || !product.in_stock || addingProductId !== null) {
      return;
    }
    setAddingProductId(product.id);
    setCartSuccess('');
    setCartError('');
    try {
      await addToCart({ product: product.id, quantity: 1 });
      const localizedName = getLocalizedProductName(product, language);
      setCartSuccess(t.cart.addedToCart.replace('{name}', localizedName));
    } catch (error) {
      setCartError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingProductId(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View
          style={styles.skeletonWrap}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t.common.loading}
          accessibilityState={{ busy: true }}
        >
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

  const totalCount = shopProducts.count ?? shop.product_count ?? 0;
  const itemCountLabel =
    totalCount === 1
      ? t.marketplace.itemsCountOne
      : t.marketplace.itemsCountMany.replace(
          '{count}',
          language === 'ne' ? toNepaliDigits(totalCount) : String(totalCount),
        );

  const headerComponent = (
    <View>
      <Card variant="default" padding="xxs" style={styles.heroCard}>
        <View style={styles.bannerWrap}>
          <MarketplaceImage
            uri={shop.banner_url}
            fallbackUri={shop.banner_image || shop.banner}
            fallbackIcon="storefront"
            iconSize={ICON_SIZES.xl}
            accessibilityLabel={shop.name}
            style={StyleSheet.absoluteFill}
          />

          {shop.is_verified ? (
            <View style={styles.verifiedOverlay}>
              <AppIcon name="verified" size={ICON_SIZES.xs} color={colors.success} />
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.25}
                style={styles.verifiedBadgeText}
              >
                {t.marketplace.verifiedShop}
              </Text>
            </View>
          ) : null}

          <View style={styles.countOverlay}>
            <AppIcon name="package" size={ICON_SIZES.xs} color={colors.textPrimary} />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.25}
              style={styles.countOverlayText}
            >
              {itemCountLabel}
            </Text>
          </View>
        </View>

        <View style={styles.heroBody}>
          <Text accessibilityRole="header" style={styles.shopName}>
            {shop.name}
          </Text>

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
              <Pressable
                onPress={() => handleCallShop(shop.phone)}
                accessibilityRole="button"
                accessibilityLabel={`${t.marketplace.callShop}: ${shop.phone.trim()}`}
                style={({ pressed }) => [
                  styles.phoneCallRow,
                  pressed && styles.pressedFade,
                ]}
              >
                <AppIcon name="phone" size={ICON_SIZES.sm} color={colors.primary} />
                <Text style={styles.phoneCallText}>
                  {language === 'ne'
                    ? toNepaliDigits(shop.phone.trim())
                    : shop.phone.trim()}
                </Text>
                <Text style={styles.callLabel}>{t.marketplace.callShop}</Text>
              </Pressable>
            ) : null}
          </View>

          {shop.description?.trim() ? (
            <Text style={styles.description}>{shop.description.trim()}</Text>
          ) : null}
        </View>
      </Card>

      <FeedbackBanner message={cartError} variant="error" />
      <FeedbackBanner message={cartSuccess} variant="success" />

      <SectionHeader
        title={t.marketplace.shopProducts}
        icon={<AppIcon name="package" size={ICON_SIZES.md} color={colors.secondary} />}
      />
    </View>
  );

  return (
    <FlatList
      key="shop-products-grid"
      numColumns={2}
      columnWrapperStyle={styles.gridRow}
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      data={products}
      keyExtractor={(item) => `shop-prod-${item.id}`}
      ListHeaderComponent={headerComponent}
      ListFooterComponent={<PaginationFooter list={shopProducts} />}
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
          lowStockLabel={t.marketplace.lowStock}
          outOfStockLabel={t.marketplace.outOfStock}
          unavailableLabel={t.marketplace.unavailable}
          showShopInfo={false}
          quickAddLabel={t.marketplace.quickAddToCart}
          discountOffTemplate={t.marketplace.discountOff}
          addingToCart={addingProductId === item.id}
          onQuickAdd={isBuyer ? () => handleQuickAdd(item) : undefined}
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

function createStyles(colors: ThemeColors, isDark: boolean) {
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
    gridRow: {
      justifyContent: 'space-between',
      marginBottom: SPACING.sm,
    },
    heroCard: {
      marginBottom: SPACING.md,
      padding: 0,
      overflow: 'hidden',
      ...SHADOWS.md,
    },
    bannerWrap: {
      height: 168,
      width: '100%',
      position: 'relative',
      backgroundColor: colors.surfaceElevated,
    },
    verifiedOverlay: {
      position: 'absolute',
      top: SPACING.sm,
      left: SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.successLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    verifiedBadgeText: {
      ...TYPOGRAPHY.caption,
      color: colors.success,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    countOverlay: {
      position: 'absolute',
      top: SPACING.sm,
      right: SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    countOverlayText: {
      ...TYPOGRAPHY.caption,
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    heroBody: {
      padding: SPACING.lg,
    },
    shopName: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
      marginBottom: SPACING.sm,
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
    phoneCallRow: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.sm,
      marginTop: SPACING.xs,
    },
    phoneCallText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    callLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.primary : colors.primaryDark,
    },
    description: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textPrimary,
      marginTop: SPACING.md,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
