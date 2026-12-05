import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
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
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getFestivals } from '../services/festivalService';
import { getProducts, getShops } from '../services/marketplaceService';
import { fetchPandits } from '../services/panditService';
import { getLifeRituals } from '../services/ritualService';
import {
  FestivalSummary,
  LifeRitualSummary,
  PanditSummary,
  Product,
  ShopSummary,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import {
  formatCurrencyNPR,
  getLocalizedProductName,
  getLocalizedProductShortDescription,
  localizeCity,
} from '../utils/marketplaceUtils';
import { getLocalizedPanditName, getPanditTraditionLabel } from '../utils/panditUtils';

type SearchCategoryFilter = 'all' | 'festivals' | 'rituals' | 'shop' | 'pandits';

function matchesTokens(tokens: string[], fields: Array<string | null | undefined>): boolean {
  if (tokens.length === 0) {
    return false;
  }
  const combined = fields
    .filter((f): f is string => Boolean(f && f.trim()))
    .join(' ')
    .toLowerCase();
  if (!combined) {
    return false;
  }
  const words = combined.split(/\s+/);
  return tokens.every(
    (tok) => combined.includes(tok) || words.some((word) => word.startsWith(tok)),
  );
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
  const [loading, setLoading] = useState(true);

  const [festivals, setFestivals] = useState<FestivalSummary[]>([]);
  const [rituals, setRituals] = useState<LifeRitualSummary[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<ShopSummary[]>([]);
  const [pandits, setPandits] = useState<PanditSummary[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      getFestivals(),
      getLifeRituals(),
      getProducts(),
      getShops(),
      fetchPandits(),
    ]);

    if (results[0].status === 'fulfilled') {
      setFestivals(results[0].value);
    }
    if (results[1].status === 'fulfilled') {
      setRituals(results[1].value);
    }
    if (results[2].status === 'fulfilled') {
      setProducts(results[2].value);
    }
    if (results[3].status === 'fulfilled') {
      setShops(results[3].value);
    }
    if (results[4].status === 'fulfilled') {
      setPandits(results[4].value);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const trimmedQuery = query.trim();
  const tokens = useMemo(
    () =>
      trimmedQuery
        ? trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean)
        : [],
    [trimmedQuery],
  );

  const matchedFestivals = useMemo(
    () =>
      tokens.length === 0
        ? []
        : festivals.filter((f) =>
            matchesTokens(tokens, [
              f.name_en,
              f.name_ne,
              f.tradition,
              f.tradition_label_en,
              f.tradition_label_ne,
              f.date_bs?.en,
              f.date_bs?.ne,
              f.date_ad,
            ]),
          ),
    [festivals, tokens],
  );

  const matchedRituals = useMemo(
    () =>
      tokens.length === 0
        ? []
        : rituals.filter((r) =>
            matchesTokens(tokens, [
              r.name_en,
              r.name_ne,
              r.category,
              r.tradition,
              r.timing_note_en,
              r.timing_note_ne,
            ]),
          ),
    [rituals, tokens],
  );

  const matchedProducts = useMemo(
    () =>
      tokens.length === 0
        ? []
        : products.filter((p) =>
            matchesTokens(tokens, [
              p.name_en,
              p.name_ne,
              p.short_description,
              p.short_description_ne,
              p.description_en,
              p.description_ne,
              p.category_name,
              p.shop_name,
              p.shop_city,
            ]),
          ),
    [products, tokens],
  );

  const matchedShops = useMemo(
    () =>
      tokens.length === 0
        ? []
        : shops.filter((s) =>
            matchesTokens(tokens, [s.name, s.description, s.city]),
          ),
    [shops, tokens],
  );

  const matchedPandits = useMemo(
    () =>
      tokens.length === 0
        ? []
        : pandits.filter((p) =>
            matchesTokens(tokens, [
              p.display_name,
              p.display_name_ne,
              p.tradition,
              p.city,
              p.qualification,
              ...(p.service_areas || []),
              ...p.specialties.flatMap((sp) => [sp.name_en, sp.name_ne]),
              'pandit priest पण्डित पुरोहित',
            ]),
          ),
    [pandits, tokens],
  );

  const shopTotalCount = matchedProducts.length + matchedShops.length;
  const totalMatches =
    matchedFestivals.length +
    matchedRituals.length +
    shopTotalCount +
    matchedPandits.length;

  const formatNum = (n: number) =>
    language === 'ne' ? toNepaliDigits(n) : String(n);

  const filterPills: Array<{
    key: SearchCategoryFilter;
    label: string;
    count: number;
  }> = [
    { key: 'all', label: t.search.filterAll, count: totalMatches },
    {
      key: 'festivals',
      label: t.search.filterFestivals,
      count: matchedFestivals.length,
    },
    {
      key: 'rituals',
      label: t.search.filterRituals,
      count: matchedRituals.length,
    },
    { key: 'shop', label: t.search.filterShop, count: shopTotalCount },
    {
      key: 'pandits',
      label: t.search.filterPandits,
      count: matchedPandits.length,
    },
  ];

  const showFestivals =
    (filter === 'all' || filter === 'festivals') && matchedFestivals.length > 0;
  const showRituals =
    (filter === 'all' || filter === 'rituals') && matchedRituals.length > 0;
  const showProducts =
    (filter === 'all' || filter === 'shop') && matchedProducts.length > 0;
  const showShops =
    (filter === 'all' || filter === 'shop') && matchedShops.length > 0;
  const showPandits =
    (filter === 'all' || filter === 'pandits') && matchedPandits.length > 0;

  const visibleCount =
    (showFestivals ? matchedFestivals.length : 0) +
    (showRituals ? matchedRituals.length : 0) +
    (showProducts ? matchedProducts.length : 0) +
    (showShops ? matchedShops.length : 0) +
    (showPandits ? matchedPandits.length : 0);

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
                    {pill.label} ({formatNum(pill.count)})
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
      >
        {loading && !trimmedQuery ? (
          <View style={styles.skeletonWrap}>
            <SkeletonCard />
            <SkeletonCard />
          </View>
        ) : !trimmedQuery ? (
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
        ) : visibleCount === 0 ? (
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
                {matchedFestivals.map((fest) => {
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
                {matchedRituals.map((rit) => {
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
                {matchedProducts.map((prod) => {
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
                {matchedShops.map((shop) => {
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
                {matchedPandits.map((pandit) => {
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
