import { canShop } from '../utils/shopping';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  ProductCard,
  ShopCard,
} from '../components/marketplace/MarketplaceCards';
import {
  AppIcon,
  Button,
  EmptyState,
  ErrorState,
  ProfileAvatarButton,
  ScreenHeader,
  SkeletonCard,
} from '../components/ui';
import { API_ENDPOINTS, APP_CONFIG } from '../constants/config';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import PaginationFooter from '../components/ui/PaginationFooter';
import { useLanguage } from '../context/LanguageContext';
import { usePagedCollection } from '../hooks/usePagedCollection';
import { fetchPage } from '../services/fetchPage';
import { useTheme } from '../context/ThemeContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import { smartSearchMarketplace } from '../services/aiService';
import { addToCart, getCart } from '../services/orderService';
import { Category, Product, ShopSummary } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import {
  getLocalizedCategoryName,
  getLocalizedProductName,
  localizeCity,
} from '../utils/marketplaceUtils';

type ViewMode = 'products' | 'shops';

export default function MarketplaceScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user, authSession } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const activeOnSurfaceTint = isDark ? colors.primary : colors.primaryDark;
  const isBuyer = canShop(user?.role);

  const [mode, setMode] = useState<ViewMode>('products');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);


  const [cartCount, setCartCount] = useState(0);
  const [addingProductId, setAddingProductId] = useState<number | null>(null);
  const [quickAddSuccess, setQuickAddSuccess] = useState('');
  const [quickAddError, setQuickAddError] = useState('');

  const search = searchQuery.trim() || undefined;
  const city = selectedCity || undefined;
  const productParams = { city, category: selectedCategoryId ?? undefined, search };
  const categoryList = usePagedCollection<Category>(API_ENDPOINTS.MARKETPLACE_CATEGORIES, {}, {
    enabled: mode === 'products',
  });
  const productList = usePagedCollection<Product, string>(API_ENDPOINTS.MARKETPLACE_PRODUCTS, productParams, {
    enabled: mode === 'products',
    delay: search ? 250 : 0,
    read: async (request) => {
      const page = await fetchPage<Product>(API_ENDPOINTS.MARKETPLACE_PRODUCTS, productParams, request);
      if (request.page !== 1 || page.count !== 0 || !search || request.signal.aborted
        || !isAuthSessionCurrent(request.authSession)) return page;
      try {
        const smart = await smartSearchMarketplace(search, city);
        const results = smart.products.filter((product) => selectedCategoryId === null
          || product.category === selectedCategoryId);
        if (results.length > 0) return { ...page, results, meta: search };
      } catch {
        // The successful exact search is still valid when suggestions are unavailable.
      }
      return page;
    },
  });
  const shopList = usePagedCollection<ShopSummary>(API_ENDPOINTS.MARKETPLACE_SHOPS, { city, search }, {
    enabled: mode === 'shops',
    delay: search ? 250 : 0,
  });
  const listing = mode === 'products' ? productList : shopList;
  const { loading, refreshing, refresh: loadListings } = listing;
  const errorMessage = listing.initialError
    ? extractReadableError(listing.initialError.cause, t.common.loadFailed, t.common.networkError)
    : '';
  const smartMatchQuery = productList.meta;
  const categories = categoryList.items;

  const loadCartCount = useCallback(async () => {
    if (!isBuyer) return;
    try {
      const cart = await getCart(authSession);
      if (isAuthSessionCurrent(authSession)) setCartCount(cart.item_count);
    } catch {
      // Non-blocking badge refresh.
    }
  }, [authSession, isBuyer]);

  useEffect(() => {
    void loadCartCount();
    return navigation.addListener('focus', loadCartCount);
  }, [loadCartCount, navigation]);

  const onRefresh = () => {
    void categoryList.refresh();
    void loadCartCount();
    void loadListings();
  };

  const cartHeaderAccessory = (
    <View style={styles.headerActionsRow}>
      <Pressable
        onPress={() => navigation.navigate('AiAssistant')}
        accessibilityRole="button"
        accessibilityLabel={t.ai.headerButtonLabel}
        style={({ pressed }) => [
          styles.headerAiBtn,
          pressed && styles.pressedFade,
        ]}
      >
        <AppIcon name="sparkle" size={ICON_SIZES.md} color={colors.secondary} />
      </Pressable>

      {isBuyer && <Pressable
        onPress={() => navigation.navigate('Cart')}
        accessibilityRole="button"
        accessibilityLabel={
          cartCount > 0 ? `${t.cart.viewCart} (${cartCount})` : t.cart.viewCart
        }
        style={({ pressed }) => [
          styles.headerCartBtn,
          pressed && styles.pressedFade,
        ]}
      >
        <AppIcon
          name="cart"
          size={ICON_SIZES.md}
          color={isDark ? colors.textPrimary : colors.primary}
        />
        {cartCount > 0 ? (
          <View style={styles.cartBadge}>
            <Text maxFontSizeMultiplier={1.2} style={styles.cartBadgeText}>
              {language === 'ne' ? toNepaliDigits(cartCount) : cartCount}
            </Text>
          </View>
        ) : null}
      </Pressable>}

      <ProfileAvatarButton />
    </View>
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCity || (mode === 'products' && selectedCategoryId !== null),
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedCity(null);
    setSelectedCategoryId(null);
  };

  const formatShopProductCount = (count: number): string => {
    if (count === 1) {
      return t.marketplace.itemsCountOne;
    }
    const countDisplay =
      language === 'ne' ? toNepaliDigits(count) : String(count);
    return t.marketplace.itemsCountMany.replace('{count}', countDisplay);
  };

  const handleQuickAdd = async (product: Product) => {
    if (!isBuyer || !product.is_available || !product.in_stock || addingProductId !== null) {
      return;
    }
    setAddingProductId(product.id);
    setQuickAddSuccess('');
    setQuickAddError('');
    try {
      await addToCart({ product: product.id, quantity: 1 });
      await loadCartCount();
      const localizedName = getLocalizedProductName(product, language);
      setQuickAddSuccess(t.cart.addedToCart.replace('{name}', localizedName));
    } catch (error) {
      setQuickAddError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingProductId(null);
    }
  };

  const listHeader = (
    <View style={styles.controlsWrap}>
      {isBuyer && user?.role !== 'customer' && (
        <Button
          title={t.orders.personalPurchases}
          variant="secondary"
          icon={<AppIcon name="receipt" size={ICON_SIZES.sm} color={colors.secondary} />}
          onPress={() => navigation.navigate('PersonalPurchases')}
        />
      )}
      {/* Instant Products / Shops Toggle */}
      <View
        style={styles.modeToggleWrap}
        accessibilityRole="tablist"
      >
        <Pressable
          onPress={() => setMode('products')}
          accessibilityRole="tab"
          accessibilityLabel={t.marketplace.products}
          accessibilityState={{ selected: mode === 'products' }}
          style={({ pressed }) => [
            styles.modeTab,
            mode === 'products' && styles.modeTabActive,
            pressed && styles.pressedFade,
          ]}
        >
          <AppIcon
            name="package"
            size={ICON_SIZES.sm}
            color={mode === 'products' ? activeOnSurfaceTint : colors.textSecondary}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.modeTabText,
              mode === 'products' && styles.modeTabTextActive,
            ]}
          >
            {t.marketplace.products}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setMode('shops')}
          accessibilityRole="tab"
          accessibilityLabel={t.marketplace.shops}
          accessibilityState={{ selected: mode === 'shops' }}
          style={({ pressed }) => [
            styles.modeTab,
            mode === 'shops' && styles.modeTabActive,
            pressed && styles.pressedFade,
          ]}
        >
          <AppIcon
            name="storefront"
            size={ICON_SIZES.sm}
            color={mode === 'shops' ? activeOnSurfaceTint : colors.textSecondary}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.modeTabText,
              mode === 'shops' && styles.modeTabTextActive,
            ]}
          >
            {t.marketplace.shops}
          </Text>
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <AppIcon name="search" size={ICON_SIZES.sm} color={colors.textSecondary} />
        <RNTextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.marketplace.searchPlaceholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          accessibilityLabel={t.marketplace.searchPlaceholder}
          style={styles.searchInput}
        />
        {searchQuery ? (
          <Pressable
            onPress={() => setSearchQuery('')}
            accessibilityRole="button"
            accessibilityLabel={t.marketplace.clearSearch}
            style={({ pressed }) => [
              styles.clearBtn,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon name="close" size={ICON_SIZES.sm} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {/* City Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        <Pressable
          onPress={() => setSelectedCity(null)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedCity === null }}
          style={({ pressed }) => [
            styles.filterChip,
            selectedCity === null && styles.filterChipActive,
            pressed && styles.pressedFade,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.filterChipText,
              selectedCity === null && styles.filterChipTextActive,
            ]}
          >
            {t.marketplace.allCities}
          </Text>
        </Pressable>

        {APP_CONFIG.SUPPORTED_CITIES.map((city) => {
          const isSelected = selectedCity === city;
          return (
            <Pressable
              key={city}
              onPress={() => setSelectedCity(isSelected ? null : city)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              style={({ pressed }) => [
                styles.filterChip,
                isSelected && styles.filterChipActive,
                pressed && styles.pressedFade,
              ]}
            >
              <AppIcon
                name="pin"
                size={ICON_SIZES.xs}
                color={isSelected ? activeOnLightTint : colors.textSecondary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.filterChipText,
                  isSelected && styles.filterChipTextActive,
                ]}
              >
                {localizeCity(city, language)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Category Chips (Products Mode) */}
      {mode === 'products' && (categories.length > 0 || categoryList.loading
        || categoryList.refreshing || categoryList.initialError || categoryList.refreshError) ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <Pressable
            onPress={() => setSelectedCategoryId(null)}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedCategoryId === null }}
            style={({ pressed }) => [
              styles.filterChip,
              selectedCategoryId === null && styles.filterChipActive,
              pressed && styles.pressedFade,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.filterChipText,
                selectedCategoryId === null && styles.filterChipTextActive,
              ]}
            >
              {t.marketplace.allCategories}
            </Text>
          </Pressable>

          {categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCategoryId(isSelected ? null : cat.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={({ pressed }) => [
                  styles.filterChip,
                  isSelected && styles.filterChipActive,
                  pressed && styles.pressedFade,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.filterChipText,
                    isSelected && styles.filterChipTextActive,
                  ]}
                >
                  {getLocalizedCategoryName(cat, language)}
                </Text>
              </Pressable>
            );
          })}
          <PaginationFooter list={categoryList} section={t.marketplace.allCategories} compact />
        </ScrollView>
      ) : null}

      {mode === 'products' && smartMatchQuery ? (
        <View style={styles.smartMatchBanner}>
          <View style={styles.smartMatchIcon}>
            <AppIcon name="sparkle" size={ICON_SIZES.sm} color={colors.secondary} />
          </View>
          <View style={styles.smartMatchTextCol}>
            <Text style={styles.smartMatchTitle}>
              {t.ai.smartMatchesHeader.replace('{query}', smartMatchQuery)}
            </Text>
            <Text style={styles.smartMatchSub}>{t.ai.smartSearchBanner}</Text>
          </View>
        </View>
      ) : null}

      <FeedbackBanner message={quickAddError} variant="error" />
      <FeedbackBanner message={quickAddSuccess} variant="success" />
    </View>
  );


  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t.marketplace.title}
        subtitle={t.marketplace.subtitle}
        rightAccessory={cartHeaderAccessory}
      />

      {mode === 'products' ? (
        <FlatList
          key="products-grid"
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          data={productList.items}
          keyExtractor={(item) => `product-${item.id}`}
          ListHeaderComponent={listHeader}
          ListFooterComponent={<PaginationFooter list={productList} compact={!!smartMatchQuery} />}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
          ]}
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
              quickAddLabel={t.marketplace.quickAddToCart}
              discountOffTemplate={t.marketplace.discountOff}
              addingToCart={addingProductId === item.id}
              onQuickAdd={isBuyer ? () => handleQuickAdd(item) : undefined}
              onPress={() => navigation.navigate('ProductDetail', { productId: item.id })}
            />
          )}
          ListEmptyComponent={
            loading ? (
              <View
                style={styles.skeletonList}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={t.common.loading}
                accessibilityState={{ busy: true }}
              >
                <SkeletonCard />
                <SkeletonCard />
              </View>
            ) : errorMessage ? (
              <ErrorState
                message={errorMessage}
                retryLabel={t.common.retry}
                onRetry={loadListings}
                retrying={refreshing}
              />
            ) : (
              <EmptyState
                iconName="package"
                message={t.marketplace.noProductsFound}
                actionLabel={hasActiveFilters ? t.marketplace.clearFilters : undefined}
                onAction={hasActiveFilters ? clearAllFilters : undefined}
              />
            )
          }
        />
      ) : (
        <FlatList
          key="shops-list"
          data={shopList.items}
          keyExtractor={(item) => `shop-${item.id}`}
          ListHeaderComponent={listHeader}
          ListFooterComponent={<PaginationFooter list={shopList} />}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item }) => (
            <ShopCard
              shop={item}
              language={language}
              verifiedLabel={t.marketplace.verifiedShop}
              productCountLabel={formatShopProductCount(item.product_count)}
              visitShopLabel={t.marketplace.visitShop}
              onPress={() => navigation.navigate('ShopDetail', { shopId: item.id })}
            />
          )}
          ListEmptyComponent={
            loading ? (
              <View
                style={styles.skeletonList}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={t.common.loading}
                accessibilityState={{ busy: true }}
              >
                <SkeletonCard />
                <SkeletonCard />
              </View>
            ) : errorMessage ? (
              <ErrorState
                message={errorMessage}
                retryLabel={t.common.retry}
                onRetry={loadListings}
                retrying={refreshing}
              />
            ) : (
              <EmptyState
                iconName="storefront"
                message={t.marketplace.noShopsFound}
                actionLabel={hasActiveFilters ? t.marketplace.clearFilters : undefined}
                onAction={hasActiveFilters ? clearAllFilters : undefined}
              />
            )
          }
        />
      )}
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const activeOnSurfaceTint = isDark ? colors.primary : colors.primaryDark;
  const solidPrimaryBg = isDark ? colors.primaryDark : colors.primary;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    skeletonList: {
      paddingHorizontal: SPACING.md,
      gap: SPACING.sm,
    },
    listContent: {
      paddingHorizontal: SPACING.md,
      flexGrow: 1,
    },
    gridRow: {
      justifyContent: 'space-between',
      marginBottom: SPACING.sm,
    },
    controlsWrap: {
      marginBottom: SPACING.sm,
      gap: SPACING.sm,
    },
    modeToggleWrap: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.xs,
      gap: SPACING.xs,
    },
    modeTab: {
      flex: 1,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
    },
    modeTabActive: {
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.primary,
    },
    modeTabText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    modeTabTextActive: {
      color: activeOnSurfaceTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    searchBar: {
      minHeight: COMPONENT_SIZES.inputMinHeight,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingLeft: SPACING.md,
      paddingRight: SPACING.xs,
      gap: SPACING.sm,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET.min,
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textPrimary,
    },
    clearBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    filterChip: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    filterChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    filterChipText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    filterChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
    headerCartBtn: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.sm,
    },
    cartBadge: {
      minWidth: COMPONENT_SIZES.checkboxSize,
      height: COMPONENT_SIZES.checkboxSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: solidPrimaryBg,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xs,
    },
    cartBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnPrimary,
    },
    headerActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    headerAiBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
    },
    smartMatchBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
    },
    smartMatchIcon: {
      width: 32,
      height: 32,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    smartMatchTextCol: {
      flex: 1,
      minWidth: 0,
    },
    smartMatchTitle: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.textPrimary : colors.primaryDark,
    },
    smartMatchSub: {
      ...TYPOGRAPHY.caption,
      color: colors.secondary,
    },
  });
}
