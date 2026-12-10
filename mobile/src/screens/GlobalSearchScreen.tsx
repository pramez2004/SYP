import React, { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MarketplaceImage } from '../components/marketplace/MarketplaceImage';
import {
  AppIcon,
  Button,
  Card,
  EmptyState,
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
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import PaginationFooter from '../components/ui/PaginationFooter';
import { API_ENDPOINTS } from '../constants/config';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { usePagedCollection } from '../hooks/usePagedCollection';
import {
  FestivalSummary,
  LifeRitualSummary,
  PanditSummary,
  Product,
  ShopSummary,
} from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import { toNepaliDigits } from '../utils/bsCalendar';
import {
  formatCurrencyNPR,
  getLocalizedProductName,
  getLocalizedProductShortDescription,
  localizeCity,
} from '../utils/marketplaceUtils';
import { getLocalizedPanditName, getPanditTraditionLabel } from '../utils/panditUtils';

type SearchCategoryFilter = 'all' | 'festivals' | 'rituals' | 'shop' | 'pandits';

function sumCounts(...counts: (number | undefined)[]) {
  return counts.some((count) => count === undefined)
    ? undefined : counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

export default function GlobalSearchScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const inputRef = useRef<ComponentRef<typeof RNTextInput>>(null);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchCategoryFilter>('all');
  const trimmedQuery = query.trim();
  const params = { global_search: trimmedQuery };
  const options = { enabled: !!trimmedQuery, delay: 250 };
  const festivals = usePagedCollection<FestivalSummary>(API_ENDPOINTS.FESTIVALS, params, options);
  const rituals = usePagedCollection<LifeRitualSummary>(API_ENDPOINTS.RITUALS, params, options);
  const products = usePagedCollection<Product>(API_ENDPOINTS.MARKETPLACE_PRODUCTS, params, options);
  const shops = usePagedCollection<ShopSummary>(API_ENDPOINTS.MARKETPLACE_SHOPS, params, options);
  const pandits = usePagedCollection<PanditSummary>(API_ENDPOINTS.PANDITS, params, options);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, []);

  const shopCount = sumCounts(products.count, shops.count);
  const totalCount = sumCounts(festivals.count, rituals.count, shopCount, pandits.count);
  const formatNum = (n: number) => language === 'ne' ? toNepaliDigits(n) : String(n);
  const filterPills: Array<{ key: SearchCategoryFilter; label: string; count?: number }> = [
    { key: 'all', label: t.search.filterAll, count: totalCount },
    { key: 'festivals', label: t.search.filterFestivals, count: festivals.count },
    { key: 'rituals', label: t.search.filterRituals, count: rituals.count },
    { key: 'shop', label: t.search.filterShop, count: shopCount },
    { key: 'pandits', label: t.search.filterPandits, count: pandits.count },
  ];

  const groups = [
    { filter: 'festivals', list: festivals },
    { filter: 'rituals', list: rituals },
    { filter: 'shop', list: products },
    { filter: 'shop', list: shops },
    { filter: 'pandits', list: pandits },
  ];
  const visibleLists = groups.filter((group) => filter === 'all' || group.filter === filter);
  const shown = groups.map((group) => (filter === 'all' || filter === group.filter)
    && (group.list.loading || group.list.refreshing
      || !!group.list.initialError || !!group.list.refreshError || group.list.items.length > 0));
  const [showFestivals, showRituals, showProducts, showShops, showPandits] = shown;

  const renderStatus = (list: (typeof groups)[number]['list']) => {
    if (list.loading || (list.refreshing && list.items.length === 0)) {
      return (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t.common.loading}
          accessibilityState={{ busy: true }}
        >
          <SkeletonCard />
        </View>
      );
    }
    return list.initialError ? (
      <ErrorState
        message={extractReadableError(list.initialError.cause, t.common.loadFailed, t.common.networkError)}
        retryLabel={t.common.retry}
        onRetry={list.refresh}
      />
    ) : null;
  };

  return (
    <View style={styles.container}>
      {/* Top Search Header */}
      <View
        style={[
          styles.searchHeaderWrap,
          { paddingTop: Math.max(insets.top, SPACING.sm) + SPACING.xs },
        ]}
      >
        <View style={styles.searchBarRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t.common.back}
            style={({ pressed }) => [
              styles.backBtn,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon
              name="arrow-left"
              size={ICON_SIZES.md}
              color={colors.textPrimary}
            />
          </Pressable>

          <View style={styles.inputBox}>
            <AppIcon
              name="search"
              size={ICON_SIZES.sm}
              color={colors.textSecondary}
            />
            <RNTextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              placeholder={t.search.placeholder}
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              maxLength={256}
              autoFocus
              accessibilityLabel={t.search.placeholder}
              style={styles.searchInput}
            />
            {query ? (
              <Pressable
                onPress={() => {
                  setQuery('');
                  setFilter('all');
                }}
                accessibilityRole="button"
                accessibilityLabel={t.marketplace.clearSearch}
                style={({ pressed }) => [
                  styles.clearBtn,
                  pressed && styles.pressedFade,
                ]}
              >
                <AppIcon
                  name="close"
                  size={ICON_SIZES.sm}
                  color={colors.textSecondary}
                />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Category Filter Pills when query is entered */}
        {trimmedQuery ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterPillsRow}
          >
            {filterPills.map((pill) => {
              const active = filter === pill.key;
              return (
                <Pressable
                  key={pill.key}
                  onPress={() => setFilter(pill.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    styles.filterPill,
                    active && styles.filterPillActive,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.filterPillText,
                      active && styles.filterPillTextActive,
                    ]}
                  >
                    {pill.label}{pill.count === undefined ? '' : ` (${formatNum(pill.count)})`}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={trimmedQuery ? (
          <RefreshControl
            refreshing={visibleLists.some(({ list }) => list.refreshing)}
            onRefresh={() => visibleLists.forEach(({ list }) => { void list.refresh(); })}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        ) : undefined}
      >
        {!trimmedQuery ? (
          /* Quick-Tap Popular Keywords */
          <Card variant="default" padding="lg" style={styles.popularCard}>
            <SectionHeader
              title={t.search.popularTitle}
              subtitle={t.search.popularSubtitle}
              icon={
                <AppIcon
                  name="sparkle"
                  size={ICON_SIZES.md}
                  color={colors.secondary}
                />
              }
            />
            <View style={styles.keywordsWrap}>
              {t.search.popularKeywords.map((keyword) => (
                <Pressable
                  key={keyword}
                  onPress={() => {
                    setFilter('all');
                    setQuery(keyword);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.keywordChip,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <AppIcon
                    name="search"
                    size={ICON_SIZES.xs}
                    color={activeOnLightTint}
                  />
                  <Text style={styles.keywordChipText}>{keyword}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : !shown.some(Boolean) ? (
          /* Empty State + One-Tap Saathi AI Shortcut */
          <View style={styles.emptyWrap}>
            <EmptyState
              iconName="search"
              message={t.search.noResults.replace('{query}', trimmedQuery)}
            />
            <Button
              title={t.search.askSaathiCta.replace('{query}', trimmedQuery)}
              onPress={() =>
                navigation.navigate('AiAssistant', {
                  initialPrompt: trimmedQuery,
                })
              }
              variant="primary"
              fullWidth
              icon={
                <AppIcon
                  name="sparkle"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              }
            />
          </View>
        ) : (
          <View style={styles.resultsWrap}>
            {/* Festivals Section */}
            {showFestivals ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  title={t.search.sectionFestivals}
                  icon={
                    <AppIcon
                      name="calendar"
                      size={ICON_SIZES.md}
                      color={colors.primary}
                    />
                  }
                />
                {renderStatus(festivals)}
                {festivals.items.map((fest) => {
                  const title =
                    language === 'ne' ? fest.name_ne : fest.name_en;
                  const bsDate =
                    language === 'ne' ? fest.date_bs?.ne : fest.date_bs?.en;
                  const tradition =
                    language === 'ne'
                      ? fest.tradition_label_ne
                      : fest.tradition_label_en;
                  return (
                    <Card
                      key={`fest-${fest.id}`}
                      variant="default"
                      padding="md"
                      onPress={() =>
                        navigation.navigate('FestivalDetail', {
                          slug: fest.slug,
                        })
                      }
                      style={styles.resultCard}
                    >
                      <View style={styles.resultRow}>
                        <View style={styles.iconMedallion}>
                          <AppIcon
                            name="calendar"
                            size={ICON_SIZES.md}
                            color={colors.primary}
                          />
                        </View>
                        <View style={styles.resultTextCol}>
                          <Text numberOfLines={1} style={styles.resultTitle}>
                            {title}
                          </Text>
                          <Text numberOfLines={1} style={styles.resultSub}>
                            {bsDate || fest.date_ad} · {fest.date_ad}
                          </Text>
                        </View>
                        <View style={styles.pillBadge}>
                          <Text numberOfLines={1} style={styles.pillBadgeText}>
                            {tradition}
                          </Text>
                        </View>
                        <AppIcon
                          name="chevron-right"
                          size={ICON_SIZES.sm}
                          color={colors.textSecondary}
                        />
                      </View>
                    </Card>
                  );
                })}
                <PaginationFooter list={festivals} section={t.search.sectionFestivals} />
              </View>
            ) : null}

            {/* Life Rituals Section */}
            {showRituals ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  title={t.search.sectionRituals}
                  icon={
                    <AppIcon
                      name="flame"
                      size={ICON_SIZES.md}
                      color={colors.secondary}
                    />
                  }
                />
                {renderStatus(rituals)}
                {rituals.items.map((rit) => {
                  const title = language === 'ne' ? rit.name_ne : rit.name_en;
                  const timing =
                    language === 'ne'
                      ? rit.timing_note_ne || rit.timing_note_en
                      : rit.timing_note_en || rit.timing_note_ne;
                  return (
                    <Card
                      key={`rit-${rit.id}`}
                      variant="default"
                      padding="md"
                      onPress={() =>
                        navigation.navigate('RitualDetail', { slug: rit.slug })
                      }
                      style={styles.resultCard}
                    >
                      <View style={styles.resultRow}>
                        <View style={styles.iconMedallion}>
                          <AppIcon
                            name="flame"
                            size={ICON_SIZES.md}
                            color={colors.secondary}
                          />
                        </View>
                        <View style={styles.resultTextCol}>
                          <Text numberOfLines={1} style={styles.resultTitle}>
                            {title}
                          </Text>
                          {timing ? (
                            <Text numberOfLines={1} style={styles.resultSub}>
                              {timing}
                            </Text>
                          ) : null}
                        </View>
                        <AppIcon
                          name="chevron-right"
                          size={ICON_SIZES.sm}
                          color={colors.textSecondary}
                        />
                      </View>
                    </Card>
                  );
                })}
                <PaginationFooter list={rituals} section={t.search.sectionRituals} />
              </View>
            ) : null}

            {/* Products Section */}
            {showProducts ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  title={t.search.sectionProducts}
                  icon={
                    <AppIcon
                      name="package"
                      size={ICON_SIZES.md}
                      color={colors.primary}
                    />
                  }
                />
                {renderStatus(products)}
                {products.items.map((prod) => {
                  const title = getLocalizedProductName(prod, language);
                  const shortDesc = getLocalizedProductShortDescription(
                    prod,
                    language,
                  );
                  const priceLabel = formatCurrencyNPR(
                    prod.effective_price,
                    t.marketplace.currencyPrefix,
                    language,
                  );
                  const cityLabel = localizeCity(prod.shop_city, language);
                  return (
                    <Card
                      key={`prod-${prod.id}`}
                      variant="default"
                      padding="md"
                      onPress={() =>
                        navigation.navigate('ProductDetail', {
                          productId: prod.id,
                        })
                      }
                      style={styles.resultCard}
                    >
                      <View style={styles.resultRow}>
                        <MarketplaceImage
                          uri={prod.resolved_image_url || prod.image_url}
                          fallbackUri={prod.image}
                          categoryName={prod.category_name}
                          iconSize={ICON_SIZES.md}
                          style={styles.productThumb}
                        />
                        <View style={styles.resultTextCol}>
                          <Text numberOfLines={1} style={styles.resultTitle}>
                            {title}
                          </Text>
                          {shortDesc ? (
                            <Text numberOfLines={1} style={styles.resultSub}>
                              {shortDesc}
                            </Text>
                          ) : null}
                          <Text numberOfLines={1} style={styles.productMetaLine}>
                            {priceLabel} · {prod.shop_name}
                            {cityLabel ? ` (${cityLabel})` : ''}
                          </Text>
                        </View>
                        <AppIcon
                          name="chevron-right"
                          size={ICON_SIZES.sm}
                          color={colors.textSecondary}
                        />
                      </View>
                    </Card>
                  );
                })}
                <PaginationFooter list={products} section={t.search.sectionProducts} />
              </View>
            ) : null}

            {/* Shops Section */}
            {showShops ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  title={t.search.sectionShops}
                  icon={
                    <AppIcon
                      name="storefront"
                      size={ICON_SIZES.md}
                      color={colors.secondary}
                    />
                  }
                />
                {renderStatus(shops)}
                {shops.items.map((shop) => {
                  const cityLabel = localizeCity(shop.city, language);
                  return (
                    <Card
                      key={`shop-${shop.id}`}
                      variant="default"
                      padding="md"
                      onPress={() =>
                        navigation.navigate('ShopDetail', { shopId: shop.id })
                      }
                      style={styles.resultCard}
                    >
                      <View style={styles.resultRow}>
                        <View style={styles.iconMedallion}>
                          <AppIcon
                            name="storefront"
                            size={ICON_SIZES.md}
                            color={colors.secondary}
                          />
                        </View>
                        <View style={styles.resultTextCol}>
                          <Text numberOfLines={1} style={styles.resultTitle}>
                            {shop.name}
                          </Text>
                          <Text numberOfLines={1} style={styles.resultSub}>
                            {cityLabel}
                            {shop.description ? ` · ${shop.description}` : ''}
                          </Text>
                        </View>
                        {shop.is_verified ? (
                          <View style={styles.verifiedChip}>
                            <AppIcon
                              name="verified"
                              size={ICON_SIZES.xs}
                              color={colors.success}
                            />
                            <Text style={styles.verifiedChipText}>
                              {t.marketplace.verifiedShop}
                            </Text>
                          </View>
                        ) : null}
                        <AppIcon
                          name="chevron-right"
                          size={ICON_SIZES.sm}
                          color={colors.textSecondary}
                        />
                      </View>
                    </Card>
                  );
                })}
                <PaginationFooter list={shops} section={t.search.sectionShops} />
              </View>
            ) : null}

            {/* Verified Pandits Section */}
            {showPandits ? (
              <View style={styles.sectionBlock}>
                <SectionHeader
                  title={t.search.sectionPandits}
                  icon={
                    <AppIcon
                      name="hands-pray"
                      size={ICON_SIZES.md}
                      color={colors.primary}
                    />
                  }
                />
                {renderStatus(pandits)}
                {pandits.items.map((pandit) => {
                  const pName = getLocalizedPanditName(pandit, language);
                  const cityLabel = localizeCity(pandit.city, language);
                  const traditionLabel = getPanditTraditionLabel(
                    pandit.tradition,
                    t.pandits.traditions,
                  );
                  const ratingVal =
                    language === 'ne'
                      ? toNepaliDigits(pandit.average_rating)
                      : pandit.average_rating;
                  return (
                    <Card
                      key={`pandit-${pandit.id}`}
                      variant="default"
                      padding="md"
                      onPress={() =>
                        navigation.navigate('PanditDetail', {
                          panditId: pandit.id,
                        })
                      }
                      style={styles.resultCard}
                    >
                      <View style={styles.resultRow}>
                        <View style={styles.iconMedallion}>
                          <AppIcon
                            name="hands-pray"
                            size={ICON_SIZES.md}
                            color={colors.secondary}
                          />
                        </View>
                        <View style={styles.resultTextCol}>
                          <Text numberOfLines={1} style={styles.resultTitle}>
                            {pName}
                          </Text>
                          <Text numberOfLines={1} style={styles.resultSub}>
                            {pandit.qualification || traditionLabel} · {cityLabel}
                          </Text>
                        </View>
                        <View style={styles.ratingBadge}>
                          <AppIcon
                            name="star-filled"
                            size={ICON_SIZES.xs}
                            color={colors.accent}
                          />
                          <Text style={styles.ratingBadgeText}>{ratingVal}</Text>
                        </View>
                        <AppIcon
                          name="chevron-right"
                          size={ICON_SIZES.sm}
                          color={colors.textSecondary}
                        />
                      </View>
                    </Card>
                  );
                })}
                <PaginationFooter list={pandits} section={t.search.sectionPandits} />
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    searchHeaderWrap: {
      backgroundColor: colors.surface,
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
      paddingHorizontal: SPACING.md,
      paddingBottom: SPACING.sm,
      gap: SPACING.sm,
    },
    searchBarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    backBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputBox: {
      flex: 1,
      minHeight: COMPONENT_SIZES.inputMinHeight,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingLeft: SPACING.md,
      paddingRight: SPACING.xs,
      gap: SPACING.xs,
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
    filterPillsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    filterPill: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
    },
    filterPillActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    filterPillText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    filterPillTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    scrollContent: {
      padding: SPACING.md,
      flexGrow: 1,
    },
    skeletonWrap: {
      gap: SPACING.sm,
    },
    popularCard: {
      marginTop: SPACING.xs,
    },
    keywordsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    keywordChip: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
    },
    keywordChipText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    emptyWrap: {
      gap: SPACING.md,
      paddingTop: SPACING.lg,
    },
    resultsWrap: {
      gap: SPACING.md,
    },
    sectionBlock: {
      gap: SPACING.xs,
    },
    resultCard: {
      marginBottom: SPACING.xs,
    },
    resultRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    iconMedallion: {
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
    productThumb: {
      width: 56,
      height: 56,
      borderRadius: BORDER_RADIUS.md,
      flexShrink: 0,
    },
    resultTextCol: {
      flex: 1,
      minWidth: 0,
    },
    resultTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    resultSub: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    productMetaLine: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
      marginTop: 2,
    },
    pillBadge: {
      backgroundColor: colors.medallionBg,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      maxWidth: 110,
      flexShrink: 0,
    },
    pillBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: isDark ? colors.accent : colors.secondary,
    },
    verifiedChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.successLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.xs + 2,
      paddingVertical: 3,
      flexShrink: 0,
    },
    verifiedChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.success,
    },
    ratingBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.xs + 2,
      paddingVertical: 3,
      flexShrink: 0,
    },
    ratingBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
