import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  AppIcon,
  Button,
  Card,
  ErrorState,
  SectionHeader,
  SkeletonCard,
  TextInput,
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
  createShop,
  getMyShop,
  updateShop,
} from '../services/marketplaceService';
import { ShopDetail } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import { localizeCity } from '../utils/marketplaceUtils';

export default function MyShopScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [name, setName] = useState('');
  const [city, setCity] = useState(
    user?.city?.trim() || APP_CONFIG.SUPPORTED_CITIES[0],
  );
  const [phone, setPhone] = useState(user?.phone_number?.trim() || '');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  const populateForm = useCallback((existing: ShopDetail) => {
    setShop(existing);
    setName(existing.name || '');
    setCity(existing.city || APP_CONFIG.SUPPORTED_CITIES[0]);
    setPhone(existing.phone || '');
    setAddress(existing.address || '');
    setDescription(existing.description || '');
    setIsActive(existing.is_active);
  }, []);

  const loadShop = useCallback(async () => {
    setLoadError('');
    try {
      const shops = await getMyShop();
      if (shops.length > 0) {
        populateForm(shops[0]);
      } else {
        setShop(null);
      }
    } catch (error) {
      setLoadError(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [populateForm, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadShop();
  }, [loadShop]);

  const onRefresh = () => {
    setRefreshing(true);
    setFormError('');
    setFormSuccess('');
    loadShop();
  };

  const handleSubmit = async () => {
    setFormError('');
    setFormSuccess('');

    if (!name.trim() || !city.trim()) {
      setFormError(t.common.required);
      return;
    }

    setSaving(true);
    try {
      if (shop) {
        const updated = await updateShop(shop.id, {
          name: name.trim(),
          city: city.trim(),
          phone: phone.trim(),
          address: address.trim(),
          description: description.trim(),
          is_active: isActive,
        });
        populateForm(updated);
        setFormSuccess(t.seller.shopUpdatedSuccess);
      } else {
        const created = await createShop({
          name: name.trim(),
          city: city.trim(),
          phone: phone.trim(),
          address: address.trim(),
          description: description.trim(),
          is_active: true,
        });
        populateForm(created);
        setFormSuccess(t.seller.shopCreatedSuccess);
      }
    } catch (error) {
      setFormError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setSaving(false);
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
          onRetry={loadShop}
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
        {/* Verification Status Banner when shop exists */}
        {shop ? (
          <Card
            variant="outlined"
            padding="md"
            style={[
              styles.statusBannerCard,
              shop.is_verified ? styles.verifiedCard : styles.pendingCard,
            ]}
          >
            <View style={styles.statusRow}>
              <AppIcon
                name={shop.is_verified ? 'verified' : 'clock'}
                size={ICON_SIZES.md}
                color={shop.is_verified ? colors.success : colors.warning}
              />
              <View style={styles.statusTextWrap}>
                <Text
                  style={[
                    styles.statusTitle,
                    { color: shop.is_verified ? colors.success : colors.warning },
                  ]}
                >
                  {shop.is_verified
                    ? t.seller.statusVerifiedTitle
                    : t.seller.statusPendingTitle}
                </Text>
                <Text style={styles.statusDesc}>
                  {shop.is_verified
                    ? t.seller.statusVerifiedDesc
                    : t.seller.statusPendingDesc}
                </Text>
              </View>
            </View>
          </Card>
        ) : null}

        {shop && !shop.is_active ? (
          <Card variant="outlined" padding="md" style={styles.inactiveBannerCard}>
            <View style={styles.statusRow}>
              <AppIcon name="alert" size={ICON_SIZES.md} color={colors.errorDark} />
              <View style={styles.statusTextWrap}>
                <Text style={styles.inactiveTitle}>{t.seller.statusInactiveTitle}</Text>
                <Text style={styles.statusDesc}>{t.seller.statusInactiveDesc}</Text>
              </View>
            </View>
          </Card>
        ) : null}

        <Card variant="default" padding="lg" style={styles.formCard}>
          <SectionHeader
            title={shop ? t.seller.editShopTitle : t.seller.createShopTitle}
            icon={<AppIcon name="storefront" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <FeedbackBanner message={formError} variant="error" />
          <FeedbackBanner message={formSuccess} variant="success" />

          <TextInput
            label={t.seller.shopName}
            placeholder={t.seller.shopNamePlaceholder}
            value={name}
            onChangeText={setName}
            required
            editable={!saving}
          />

          <Text style={styles.fieldLabel}>{t.seller.shopCity} *</Text>
          <View style={styles.cityChipsRow}>
            {APP_CONFIG.SUPPORTED_CITIES.map((option) => {
              const selected = city === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setCity(option)}
                  disabled={saving}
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
                    {localizeCity(option, language)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            label={t.seller.shopPhone}
            placeholder={t.auth.phonePlaceholder}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            editable={!saving}
          />

          <TextInput
            label={t.seller.shopAddress}
            placeholder={t.seller.shopAddressPlaceholder}
            value={address}
            onChangeText={setAddress}
            editable={!saving}
          />

          <TextInput
            label={t.seller.shopDescription}
            placeholder={t.seller.shopDescriptionPlaceholder}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
            editable={!saving}
          />

          {shop ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t.seller.shopActiveLabel}</Text>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
                disabled={saving}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={isActive ? colors.primary : colors.surface}
              />
            </View>
          ) : null}

          <View style={styles.submitWrap}>
            <Button
              title={shop ? t.seller.updateShopSubmit : t.seller.createShopSubmit}
              onPress={handleSubmit}
              variant="primary"
              fullWidth
              loading={saving}
              disabled={saving}
            />
          </View>
        </Card>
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
    statusBannerCard: {
      marginBottom: SPACING.md,
    },
    verifiedCard: {
      backgroundColor: colors.successLight,
      borderColor: colors.success,
    },
    pendingCard: {
      backgroundColor: colors.warningLight,
      borderColor: colors.warning,
    },
    inactiveBannerCard: {
      marginBottom: SPACING.md,
      backgroundColor: colors.errorLight,
      borderColor: isDark ? colors.errorDark : colors.error,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    statusTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    statusTitle: {
      ...TYPOGRAPHY.subtitle,
    },
    inactiveTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.errorDark,
    },
    statusDesc: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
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
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    cityChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.focus,
    },
    cityChipText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    cityChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
    switchRow: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.md,
      marginTop: SPACING.xs,
      marginBottom: SPACING.md,
    },
    switchLabel: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    submitWrap: {
      marginTop: SPACING.sm,
    },
  });
}
