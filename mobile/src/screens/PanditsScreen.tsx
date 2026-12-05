import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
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
import {
  AppIcon,
  Card,
  EmptyState,
  ErrorState,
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
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { fetchPandits } from '../services/panditService';
import { PanditSummary } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import { getLocalizedPanditName, getPanditTraditionLabel } from '../utils/panditUtils';

const TRADITION_FILTERS = ['hinduism', 'buddhism', 'kirat', 'newar'] as const;

export default function PanditsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [pandits, setPandits] = useState<PanditSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [selectedTradition, setSelectedTradition] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() => navigation.navigate('PanditBookings')}
          accessibilityRole="button"
          accessibilityLabel={t.pandits.myBookings}
          style={({ pressed }) => [
            styles.headerBookingsBtn,
            pressed && styles.pressedFade,
          ]}
        >
          <AppIcon name="orders" size={ICON_SIZES.xs} color={activeOnLightTint} />
          <Text numberOfLines={1} style={styles.headerBookingsText}>
            {t.pandits.myBookings}
          </Text>
        </Pressable>
      ),
    });
  }, [
    activeOnLightTint,
    navigation,
    styles.headerBookingsBtn,
    styles.headerBookingsText,
    styles.pressedFade,
    t.pandits.myBookings,
  ]);

  const loadPandits = useCallback(async () => {
    setErrorMessage('');
    try {
      const list = await fetchPandits({
        city: selectedCity || undefined,
        tradition: selectedTradition || undefined,
        search: searchQuery.trim() || undefined,
      });
      setPandits(list);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    searchQuery,
    selectedCity,
    selectedTradition,
    t.common.loadFailed,
    t.common.networkError,
  ]);

  useEffect(() => {
    loadPandits();
  }, [loadPandits]);

  const onRefresh = () => {
    setRefreshing(true);
    loadPandits();
  };

  const hasFilters = Boolean(searchQuery.trim() || selectedCity || selectedTradition);
  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCity(null);
    setSelectedTradition(null);
  };

  const listHeader = (
    <View style={styles.controlsWrap}>
      {/* Search Bar */}
      <View style={styles.searchBar}>
        <AppIcon name="search" size={ICON_SIZES.sm} color={colors.textSecondary} />
        <RNTextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.pandits.searchPlaceholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          accessibilityLabel={t.pandits.searchPlaceholder}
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

      {/* Tradition Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        <Pressable
          onPress={() => setSelectedTradition(null)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedTradition === null }}
          style={({ pressed }) => [
            styles.filterChip,
            selectedTradition === null && styles.filterChipActive,
            pressed && styles.pressedFade,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.filterChipText,
              selectedTradition === null && styles.filterChipTextActive,
            ]}
          >
            {t.pandits.allTraditions}
          </Text>
        </Pressable>

        {TRADITION_FILTERS.map((tradition) => {
          const isSelected = selectedTradition === tradition;
          const label = getPanditTraditionLabel(tradition, t.pandits.traditions);
          return (
            <Pressable
              key={tradition}
              onPress={() => setSelectedTradition(isSelected ? null : tradition)}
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
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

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

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      data={errorMessage ? [] : pandits}
      keyExtractor={(item) => `pandit-${item.id}`}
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
        const displayName = getLocalizedPanditName(item, language);
        const cityDisplay = localizeCity(item.city, language);
        const expText = t.pandits.yearsExp.replace(
          '{years}',
          language === 'ne'
            ? toNepaliDigits(item.years_experience)
            : String(item.years_experience),
        );
        const ratingValue =
          language === 'ne'
            ? toNepaliDigits(item.average_rating)
            : item.average_rating;
        const reviewCount =
          language === 'ne'
            ? toNepaliDigits(item.total_reviews)
            : String(item.total_reviews);

        return (
          <Card
            variant="default"
            padding="md"
            onPress={() => navigation.navigate('PanditDetail', { panditId: item.id })}
            accessibilityLabel={`${displayName}, ${cityDisplay}`}
            style={styles.panditCard}
          >
            <View style={styles.cardHeaderRow}>
              <View style={styles.medallionIcon}>
                <AppIcon
                  name="hands-pray"
                  size={ICON_SIZES.md}
                  color={colors.secondary}
                />
              </View>

              <View style={styles.headerInfoCol}>
                <Text numberOfLines={1} style={styles.panditName}>
                  {displayName}
                </Text>
                <Text numberOfLines={1} style={styles.qualificationText}>
                  {item.qualification ||
                    getPanditTraditionLabel(item.tradition, t.pandits.traditions)}
                </Text>
              </View>

              <View style={styles.ratingBadge}>
                <AppIcon name="star-filled" size={ICON_SIZES.xs} color={colors.accent} />
                <Text style={styles.ratingText}>
                  {ratingValue} ({reviewCount})
                </Text>
              </View>
            </View>

            <View style={styles.badgesRow}>
              {item.is_verified ? (
                <View style={styles.verifiedChip}>
                  <AppIcon name="verified" size={ICON_SIZES.xs} color={colors.success} />
                  <Text style={styles.verifiedChipText}>{t.pandits.verifiedPandit}</Text>
                </View>
              ) : null}

              <View style={styles.metaChip}>
                <AppIcon name="pin" size={ICON_SIZES.xs} color={colors.secondary} />
                <Text style={styles.metaChipText}>
                  {cityDisplay}
                  {item.distance_km !== null
                    ? ` · ${t.pandits.distanceAway.replace('{km}', String(item.distance_km))}`
                    : ''}
                </Text>
              </View>

              <View style={styles.metaChip}>
                <AppIcon name="clock" size={ICON_SIZES.xs} color={colors.textSecondary} />
                <Text style={styles.metaChipText}>{expText}</Text>
              </View>

              <View
                style={[
                  styles.availChip,
                  {
                    backgroundColor: item.is_available
                      ? colors.successLight
                      : colors.statusEndedBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.availChipText,
                    {
                      color: item.is_available
                        ? colors.success
                        : colors.statusEndedText,
                    },
                  ]}
                >
                  {item.is_available ? t.pandits.available : t.pandits.unavailable}
                </Text>
              </View>
            </View>

            {item.match_reason ? (
              <Text numberOfLines={1} style={styles.matchReasonText}>
                {item.match_reason}
              </Text>
            ) : null}

            {item.specialties.length > 0 ? (
              <View style={styles.specialtiesRow}>
                {item.specialties.slice(0, 3).map((sp) => (
                  <View key={sp.id} style={styles.specialtyChip}>
                    <Text numberOfLines={1} style={styles.specialtyChipText}>
                      {language === 'ne' ? sp.name_ne : sp.name_en}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.feeDivider} />

            <View style={styles.feesRow}>
              <View style={styles.feeBox}>
                <Text style={styles.feeLabel}>{t.pandits.consultationFee}</Text>
                <Text style={styles.feeValue}>
                  {formatCurrencyNPR(
                    item.consultation_fee,
                    t.marketplace.currencyPrefix,
                    language,
                  )}
                </Text>
              </View>

              <View style={styles.feeBox}>
                <Text style={styles.feeLabel}>{t.pandits.ceremonyFee}</Text>
                <Text style={styles.feeValue}>
                  {formatCurrencyNPR(
                    item.ceremony_base_fee,
                    t.marketplace.currencyPrefix,
                    language,
                  )}
                </Text>
              </View>

              <View style={styles.chevronBox}>
                <AppIcon
                  name="chevron-right"
                  size={ICON_SIZES.md}
                  color={colors.textSecondary}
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
            onRetry={loadPandits}
            retrying={refreshing}
          />
        ) : (
          <EmptyState
            iconName="hands-pray"
            message={t.pandits.noPanditsFound}
            actionLabel={hasFilters ? t.marketplace.clearFilters : undefined}
            onAction={hasFilters ? clearFilters : undefined}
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
    headerBookingsBtn: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
    },
    headerBookingsText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    controlsWrap: {
      gap: SPACING.sm,
      marginBottom: SPACING.md,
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
    panditCard: {
      marginBottom: SPACING.md,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    medallionIcon: {
      width: 44,
      height: 44,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    headerInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    panditName: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    qualificationText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    ratingBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs + 1,
      flexShrink: 0,
    },
    ratingText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginTop: SPACING.sm,
    },
    verifiedChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.successLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
    },
    verifiedChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.success,
    },
    metaChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
    },
    metaChipText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    availChip: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
    },
    availChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    matchReasonText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
      marginTop: SPACING.xs,
    },
    specialtiesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginTop: SPACING.xs,
    },
    specialtyChip: {
      backgroundColor: colors.medallionBg,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
    },
    specialtyChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: isDark ? colors.accent : colors.secondary,
    },
    feeDivider: {
      height: BORDER_WIDTH.hairline,
      backgroundColor: colors.divider,
      marginVertical: SPACING.sm,
    },
    feesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
    },
    feeBox: {
      flex: 1,
      minWidth: 0,
    },
    feeLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    feeValue: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    chevronBox: {
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
