import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
  AppIcon,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
} from '../components/ui';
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
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  getAdminShops,
  verifyOrToggleShop,
} from '../services/adminService';
import { AdminShop, AdminShopListParams } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';

type ShopFilterKey = 'all' | 'pending' | 'verified' | 'inactive';

export default function AdminShopsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [filter, setFilter] = useState<ShopFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [shops, setShops] = useState<AdminShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const loadShops = useCallback(async () => {
    setErrorMessage('');
    const params: AdminShopListParams = {};
    if (filter === 'pending') {
      params.is_verified = false;
    } else if (filter === 'verified') {
      params.is_verified = true;
    } else if (filter === 'inactive') {
      params.is_active = false;
    }
    if (searchQuery.trim()) {
      params.search = searchQuery.trim();
    }

    try {
      const list = await getAdminShops(params);
      setShops(list);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter, searchQuery, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      loadShops();
    });
    return unsubscribe;
  }, [loadShops, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionError('');
    setActionSuccess('');
    loadShops();
  };

  const handleUpdateShop = async (
    shop: AdminShop,
    payload: { is_verified?: boolean; is_active?: boolean },
  ) => {
    setMutatingId(shop.id);
    setActionError('');
    setActionSuccess('');
    try {
      await verifyOrToggleShop(shop.id, payload);
      setActionSuccess(t.admin.shopStatusUpdated.replace('{name}', shop.name));
      await loadShops();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutatingId(null);
    }
  };

  const confirmRevoke = (shop: AdminShop) => {
    Alert.alert(
      t.admin.revokeConfirmTitle,
      t.admin.revokeConfirmMessage.replace('{name}', shop.name),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.admin.revokeShop,
          style: 'destructive',
          onPress: () => handleUpdateShop(shop, { is_verified: false }),
        },
      ],
    );
  };

  const confirmToggleActive = (shop: AdminShop) => {
    const actionLabel = shop.is_active
      ? t.admin.deactivateShop
      : t.admin.activateShop;
    Alert.alert(
      t.admin.toggleShopActiveTitle,
      t.admin.toggleShopActiveMessage
        .replace('{action}', actionLabel)
        .replace('{name}', shop.name),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: actionLabel,
          style: shop.is_active ? 'destructive' : 'default',
          onPress: () => handleUpdateShop(shop, { is_active: !shop.is_active }),
        },
      ],
    );
  };

  const filterTabs: { key: ShopFilterKey; label: string }[] = [
    { key: 'all', label: t.admin.filterAll },
    { key: 'pending', label: t.admin.filterPending },
    { key: 'verified', label: t.admin.filterVerified },
    { key: 'inactive', label: t.admin.filterInactive },
  ];

  const listHeader = (
    <View style={styles.controlsBlock}>
      {/* Search Bar */}
      <View style={styles.searchBar}>
        <AppIcon name="search" size={ICON_SIZES.sm} color={colors.textSecondary} />
        <RNTextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.admin.searchShopsPlaceholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          accessibilityLabel={t.admin.searchShopsPlaceholder}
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

      {/* Instant Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {filterTabs.map((tab) => {
          const isSelected = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setFilter(tab.key)}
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
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <FeedbackBanner message={actionError} variant="error" />
      <FeedbackBanner message={actionSuccess} variant="success" />
    </View>
  );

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

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      data={errorMessage ? [] : shops}
      keyExtractor={(item) => `admin-shop-${item.id}`}
      ListHeaderComponent={listHeader}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      renderItem={({ item }) => {
        const isBusy = mutatingId === item.id;
        const productCountLabel =
          item.product_count === 1
            ? t.marketplace.productCountOne
            : t.marketplace.productCountMany.replace(
                '{count}',
                String(item.product_count),
              );

        return (
          <Card variant="default" padding="lg" style={styles.shopCard}>
            <View style={styles.topRow}>
              <Text style={styles.shopName}>{item.name}</Text>
              <View style={styles.badgesWrap}>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: item.is_verified
                        ? colors.successLight
                        : colors.warningLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      {
                        color: item.is_verified ? colors.success : colors.warning,
                      },
                    ]}
                  >
                    {item.is_verified
                      ? t.admin.statusVerified
                      : t.admin.statusPending}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: item.is_active
                        ? colors.surfaceElevated
                        : colors.errorLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      {
                        color: item.is_active
                          ? colors.textSecondary
                          : colors.errorDark,
                      },
                    ]}
                  >
                    {item.is_active
                      ? t.admin.statusActive
                      : t.admin.statusInactive}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.metaList}>
              <View style={styles.metaRow}>
                <AppIcon name="pin" size={ICON_SIZES.xs} color={colors.secondary} />
                <Text style={styles.metaText}>
                  {item.city} · {productCountLabel}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <AppIcon name="user" size={ICON_SIZES.xs} color={colors.textSecondary} />
                <Text numberOfLines={2} style={styles.metaText}>
                  {t.admin.ownerLabel}: {item.owner_username} ({item.owner_email})
                </Text>
              </View>
            </View>

            <View style={styles.actionsRow}>
              <View style={styles.actionFlex}>
                {!item.is_verified ? (
                  <Button
                    title={t.admin.approveShop}
                    onPress={() => handleUpdateShop(item, { is_verified: true })}
                    variant="primary"
                    fullWidth
                    loading={isBusy}
                    disabled={mutatingId !== null}
                  />
                ) : (
                  <Button
                    title={t.admin.revokeShop}
                    onPress={() => confirmRevoke(item)}
                    variant="destructiveOutline"
                    fullWidth
                    disabled={mutatingId !== null}
                  />
                )}
              </View>

              <View style={styles.actionFlex}>
                <Button
                  title={
                    item.is_active ? t.admin.deactivateShop : t.admin.activateShop
                  }
                  onPress={() => confirmToggleActive(item)}
                  variant={item.is_active ? 'ghost' : 'secondary'}
                  fullWidth
                  disabled={mutatingId !== null}
                />
              </View>
            </View>
          </Card>
        );
      }}
      ListEmptyComponent={
        errorMessage ? (
          <ErrorState
            message={errorMessage}
            retryLabel={t.common.retry}
            onRetry={loadShops}
            retrying={refreshing}
          />
        ) : (
          <EmptyState
            iconName="storefront"
            message={t.admin.noMatchingShops}
          />
        )
      }
    />
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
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
    controlsBlock: {
      marginBottom: SPACING.sm,
      gap: SPACING.sm,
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
      justifyContent: 'center',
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
    shopCard: {
      marginBottom: SPACING.md,
    },
    topRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    shopName: {
      flex: 1,
      minWidth: COMPONENT_SIZES.dayBadgeSize * 3,
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    badgesWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    statusPill: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    statusPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    metaList: {
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.xs,
    },
    metaText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    actionFlex: {
      flex: 1,
      minWidth: COMPONENT_SIZES.halfInputMinWidth,
    },
  });
}
