import { useAuth } from '../context/AuthContext';
import { canShop } from '../utils/shopping';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { FrequentlyBoughtTogetherStrip } from '../components/marketplace/FrequentlyBoughtTogetherStrip';
import { MarketplaceImage } from '../components/marketplace/MarketplaceImage';
import {
  AppIcon,
  Button,
  Card,
  ErrorState,
  SectionHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getProductRecommendations } from '../services/aiService';
import { getProductDetail } from '../services/marketplaceService';
import { addToCart } from '../services/orderService';
import { Product } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import {
  computeDiscountPercent,
  formatCurrencyNPR,
  formatQuantity,
  getLocalizedProductDescription,
  getLocalizedProductName,
  localizeCity,
} from '../utils/marketplaceUtils';

export default function ProductDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const isBuyer = canShop(user?.role);
  const { productId } = route.params;
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [product, setProduct] = useState<Product | null>(null);
  const [recommendations, setRecommendations] = useState<Product[]>([]);
  const [addingRecId, setAddingRecId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [cartSuccess, setCartSuccess] = useState('');
  const [cartError, setCartError] = useState('');

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => isBuyer ? (
        <Pressable
          onPress={() => navigation.navigate('Cart')}
          accessibilityRole="button"
          accessibilityLabel={t.cart.viewCart}
          style={({ pressed }) => [
            styles.headerCartBtn,
            pressed && styles.pressedFade,
          ]}
        >
          <AppIcon name="cart" size={ICON_SIZES.md} color={colors.primary} />
        </Pressable>
      ) : null,
    });
  }, [
    isBuyer,
    colors.primary,
    navigation,
    styles.headerCartBtn,
    styles.pressedFade,
    t.cart.viewCart,
  ]);

  const loadProduct = useCallback(async () => {
    setErrorMessage('');
    setCartSuccess('');
    setCartError('');
    try {
      const [data, recData] = await Promise.all([
        getProductDetail(productId),
        getProductRecommendations(productId).catch(() => ({
          product_id: productId,
          recommendations: [],
        })),
      ]);
      setProduct(data);
      setRecommendations(recData.recommendations || []);
      setQuantity((prev) => {
        if (data.stock <= 0) {
          return 1;
        }
        return Math.min(Math.max(1, prev), data.stock);
      });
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
    setCartSuccess('');
    setCartError('');
    loadProduct();
  };

  const handleAddToCart = async () => {
    if (!product || !product.is_available || product.stock <= 0) {
      return;
    }

    setAdding(true);
    setCartSuccess('');
    setCartError('');
    try {
      await addToCart({ product: product.id, quantity });
      const localizedName = getLocalizedProductName(product, language);
      setCartSuccess(t.cart.addedToCart.replace('{name}', localizedName));
    } catch (error) {
      setCartError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAdding(false);
    }
  };

  const handleAddRecommendation = async (recProduct: Product) => {
    if (!recProduct.is_available || recProduct.stock <= 0 || addingRecId !== null) {
      return;
    }
    setAddingRecId(recProduct.id);
    setCartSuccess('');
    setCartError('');
    try {
      await addToCart({ product: recProduct.id, quantity: 1 });
      const localizedName = getLocalizedProductName(recProduct, language);
      setCartSuccess(t.cart.addedToCart.replace('{name}', localizedName));
    } catch (error) {
      setCartError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingRecId(null);
    }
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
  const discountPercent = computeDiscountPercent(product);
  const hasDiscount =
    discountPercent > 0 ||
    (product.discount_price !== null &&
      product.discount_price !== '' &&
      Number(product.discount_price) < Number(product.price));

  const effectivePriceLabel = formatCurrencyNPR(
    product.effective_price,
    t.marketplace.currencyPrefix,
    language,
  );
  const originalPriceLabel = formatCurrencyNPR(
    product.price,
    t.marketplace.currencyPrefix,
    language,
  );
  const savingsAmount = hasDiscount
    ? Math.max(0, Number(product.price) - Number(product.effective_price))
    : 0;
  const savingsLabel =
    savingsAmount > 0
      ? formatCurrencyNPR(savingsAmount, t.marketplace.currencyPrefix, language)
      : '';
  const discountDigits =
    language === 'ne' ? toNepaliDigits(discountPercent) : String(discountPercent);
  const discountOffLabel = t.marketplace.discountOff.replace('{percent}', discountDigits);
  const displayUnit = formatQuantity(product.unit, language);
  const displayShopCity = localizeCity(product.shop_city, language);
  const stockCountDisplay =
    language === 'ne' ? toNepaliDigits(product.stock) : String(product.stock);
  const quantityDisplay =
    language === 'ne' ? toNepaliDigits(quantity) : String(quantity);

  const canPurchase = product.is_available && product.stock > 0;
  const stockLabel = !product.is_available
    ? t.marketplace.unavailable
    : product.in_stock
      ? t.marketplace.stockRemaining.replace('{count}', stockCountDisplay)
      : t.marketplace.outOfStock;

  const stockBg = !product.is_available
    ? colors.statusEndedBg
    : product.in_stock
      ? colors.successLight
      : colors.errorLight;

  const stockFg = !product.is_available
    ? colors.statusEndedText
    : product.in_stock
      ? colors.success
      : colors.errorDark;

  const addButtonTitle = !product.is_available
    ? t.marketplace.unavailable
    : product.stock <= 0
      ? t.marketplace.outOfStock
      : t.cart.addToCart;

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
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Hero Product Photo */}
      <View style={styles.heroPhotoWrap}>
        <MarketplaceImage
          uri={product.resolved_image_url || product.image_url}
          fallbackUri={product.image}
          categoryName={product.category_name}
          iconSize={ICON_SIZES.xl}
          accessibilityLabel={name}
          style={StyleSheet.absoluteFill}
        />

        {discountPercent > 0 ? (
          <View style={styles.heroDiscountBadge}>
            <Text maxFontSizeMultiplier={1.2} style={styles.heroDiscountText}>
              {discountOffLabel}
            </Text>
          </View>
        ) : null}

        {product.category_name ? (
          <View style={styles.heroCategoryBadge}>
            <AppIcon name="tag" size={ICON_SIZES.xs} color={colors.secondary} />
            <Text numberOfLines={1} style={styles.heroCategoryText}>
              {product.category_name}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Primary Product Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <Text accessibilityRole="header" style={styles.productName}>
          {name}
        </Text>

        <View style={styles.priceBlock}>
          <Text style={styles.priceText}>{effectivePriceLabel}</Text>
          {hasDiscount ? (
            <Text style={styles.strikePriceText}>{originalPriceLabel}</Text>
          ) : null}
          {displayUnit ? (
            <Text style={styles.unitText}>/ {displayUnit}</Text>
          ) : null}
          {savingsLabel ? (
            <View style={styles.savingsPill}>
              <Text style={styles.savingsPillText}>
                {t.marketplace.saveAmount.replace('{amount}', savingsLabel)}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.stockBadge, { backgroundColor: stockBg }]}>
          <Text style={[styles.stockText, { color: stockFg }]}>{stockLabel}</Text>
        </View>
      </Card>

      {/* Compact Trust Strip */}
      <Card variant="outlined" padding="md" style={styles.sectionCard}>
        <View style={styles.trustStripRow}>
          <View style={styles.trustItem}>
            <AppIcon name="cash" size={ICON_SIZES.sm} color={colors.success} />
            <Text numberOfLines={2} style={styles.trustText}>
              {t.marketplace.trustCod}
            </Text>
          </View>
          <View style={styles.trustDivider} />
          <View style={styles.trustItem}>
            <AppIcon name="wallet" size={ICON_SIZES.sm} color={colors.secondary} />
            <Text numberOfLines={2} style={styles.trustText}>
              {t.marketplace.trustDigitalPay}
            </Text>
          </View>
          <View style={styles.trustDivider} />
          <View style={styles.trustItem}>
            <AppIcon name="verified" size={ICON_SIZES.sm} color={colors.primary} />
            <Text numberOfLines={2} style={styles.trustText}>
              {t.marketplace.trustVerifiedShop}
            </Text>
          </View>
        </View>
      </Card>

      {/* Quantity Stepper & Add to Cart Card */}
      {isBuyer && <Card variant="default" padding="lg" style={styles.sectionCard}>
        <FeedbackBanner message={cartError} variant="error" />
        <FeedbackBanner message={cartSuccess} variant="success" />

        <View style={styles.qtyRow}>
          <Text style={styles.qtyLabel}>{t.cart.quantity}</Text>
          <View style={styles.stepperGroup}>
            <Pressable
              onPress={() => setQuantity((prev) => Math.max(1, prev - 1))}
              disabled={!canPurchase || quantity <= 1 || adding}
              accessibilityRole="button"
              accessibilityLabel={t.cart.decreaseQty}
              style={({ pressed }) => [
                styles.stepperBtn,
                (!canPurchase || quantity <= 1 || adding) && styles.stepperBtnDisabled,
                pressed && canPurchase && quantity > 1 && styles.pressedFade,
              ]}
            >
              <AppIcon
                name="minus"
                size={ICON_SIZES.sm}
                color={!canPurchase || quantity <= 1 ? colors.textMuted : colors.textPrimary}
              />
            </Pressable>

            <Text style={styles.qtyValue} maxFontSizeMultiplier={1.4}>
              {quantityDisplay}
            </Text>

            <Pressable
              onPress={() =>
                setQuantity((prev) => Math.min(product.stock, prev + 1))
              }
              disabled={!canPurchase || quantity >= product.stock || adding}
              accessibilityRole="button"
              accessibilityLabel={t.cart.increaseQty}
              style={({ pressed }) => [
                styles.stepperBtn,
                (!canPurchase || quantity >= product.stock || adding) &&
                  styles.stepperBtnDisabled,
                pressed && canPurchase && quantity < product.stock && styles.pressedFade,
              ]}
            >
              <AppIcon
                name="plus"
                size={ICON_SIZES.sm}
                color={
                  !canPurchase || quantity >= product.stock
                    ? colors.textMuted
                    : colors.textPrimary
                }
              />
            </Pressable>
          </View>
        </View>

        <Button
          title={addButtonTitle}
          onPress={handleAddToCart}
          variant="primary"
          fullWidth
          loading={adding}
          disabled={!canPurchase || adding}
          icon={
            <AppIcon
              name="cart"
              size={ICON_SIZES.sm}
              color={colors.textOnPrimary}
            />
          }
        />

        {cartSuccess ? (
          <View style={styles.viewCartWrap}>
            <Button
              title={t.cart.viewCart}
              onPress={() => navigation.navigate('Cart')}
              variant="secondary"
              fullWidth
            />
          </View>
        ) : null}
      </Card>}

      {/* Description Card (omitted cleanly when empty) */}
      {description ? (
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.marketplace.description}
            icon={<AppIcon name="book" size={ICON_SIZES.md} color={colors.secondary} />}
          />
          <Text style={styles.description}>{description}</Text>
        </Card>
      ) : null}

      {/* Tappable Shop Card */}
      <Card
        variant="default"
        padding="lg"
        onPress={() => navigation.navigate('ShopDetail', { shopId: product.shop })}
        accessibilityLabel={`${t.marketplace.soldBy}: ${product.shop_name}, ${displayShopCity}`}
        style={styles.shopCard}
      >
        <View style={styles.shopRow}>
          <View style={styles.shopIconCircle}>
            <AppIcon
              name="storefront"
              size={ICON_SIZES.md}
              color={isDark ? colors.textPrimary : colors.primary}
            />
          </View>
          <View style={styles.shopInfo}>
            <Text style={styles.soldByLabel}>{t.marketplace.soldBy}</Text>
            <Text style={styles.shopNameText}>{product.shop_name}</Text>
            {displayShopCity ? (
              <View style={styles.shopCityRow}>
                <AppIcon name="pin" size={ICON_SIZES.xs} color={colors.textSecondary} />
                <Text style={styles.shopCityText}>{displayShopCity}</Text>
              </View>
            ) : null}
          </View>
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
        </View>
      </Card>

      {isBuyer && <FrequentlyBoughtTogetherStrip
        products={recommendations}
        language={language}
        title={t.ai.frequentlyBoughtTitle}
        subtitle={t.ai.frequentlyBoughtSubtitle}
        currencyPrefix={t.marketplace.currencyPrefix}
        addLabel={t.ai.addOne}
        addingProductId={addingRecId}
        onPressProduct={(id) => navigation.navigate('ProductDetail', { productId: id })}
        onAddProduct={handleAddRecommendation}
      />}
    </ScrollView>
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
    content: {
      padding: SPACING.md,
    },
    headerCartBtn: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionCard: {
      marginBottom: SPACING.md,
    },
    heroPhotoWrap: {
      height: 260,
      width: '100%',
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.divider,
      overflow: 'hidden',
      position: 'relative',
      backgroundColor: colors.surfaceElevated,
      marginBottom: SPACING.md,
      ...SHADOWS.md,
    },
    heroDiscountBadge: {
      position: 'absolute',
      top: SPACING.sm,
      left: SPACING.sm,
      backgroundColor: colors.primary,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs + 1,
    },
    heroDiscountText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnPrimary,
    },
    heroCategoryBadge: {
      position: 'absolute',
      bottom: SPACING.sm,
      left: SPACING.sm,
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
    heroCategoryText: {
      ...TYPOGRAPHY.caption,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    productName: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
      marginBottom: SPACING.sm,
    },
    priceBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    priceText: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    strikePriceText: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
      textDecorationLine: 'line-through',
    },
    unitText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    savingsPill: {
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs + 1,
    },
    savingsPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    trustStripRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.xs,
    },
    trustItem: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
    },
    trustDivider: {
      width: BORDER_WIDTH.hairline,
      height: 22,
      backgroundColor: colors.divider,
    },
    trustText: {
      flexShrink: 1,
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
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
    qtyRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    qtyLabel: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    stepperGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    stepperBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperBtnDisabled: {
      opacity: OPACITY.disabled,
    },
    qtyValue: {
      minWidth: SPACING.xl,
      textAlign: 'center',
      ...TYPOGRAPHY.title,
      color: colors.textPrimary,
    },
    viewCartWrap: {
      marginTop: SPACING.sm,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
    description: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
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
      backgroundColor: colors.primaryLight,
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
      color: colors.textSecondary,
    },
    shopNameText: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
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
      color: colors.textSecondary,
    },
  });
}
