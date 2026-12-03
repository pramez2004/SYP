import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  AppIcon,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SectionHeader,
  SkeletonCard,
  TextInput,
} from '../components/ui';
import { APP_CONFIG } from '../constants/config';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  checkoutCart,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItemQuantity,
} from '../services/orderService';
import { CartItem, CartResponse } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import {
  formatCurrencyNPR,
  getLocalizedProductName,
} from '../utils/marketplaceUtils';

function resolveInitialCity(userCity?: string): string {
  const normalized = userCity?.trim();
  if (
    normalized &&
    APP_CONFIG.SUPPORTED_CITIES.some(
      (supported) => supported.toLowerCase() === normalized.toLowerCase(),
    )
  ) {
    return (
      APP_CONFIG.SUPPORTED_CITIES.find(
        (supported) => supported.toLowerCase() === normalized.toLowerCase(),
      ) || APP_CONFIG.SUPPORTED_CITIES[0]
    );
  }
  return APP_CONFIG.SUPPORTED_CITIES[0];
}

export default function CartScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language } = useLanguage();

  const [cart, setCart] = useState<CartResponse>({
    items: [],
    item_count: 0,
    cart_total: '0.00',
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<number | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  const [deliveryCity, setDeliveryCity] = useState(() =>
    resolveInitialCity(user?.city),
  );
  const [deliveryAddress, setDeliveryAddress] = useState(
    user?.address?.trim() || '',
  );
  const [deliveryPhone, setDeliveryPhone] = useState(
    user?.phone_number?.trim() || '',
  );
  const [customerNote, setCustomerNote] = useState('');

  const loadCart = useCallback(async () => {
    setLoadError('');
    try {
      const data = await getCart();
      setCart(data);
    } catch (error) {
      setLoadError(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadCart();
    const unsubscribe = navigation.addListener('focus', () => {
      loadCart();
    });
    return unsubscribe;
  }, [loadCart, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionError('');
    loadCart();
  };

  const handleUpdateQty = async (item: CartItem, nextQty: number) => {
    if (nextQty < 1 || nextQty > item.product_detail.stock) {
      return;
    }
    setActionError('');
    setMutatingId(item.id);
    try {
      await updateCartItemQuantity(item.id, nextQty);
      await loadCart();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleRemoveItem = async (item: CartItem) => {
    setActionError('');
    setMutatingId(item.id);
    try {
      await removeCartItem(item.id);
      await loadCart();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleClearCart = () => {
    Alert.alert(t.cart.clearConfirmTitle, t.cart.clearConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.cart.clearCart,
        style: 'destructive',
        onPress: async () => {
          setActionError('');
          try {
            await clearCart();
            setCart({ items: [], item_count: 0, cart_total: '0.00' });
          } catch (error) {
            setActionError(
              extractReadableError(error, t.common.error, t.common.networkError),
            );
          }
        },
      },
    ]);
  };

  const handleCheckout = async () => {
    setActionError('');

    if (!deliveryCity.trim() || !deliveryAddress.trim() || !deliveryPhone.trim()) {
      setActionError(t.common.required);
      return;
    }

    setCheckingOut(true);
    try {
      const response = await checkoutCart({
        delivery_city: deliveryCity.trim(),
        delivery_address: deliveryAddress.trim(),
        delivery_phone: deliveryPhone.trim(),
        customer_note: customerNote.trim(),
      });
      setCart({ items: [], item_count: 0, cart_total: '0.00' });
      const count = response.orders.length;
      const successBody =
        count > 1
          ? t.cart.multiOrderPlacedSuccess.replace('{count}', String(count))
          : t.cart.orderPlacedSuccess;

      Alert.alert(t.cart.orderPlacedTitle, successBody, [
        {
          text: t.common.ok,
          onPress: () =>
            navigation.navigate('MainTabs', { screen: 'OrdersTab' }),
        },
      ]);
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setCheckingOut(false);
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

  if (loadError) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={loadError}
          retryLabel={t.common.retry}
          onRetry={loadCart}
          retrying={refreshing}
        />
      </View>
    );
  }

  if (cart.items.length === 0) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.emptyWrap}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
      >
        <EmptyState
          iconName="cart"
          title={t.cart.emptyTitle}
          message={t.cart.emptyMessage}
          actionLabel={t.cart.browseMarketplace}
          onAction={() =>
            navigation.navigate('MainTabs', { screen: 'MarketplaceTab' })
          }
        />
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        keyboardShouldPersistTaps="handled"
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
        <FeedbackBanner message={actionError} variant="error" />

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionCount}>
            {t.cart.itemsInCart.replace('{count}', String(cart.item_count))}
          </Text>
          <Pressable
            onPress={handleClearCart}
            disabled={checkingOut}
            accessibilityRole="button"
            accessibilityLabel={t.cart.clearCart}
            style={({ pressed }) => [
              styles.clearLinkBtn,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon name="trash" size={ICON_SIZES.xs} color={COLORS.errorDark} />
            <Text style={styles.clearLinkText}>{t.cart.clearCart}</Text>
          </Pressable>
        </View>

        {/* Cart Items */}
        {cart.items.map((item) => {
          const product = item.product_detail;
          const name = getLocalizedProductName(product, language);
          const isBusy = mutatingId === item.id || checkingOut;
          const unitPriceLabel = formatCurrencyNPR(
            product.effective_price,
            t.marketplace.currencyPrefix,
          );
          const lineTotalLabel = formatCurrencyNPR(
            item.line_total,
            t.marketplace.currencyPrefix,
          );

          return (
            <Card key={item.id} variant="default" padding="md" style={styles.itemCard}>
              <View style={styles.itemTopRow}>
                <Pressable
                  onPress={() =>
                    navigation.navigate('ProductDetail', { productId: product.id })
                  }
                  style={styles.itemTitleCol}
                >
                  <Text numberOfLines={2} style={styles.itemTitle}>
                    {name}
                  </Text>
                  <View style={styles.shopMetaRow}>
                    <AppIcon
                      name="storefront"
                      size={ICON_SIZES.xs}
                      color={COLORS.textSecondary}
                    />
                    <Text numberOfLines={1} style={styles.shopMetaText}>
                      {product.shop_name}
                      {product.shop_city ? ` · ${product.shop_city}` : ''}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => handleRemoveItem(item)}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.cart.removeItem}: ${name}`}
                  style={({ pressed }) => [
                    styles.removeIconBtn,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <AppIcon name="trash" size={ICON_SIZES.sm} color={COLORS.errorDark} />
                </Pressable>
              </View>

              <View style={styles.itemBottomRow}>
                <View style={styles.priceStack}>
                  <Text style={styles.unitLabel}>{unitPriceLabel}</Text>
                  <Text style={styles.lineTotalLabel}>
                    {t.cart.itemSubtotal}: {lineTotalLabel}
                  </Text>
                </View>

                <View style={styles.stepperGroup}>
                  <Pressable
                    onPress={() => handleUpdateQty(item, item.quantity - 1)}
                    disabled={isBusy || item.quantity <= 1}
                    accessibilityRole="button"
                    accessibilityLabel={t.cart.decreaseQty}
                    style={({ pressed }) => [
                      styles.stepperBtn,
                      (isBusy || item.quantity <= 1) && styles.stepperBtnDisabled,
                      pressed && !isBusy && item.quantity > 1 && styles.pressedFade,
                    ]}
                  >
                    <AppIcon
                      name="minus"
                      size={ICON_SIZES.sm}
                      color={
                        isBusy || item.quantity <= 1
                          ? COLORS.textMuted
                          : COLORS.textPrimary
                      }
                    />
                  </Pressable>

                  <Text style={styles.qtyValue} maxFontSizeMultiplier={1.4}>
                    {item.quantity}
                  </Text>

                  <Pressable
                    onPress={() => handleUpdateQty(item, item.quantity + 1)}
                    disabled={isBusy || item.quantity >= product.stock}
                    accessibilityRole="button"
                    accessibilityLabel={t.cart.increaseQty}
                    style={({ pressed }) => [
                      styles.stepperBtn,
                      (isBusy || item.quantity >= product.stock) &&
                        styles.stepperBtnDisabled,
                      pressed &&
                        !isBusy &&
                        item.quantity < product.stock &&
                        styles.pressedFade,
                    ]}
                  >
                    <AppIcon
                      name="plus"
                      size={ICON_SIZES.sm}
                      color={
                        isBusy || item.quantity >= product.stock
                          ? COLORS.textMuted
                          : COLORS.textPrimary
                      }
                    />
                  </Pressable>
                </View>
              </View>
            </Card>
          );
        })}

        {/* Order Summary & COD Checkout Card */}
        <Card variant="default" padding="lg" style={styles.checkoutCard}>
          <SectionHeader
            title={t.cart.checkoutTitle}
            icon={<AppIcon name="receipt" size={ICON_SIZES.md} color={COLORS.secondary} />}
          />

          <View style={styles.totalSummaryRow}>
            <Text style={styles.totalSummaryLabel}>{t.cart.cartTotal}</Text>
            <Text style={styles.totalSummaryValue}>
              {formatCurrencyNPR(cart.cart_total, t.marketplace.currencyPrefix)}
            </Text>
          </View>

          <View style={styles.codBadge}>
            <AppIcon name="truck" size={ICON_SIZES.sm} color={COLORS.success} />
            <Text style={styles.codBadgeText}>{t.cart.paymentMethodBadge}</Text>
          </View>

          <Text style={styles.fieldLabel}>{t.cart.deliveryCity} *</Text>
          <View style={styles.cityChipsRow}>
            {APP_CONFIG.SUPPORTED_CITIES.map((option) => {
              const selected = deliveryCity === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setDeliveryCity(option)}
                  disabled={checkingOut}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.cityChip,
                    selected && styles.cityChipActive,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <Text
                    style={[
                      styles.cityChipText,
                      selected && styles.cityChipTextActive,
                    ]}
                  >
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            label={t.cart.deliveryAddress}
            placeholder={t.cart.deliveryAddressPlaceholder}
            value={deliveryAddress}
            onChangeText={setDeliveryAddress}
            required
            editable={!checkingOut}
          />

          <TextInput
            label={t.cart.deliveryPhone}
            placeholder={t.auth.phonePlaceholder}
            value={deliveryPhone}
            onChangeText={setDeliveryPhone}
            keyboardType="phone-pad"
            required
            editable={!checkingOut}
          />

          <TextInput
            label={t.cart.customerNote}
            placeholder={t.cart.customerNotePlaceholder}
            value={customerNote}
            onChangeText={setCustomerNote}
            multiline
            numberOfLines={2}
            editable={!checkingOut}
          />

          <Button
            title={t.cart.placeOrder}
            onPress={handleCheckout}
            variant="primary"
            fullWidth
            loading={checkingOut}
            disabled={checkingOut}
            icon={
              <AppIcon
                name="check"
                size={ICON_SIZES.sm}
                color={COLORS.textOnPrimary}
              />
            }
          />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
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
  emptyWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: SPACING.md,
    flexGrow: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  sectionCount: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  clearLinkBtn: {
    minHeight: TOUCH_TARGET.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  clearLinkText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.errorDark,
  },
  itemCard: {
    marginBottom: SPACING.sm,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  itemTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  itemTitle: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  shopMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xxs,
  },
  shopMetaText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  removeIconBtn: {
    width: TOUCH_TARGET.min,
    height: TOUCH_TARGET.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBottomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: BORDER_WIDTH.hairline,
    borderTopColor: COLORS.divider,
  },
  priceStack: {
    flexGrow: 1,
    minWidth: COMPONENT_SIZES.dayBadgeSize * 2.5,
  },
  unitLabel: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  lineTotalLabel: {
    ...TYPOGRAPHY.bodyLarge,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
    marginTop: SPACING.xxs,
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  stepperBtn: {
    width: TOUCH_TARGET.min,
    height: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: OPACITY.disabled,
  },
  qtyValue: {
    minWidth: SPACING.lg,
    textAlign: 'center',
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  checkoutCard: {
    marginTop: SPACING.sm,
  },
  totalSummaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: BORDER_WIDTH.hairline,
    borderBottomColor: COLORS.divider,
    marginBottom: SPACING.md,
  },
  totalSummaryLabel: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  totalSummaryValue: {
    ...TYPOGRAPHY.heading,
    color: COLORS.primary,
  },
  codBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.successLight,
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.md,
  },
  codBadgeText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.success,
  },
  fieldLabel: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  cityChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  cityChip: {
    minHeight: TOUCH_TARGET.min,
    minWidth: COMPONENT_SIZES.roleOptionMinWidth,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  cityChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
    borderWidth: BORDER_WIDTH.focus,
  },
  cityChipText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    fontWeight: FONT_WEIGHTS.medium,
  },
  cityChipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  pressedFade: {
    opacity: OPACITY.pressed,
  },
});
