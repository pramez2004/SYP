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
  EmptyState,
  ErrorState,
  ProfileAvatarButton,
  ScreenHeader,
  SkeletonCard,
} from '../components/ui';
import { APP_CONFIG } from '../constants/config';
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
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  getCategories,
  getProducts,
  getShops,
} from '../services/marketplaceService';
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
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const activeOnSurfaceTint = isDark ? colors.primary : colors.primaryDark;
  const isCustomer = user?.role === 'customer';

  const [mode, setMode] = useState<ViewMode>('products');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<ShopSummary[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [cartCount, setCartCount] = useState(0);
  const [smartMatchQuery, setSmartMatchQuery] = useState<string | null>(null);
  const [addingProductId, setAddingProductId] = useState<number | null>(null);
  const [quickAddSuccess, setQuickAddSuccess] = useState('');
  const [quickAddError, setQuickAddError] = useState('');

  const loadCartCount = useCallback(async () => {
    try {
      const cart = await getCart();
      setCartCount(cart.item_count);
    } catch {
      // Non-blocking badge refresh
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const catList = await getCategories();
      setCategories(catList);
    } catch {
      // Categories will still retry on explicit refresh if initial load failed
    }
  }, []);

  const loadListings = useCallback(async () => {
    setErrorMessage('');
    const trimmedSearch = searchQuery.trim() || undefined;
    const cityParam = selectedCity || undefined;

    try {
      if (mode === 'products') {
        const list = await getProducts({
          city: cityParam,
          category: selectedCategoryId ?? undefined,
          search: trimmedSearch,
        });
        if (list.length === 0 && trimmedSearch) {
          try {
            const smartRes = await smartSearchMarketplace(trimmedSearch, cityParam);
            if (smartRes.products.length > 0) {
              setProducts(smartRes.products);
              setSmartMatchQuery(trimmedSearch);
              return;
            }
          } catch {
            // Fall back cleanly to empty state if smart search fails
          }
        }
        setSmartMatchQuery(null);
        setProducts(list);
      } else {
        setSmartMatchQuery(null);
        const list = await getShops({
          city: cityParam,
          search: trimmedSearch,
        });
        setShops(list);
      }
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    mode,
    searchQuery,
    selectedCategoryId,
    selectedCity,
    t.common.loadFailed,
    t.common.networkError,
  ]);

  useEffect(() => {
    loadCategories();
    loadCartCount();
    const unsubscribe = navigation.addListener('focus', () => {
      loadCartCount();
    });
    return unsubscribe;
  }, [loadCartCount, loadCategories, navigation]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const onRefresh = () => {
    setRefreshing(true);
    loadCategories();
    loadCartCount();
    loadListings();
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

      <Pressable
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
      </Pressable>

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
    if (!isCustomer || !product.is_available || !product.in_stock || addingProductId !== null) {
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
      {mode === 'products' && categories.length > 0 ? (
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

  if (loading) {
    return (
      <View style={styles.container}>
        <ScreenHeader
          title={t.marketplace.title}
          subtitle={t.marketplace.subtitle}
          rightAccessory={cartHeaderAccessory}
        />
        <View style={styles.skeletonList}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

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
          data={errorMessage ? [] : products}
          keyExtractor={(item) => `product-${item.id}`}
          ListHeaderComponent={listHeader}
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
              onQuickAdd={isCustomer ? () => handleQuickAdd(item) : undefined}
              onPress={() => navigation.navigate('ProductDetail', { productId: item.id })}
            />
          )}
          ListEmptyComponent={
            errorMessage ? (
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
          data={errorMessage ? [] : shops}
          keyExtractor={(item) => `shop-${item.id}`}
          ListHeaderComponent={listHeader}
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
            errorMessage ? (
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
