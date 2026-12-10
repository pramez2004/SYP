import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { ProductCard } from '../components/marketplace/MarketplaceCards';
import { MarketplaceImage } from '../components/marketplace/MarketplaceImage';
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
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { API_ENDPOINTS } from '../constants/config';
import PaginationFooter from '../components/ui/PaginationFooter';
import { useLanguage } from '../context/LanguageContext';
import { usePagedCollection } from '../hooks/usePagedCollection';
import { fetchPage } from '../services/fetchPage';
import { useTheme } from '../context/ThemeContext';
import {
  generateSellerListingWithAI,
  getSellerDemandAlerts,
} from '../services/aiService';
import {
  createProduct,
  deleteProduct,
  getMyShop,
  updateProduct,
} from '../services/marketplaceService';
import {
  AISellerDemandResponse,
  Category,
  Product,
  ProductPayload,
  ShopDetail,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { getLocalizedCategoryName, getLocalizedProductName } from '../utils/marketplaceUtils';

export default function MyProductsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);



  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [nameEn, setNameEn] = useState('');
  const [nameNe, setNameNe] = useState('');
  const [descEn, setDescEn] = useState('');
  const [descNe, setDescNe] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [price, setPrice] = useState('');
  const [discountPrice, setDiscountPrice] = useState('');
  const [unit, setUnit] = useState('');
  const [stock, setStock] = useState('10');
  const [isAvailable, setIsAvailable] = useState(true);
  const [pickedImage, setPickedImage] = useState<{
    uri: string;
    name: string;
    type: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [autoFilling, setAutoFilling] = useState(false);
  const [aiFillNotice, setAiFillNotice] = useState('');

  const categoriesList = usePagedCollection<Category>(API_ENDPOINTS.MARKETPLACE_CATEGORIES);
  const productList = usePagedCollection<Product, {
    shops: ShopDetail[];
    demand: AISellerDemandResponse | null;
  }>(API_ENDPOINTS.MARKETPLACE_MY_PRODUCTS, {}, {
    protected: true,
    refreshOnFocus: true,
    read: async (request) => {
      const page = fetchPage<Product>(API_ENDPOINTS.MARKETPLACE_MY_PRODUCTS, {}, request);
      if (request.page !== 1) return page;
      const { authSession, signal } = request;
      const [response, shops, demand] = await Promise.all([
        page,
        getMyShop({ authSession, signal }),
        getSellerDemandAlerts().catch(() => null),
      ]);
      return { ...response, meta: { shops, demand } };
    },
  });
  const {
    items: products,
    loading,
    refreshing,
    refresh: reloadProducts,
    refreshAfterMutation,
  } = productList;
  const categories = categoriesList.items;
  const shops = productList.meta?.shops ?? [];
  const demandData = productList.meta?.demand;
  const loadError = productList.initialError
    ? extractReadableError(productList.initialError.cause, t.common.loadFailed, t.common.networkError)
    : '';

  const loadAll = async () => {
    await Promise.all([reloadProducts(), categoriesList.refresh()]);
  };

  const onRefresh = () => {
    setStatusMessage('');
    void loadAll();
  };

  const verifiedActiveShop = shops.find((s) => s.is_verified && s.is_active) || null;
  const hasAnyShop = shops.length > 0;
  const canAddProducts = Boolean(verifiedActiveShop);

  const resetForm = () => {
    setEditingProduct(null);
    setNameEn('');
    setNameNe('');
    setDescEn('');
    setDescNe('');
    setCategoryId(categories[0]?.id ?? null);
    setPrice('');
    setDiscountPrice('');
    setUnit('');
    setStock('10');
    setIsAvailable(true);
    setPickedImage(null);
    setFormError('');
    setAiFillNotice('');
  };

  const openAddForm = () => {
    resetForm();
    setStatusMessage('');
    setShowForm(true);
  };

  const openEditForm = (product: Product) => {
    setEditingProduct(product);
    setNameEn(product.name_en);
    setNameNe(product.name_ne || '');
    setDescEn(product.description_en || '');
    setDescNe(product.description_ne || '');
    setCategoryId(product.category);
    setPrice(String(product.price));
    setDiscountPrice(product.discount_price ? String(product.discount_price) : '');
    setUnit(product.unit || '');
    setStock(String(product.stock));
    setIsAvailable(product.is_available);
    setPickedImage(null);
    setFormError('');
    setAiFillNotice('');
    setStatusMessage('');
    setShowForm(true);
  };

  const handleChoosePhoto = async () => {
    setFormError('');
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setFormError(t.seller.photoPermissionDenied);
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.75,
      });
      if (result.canceled || !result.assets?.length) {
        return;
      }
      const asset = result.assets[0];
      const fallbackName = asset.uri.split('/').pop() || 'product-photo.jpg';
      const fileName = asset.fileName?.trim() || fallbackName;
      const ext = fileName.split('.').pop()?.toLowerCase();
      const mimeType =
        asset.mimeType ||
        (ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg');
      setPickedImage({
        uri: asset.uri,
        name: fileName,
        type: mimeType,
      });
    } catch (error) {
      setFormError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    }
  };

  const handleAutoFillWithAI = async () => {
    setFormError('');
    setAiFillNotice('');
    const trimmedName = nameEn.trim();
    if (!trimmedName) {
      setFormError(t.ai.autoFillNeedName);
      return;
    }

    setAutoFilling(true);
    try {
      const result = await generateSellerListingWithAI({
        name_en: trimmedName,
        notes: descEn.trim() || undefined,
      });
      if (result.name_ne?.trim()) {
        setNameNe(result.name_ne.trim());
      }
      if (result.description_en?.trim()) {
        setDescEn(result.description_en.trim());
      }
      if (result.description_ne?.trim()) {
        setDescNe(result.description_ne.trim());
      }
      if (
        result.suggested_category_id !== null &&
        categories.some((c) => c.id === result.suggested_category_id)
      ) {
        setCategoryId(result.suggested_category_id);
      }
      const sourceLabel =
        result.source === 'groq' ? t.ai.sourceGroq : t.ai.sourceOffline;
      setAiFillNotice(t.ai.autoFillSuccess.replace('{source}', sourceLabel));
    } catch (error) {
      setFormError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAutoFilling(false);
    }
  };

  const formatDaysUntilBadge = (days: number): string => {
    if (days === 0) {
      return t.ai.sellerDaysUntilToday;
    }
    if (days === 1) {
      return t.ai.sellerDaysUntilTomorrow;
    }
    const displayDays =
      language === 'ne' ? toNepaliDigits(days) : String(days);
    return t.ai.sellerDaysUntilMany.replace('{days}', displayDays);
  };

  const handleSaveProduct = async () => {
    setFormError('');
    setStatusMessage('');

    const parsedPrice = Number(price);
    if (!nameEn.trim() || !price.trim() || !stock.trim()) {
      setFormError(t.common.required);
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFormError(t.seller.invalidPrice);
      return;
    }

    const parsedStock = Number(stock);
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setFormError(t.seller.invalidStock);
      return;
    }

    let normalizedDiscount: string | null = null;
    if (discountPrice.trim()) {
      const parsedDiscount = Number(discountPrice.trim());
      if (
        !Number.isFinite(parsedDiscount) ||
        parsedDiscount <= 0 ||
        parsedDiscount >= parsedPrice
      ) {
        setFormError(t.seller.invalidDiscountPrice);
        return;
      }
      normalizedDiscount = parsedDiscount.toFixed(2);
    }

    const payload: ProductPayload = {
      name_en: nameEn.trim(),
      name_ne: nameNe.trim(),
      description_en: descEn.trim(),
      description_ne: descNe.trim(),
      category: categoryId,
      price: parsedPrice.toFixed(2),
      discount_price: normalizedDiscount,
      unit: unit.trim(),
      stock: parsedStock,
      is_available: isAvailable,
    };

    if (!editingProduct && verifiedActiveShop) {
      payload.shop = verifiedActiveShop.id;
    }

    let requestBody: ProductPayload | FormData = payload;
    if (pickedImage) {
      const formData = new FormData();
      formData.append('name_en', payload.name_en);
      formData.append('name_ne', payload.name_ne || '');
      formData.append('description_en', payload.description_en || '');
      formData.append('description_ne', payload.description_ne || '');
      formData.append('price', payload.price);
      formData.append('unit', payload.unit || '');
      formData.append('stock', String(payload.stock));
      formData.append('is_available', isAvailable ? 'true' : 'false');
      if (normalizedDiscount !== null) {
        formData.append('discount_price', normalizedDiscount);
      } else if (editingProduct) {
        formData.append('discount_price', '');
      }
      if (categoryId !== null) {
        formData.append('category', String(categoryId));
      }
      if (!editingProduct && verifiedActiveShop) {
        formData.append('shop', String(verifiedActiveShop.id));
      }
      formData.append('image', {
        uri: pickedImage.uri,
        name: pickedImage.name,
        type: pickedImage.type,
      } as any);
      requestBody = formData;
    }

    setSaving(true);
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, requestBody);
        setStatusMessage(t.seller.productUpdatedSuccess);
      } else {
        await createProduct(requestBody);
        setStatusMessage(t.seller.productCreatedSuccess);
      }
      setPickedImage(null);
      setShowForm(false);
      await refreshAfterMutation();
    } catch (error) {
      setFormError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteProduct = (product: Product) => {
    const productTitle = getLocalizedProductName(product, language);
    Alert.alert(
      t.seller.deleteConfirmTitle,
      t.seller.deleteConfirmMessage.replace('{name}', productTitle),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.seller.deleteProduct,
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteProduct(product.id);
              setStatusMessage(t.seller.productDeletedSuccess);
              await refreshAfterMutation();
            } catch (error) {
              setFormError(
                extractReadableError(error, t.common.error, t.common.networkError),
              );
            }
          },
        },
      ],
    );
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
          onRetry={loadAll}
          retrying={refreshing}
        />
      </View>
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
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Verification Gate Notice */}
        {!canAddProducts ? (
          <Card variant="outlined" padding="lg" style={styles.noticeCard}>
            <View style={styles.noticeRow}>
              <AppIcon name="clock" size={ICON_SIZES.md} color={colors.warning} />
              <View style={styles.noticeTextWrap}>
                <Text style={styles.noticeTitle}>
                  {hasAnyShop ? t.seller.verifyRequiredTitle : t.seller.needShopTitle}
                </Text>
                <Text style={styles.noticeDesc}>
                  {hasAnyShop ? t.seller.verifyRequiredDesc : t.seller.needShopDesc}
                </Text>
              </View>
            </View>
            <View style={styles.noticeAction}>
              <Button
                title={t.seller.goToMyShop}
                onPress={() => navigation.navigate('MyShop')}
                variant="secondary"
                fullWidth
              />
            </View>
          </Card>
        ) : null}

        <FeedbackBanner message={statusMessage} variant="success" />
        {!showForm ? <FeedbackBanner message={formError} variant="error" /> : null}

        {/* Restock & Demand Alerts Card */}
        {!showForm && demandData ? (
          <Card variant="elevated" padding="lg" style={styles.demandCard}>
            <SectionHeader
              title={t.ai.sellerDemandTitle}
              subtitle={t.ai.sellerDemandSubtitle.replace(
                '{days}',
                language === 'ne'
                  ? toNepaliDigits(demandData.window_days)
                  : String(demandData.window_days),
              )}
              icon={
                <AppIcon
                  name="trending-up"
                  size={ICON_SIZES.md}
                  color={colors.secondary}
                />
              }
            />

            {demandData.alerts.length === 0 ? (
              <Text style={styles.demandEmptyText}>{t.ai.sellerDemandEmpty}</Text>
            ) : (
              <View style={styles.demandAlertsList}>
                {demandData.alerts.slice(0, 3).map((alert) => {
                  const festTitle =
                    language === 'ne'
                      ? alert.festival_name_ne
                      : alert.festival_name_en;
                  return (
                    <View key={alert.festival_id} style={styles.demandAlertItem}>
                      <View style={styles.demandAlertHeader}>
                        <Text numberOfLines={1} style={styles.demandFestName}>
                          {festTitle}
                        </Text>
                        <View style={styles.demandDaysPill}>
                          <Text style={styles.demandDaysText}>
                            {formatDaysUntilBadge(alert.days_until)}
                          </Text>
                        </View>
                      </View>

                      {alert.high_demand_items.length > 0 ? (
                        <View style={styles.demandChipsWrap}>
                          {alert.high_demand_items.slice(0, 5).map((item, idx) => (
                            <View
                              key={`${alert.festival_id}-${idx}`}
                              style={[
                                styles.demandChip,
                                item.seller_has_match && styles.demandChipMatched,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.demandChipText,
                                  item.seller_has_match &&
                                    styles.demandChipTextMatched,
                                ]}
                              >
                                {language === 'ne' ? item.name_ne : item.name_en}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      {alert.low_stock_products.length > 0 ? (
                        <View style={styles.lowStockBox}>
                          <AppIcon
                            name="alert"
                            size={ICON_SIZES.xs}
                            color={colors.warning}
                          />
                          <Text style={styles.lowStockText}>
                            {t.ai.sellerLowStockTitle}:{' '}
                            {alert.low_stock_products
                              .map((prod) => {
                                const prodTitle =
                                  language === 'ne' && prod.name_ne
                                    ? prod.name_ne
                                    : prod.name_en;
                                const stockVal =
                                  language === 'ne'
                                    ? toNepaliDigits(prod.stock)
                                    : String(prod.stock);
                                return `${prodTitle} (${t.ai.sellerStockCount.replace('{count}', stockVal)})`;
                              })
                              .join(', ')}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}
          </Card>
        ) : null}

        {/* Add Product Trigger */}
        {!showForm ? (
          <View style={styles.addBtnWrap}>
            <Button
              title={t.seller.addProduct}
              onPress={openAddForm}
              variant="primary"
              fullWidth
              disabled={!canAddProducts}
              icon={
                <AppIcon
                  name="plus"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              }
            />
          </View>
        ) : null}

        {/* Add / Edit Product Form */}
        {showForm ? (
          <Card variant="default" padding="lg" style={styles.formCard}>
            <SectionHeader
              title={editingProduct ? t.seller.editProduct : t.seller.addProduct}
              icon={<AppIcon name="package" size={ICON_SIZES.md} color={colors.secondary} />}
            />

            <FeedbackBanner message={formError} variant="error" />
            <FeedbackBanner message={aiFillNotice} variant="success" />

            <TextInput
              label={t.seller.productNameEn}
              placeholder={t.seller.productNameEnPlaceholder}
              value={nameEn}
              onChangeText={setNameEn}
              required
              editable={!saving && !autoFilling}
            />

            <View style={styles.autoFillWrap}>
              <Button
                title={t.ai.autoFillButton}
                onPress={handleAutoFillWithAI}
                variant="secondary"
                fullWidth
                loading={autoFilling}
                disabled={saving || autoFilling}
                icon={
                  <AppIcon
                    name="auto-fix"
                    size={ICON_SIZES.sm}
                    color={colors.secondary}
                  />
                }
              />
            </View>

            <TextInput
              label={t.seller.productNameNe}
              placeholder={t.seller.productNameNePlaceholder}
              value={nameNe}
              onChangeText={setNameNe}
              editable={!saving}
            />

            {(categories.length > 0 || categoriesList.loading
              || categoriesList.refreshing || categoriesList.initialError || categoriesList.refreshError) ? (
              <View style={styles.categoryWrap}>
                <Text style={styles.fieldLabel}>{t.seller.categoryLabel}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.categoryChipsRow}
                >
                  {categories.map((cat) => {
                    const selected = categoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setCategoryId(selected ? null : cat.id)}
                        disabled={saving}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.categoryChip,
                          selected && styles.categoryChipActive,
                          pressed && styles.pressedFade,
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.categoryChipText,
                            selected && styles.categoryChipTextActive,
                          ]}
                        >
                          {getLocalizedCategoryName(cat, language)}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <PaginationFooter list={categoriesList} section={t.seller.categoryLabel} compact />
                </ScrollView>
              </View>
            ) : null}

            <TextInput
              label={t.seller.priceLabel}
              placeholder="150.00"
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              required
              editable={!saving}
            />

            <TextInput
              label={t.seller.discountPriceLabel}
              placeholder="120.00"
              value={discountPrice}
              onChangeText={setDiscountPrice}
              keyboardType="decimal-pad"
              editable={!saving}
            />

            <TextInput
              label={t.seller.unitLabel}
              placeholder={t.seller.unitPlaceholder}
              value={unit}
              onChangeText={setUnit}
              editable={!saving}
            />

            <TextInput
              label={t.seller.stockLabel}
              placeholder="10"
              value={stock}
              onChangeText={setStock}
              keyboardType="number-pad"
              required
              editable={!saving}
            />

            <TextInput
              label={t.seller.productDescEn}
              value={descEn}
              onChangeText={setDescEn}
              multiline
              numberOfLines={2}
              editable={!saving}
            />

            <TextInput
              label={t.seller.productDescNe}
              value={descNe}
              onChangeText={setDescNe}
              multiline
              numberOfLines={2}
              editable={!saving}
            />

            {/* Product Photo Picker */}
            <View style={styles.photoPickerSection}>
              <Text style={styles.fieldLabel}>{t.seller.productPhotoLabel}</Text>
              <View style={styles.photoPreviewBox}>
                <MarketplaceImage
                  uri={
                    pickedImage?.uri ||
                    editingProduct?.resolved_image_url ||
                    editingProduct?.image_url ||
                    editingProduct?.image ||
                    null
                  }
                  iconSize={ICON_SIZES.xl}
                  style={StyleSheet.absoluteFill}
                />
              </View>
              <Text style={styles.photoHintText}>{t.seller.photoHint}</Text>
              <View style={styles.photoBtnRow}>
                <View style={styles.formButtonHalf}>
                  <Button
                    title={
                      pickedImage ||
                      editingProduct?.resolved_image_url ||
                      editingProduct?.image_url ||
                      editingProduct?.image
                        ? t.seller.changePhoto
                        : t.seller.choosePhoto
                    }
                    onPress={handleChoosePhoto}
                    variant="secondary"
                    fullWidth
                    disabled={saving}
                    icon={
                      <AppIcon
                        name="image"
                        size={ICON_SIZES.sm}
                        color={colors.secondary}
                      />
                    }
                  />
                </View>
                {pickedImage ? (
                  <View style={styles.formButtonHalf}>
                    <Button
                      title={t.seller.removeSelectedPhoto}
                      onPress={() => setPickedImage(null)}
                      variant="ghost"
                      fullWidth
                      disabled={saving}
                    />
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t.seller.availableLabel}</Text>
              <Switch
                value={isAvailable}
                onValueChange={setIsAvailable}
                disabled={saving}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={isAvailable ? colors.primary : colors.surface}
              />
            </View>

            <View style={styles.formButtonsRow}>
              <View style={styles.formButtonHalf}>
                <Button
                  title={t.common.cancel}
                  onPress={() => setShowForm(false)}
                  variant="ghost"
                  fullWidth
                  disabled={saving}
                />
              </View>
              <View style={styles.formButtonHalf}>
                <Button
                  title={editingProduct ? t.seller.updateProduct : t.seller.addProduct}
                  onPress={handleSaveProduct}
                  variant="primary"
                  fullWidth
                  loading={saving}
                  disabled={saving}
                />
              </View>
            </View>
          </Card>
        ) : null}

        {/* Own Products List */}
        {products.length === 0 ? (
          <EmptyState
            iconName="package"
            message={t.seller.noOwnProducts}
          />
        ) : (
          products.map((item) => (
            <View key={item.id} style={styles.productItemWrap}>
              <ProductCard
                product={item}
                language={language}
                currencyPrefix={t.marketplace.currencyPrefix}
                inStockLabel={t.marketplace.inStock}
                lowStockLabel={t.marketplace.lowStock}
                outOfStockLabel={t.marketplace.outOfStock}
                unavailableLabel={t.marketplace.unavailable}
                layout="full"
                onPress={() => navigation.navigate('ProductDetail', { productId: item.id })}
              />
              <View style={styles.itemActionsRow}>
                <Pressable
                  onPress={() => openEditForm(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.seller.editProduct}: ${getLocalizedProductName(item, language)}`}
                  style={({ pressed }) => [
                    styles.itemActionBtn,
                    styles.editBtn,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <AppIcon name="edit" size={ICON_SIZES.xs} color={colors.secondary} />
                  <Text style={styles.editBtnText}>{t.seller.editProduct}</Text>
                </Pressable>

                <Pressable
                  onPress={() => confirmDeleteProduct(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.seller.deleteProduct}: ${getLocalizedProductName(item, language)}`}
                  style={({ pressed }) => [
                    styles.itemActionBtn,
                    styles.deleteBtn,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <AppIcon name="trash" size={ICON_SIZES.xs} color={colors.errorDark} />
                  <Text style={styles.deleteBtnText}>{t.seller.deleteProduct}</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
        <PaginationFooter list={productList} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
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
    scrollContent: {
      padding: SPACING.md,
      flexGrow: 1,
    },
    noticeCard: {
      marginBottom: SPACING.md,
      backgroundColor: colors.warningLight,
      borderColor: colors.warning,
    },
    noticeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    noticeTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    noticeTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.warning,
    },
    noticeDesc: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    noticeAction: {
      marginTop: SPACING.md,
    },
    addBtnWrap: {
      marginBottom: SPACING.md,
    },
    formCard: {
      marginBottom: SPACING.md,
    },
    fieldLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    categoryWrap: {
      marginBottom: SPACING.md,
    },
    categoryChipsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    categoryChip: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    categoryChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    categoryChipText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    categoryChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    switchRow: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.md,
      marginBottom: SPACING.md,
    },
    switchLabel: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    formButtonsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    formButtonHalf: {
      flex: 1,
      minWidth: SPACING.xxl * 2.5,
    },
    productItemWrap: {
      marginBottom: SPACING.md,
    },
    itemActionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    itemActionBtn: {
      flex: 1,
      minWidth: SPACING.xxl * 2.5,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      borderWidth: BORDER_WIDTH.hairline,
      paddingHorizontal: SPACING.sm,
    },
    editBtn: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    editBtnText: {
      ...TYPOGRAPHY.body,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    deleteBtn: {
      backgroundColor: colors.errorLight,
      borderColor: isDark ? colors.errorDark : colors.error,
    },
    deleteBtnText: {
      ...TYPOGRAPHY.body,
      color: colors.errorDark,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
    demandCard: {
      marginBottom: SPACING.md,
      borderColor: colors.medallionRing,
    },
    demandEmptyText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    demandAlertsList: {
      gap: SPACING.sm,
    },
    demandAlertItem: {
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: SPACING.sm,
      gap: SPACING.xs,
    },
    demandAlertHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    demandFestName: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.primary : colors.primaryDark,
    },
    demandDaysPill: {
      backgroundColor: colors.medallionBg,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      flexShrink: 0,
    },
    demandDaysText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    demandChipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    demandChip: {
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    demandChipMatched: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    demandChipText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    demandChipTextMatched: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    lowStockBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.xs,
      backgroundColor: colors.warningLight,
      borderRadius: BORDER_RADIUS.sm,
      padding: SPACING.xs,
    },
    lowStockText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.caption,
      color: colors.warning,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    autoFillWrap: {
      marginBottom: SPACING.md,
    },
    photoPickerSection: {
      marginBottom: SPACING.md,
      gap: SPACING.xs,
    },
    photoPreviewBox: {
      height: 160,
      width: '100%',
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      overflow: 'hidden',
      backgroundColor: colors.surfaceElevated,
    },
    photoHintText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    photoBtnRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginTop: SPACING.xxs,
    },
  });
}
