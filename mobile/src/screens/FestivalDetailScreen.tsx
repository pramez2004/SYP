import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { FestivalMetaChips } from '../components/festivals/FestivalListCard';
import { FestivalDetailSkeleton } from '../components/festivals/FestivalSkeletons';
import { PlanTrackActionCard } from '../components/festivals/PlanTrackActionCard';
import {
  AppIcon,
  Button,
  Card,
  ChecklistRow,
  EmptyState,
  ErrorState,
  RitualStepCard,
  SectionHeader,
  StatusPill,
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
import { useKathmanduToday } from '../hooks/useKathmanduToday';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchTrackedCelebrations,
  getFestivalChecklist,
  getFestivalDetail,
  getFestivalRituals,
} from '../services/festivalService';
import { addToCart } from '../services/orderService';
import {
  FestivalChecklistResponse,
  FestivalDetail,
  PujaItem,
  RitualStep,
  TrackedCelebration,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { festivalDaysUntil, formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, formatQuantity } from '../utils/marketplaceUtils';

const CHECKLIST_STORAGE_PREFIX = 'festival_checklist_ticks_';
const FULL_PERCENT = 100;

type FestivalDetailStyles = ReturnType<typeof createStyles>;

interface MemoChecklistItemProps {
  item: PujaItem;
  language: string;
  currencyPrefix: string;
  quickAddLabel: string;
  checked: boolean;
  isEssential: boolean;
  badgeLabel: string;
  quantityLabel: string;
  isLast: boolean;
  colors: ThemeColors;
  isDark: boolean;
  styles: FestivalDetailStyles;
  onToggleId: (id: number) => void;
  onPressProduct: (productId: number) => void;
  onQuickAddProduct: (productId: number, productName: string) => void;
}

const FestivalChecklistItem = memo(function FestivalChecklistItem({
  item,
  language,
  currencyPrefix,
  quickAddLabel,
  checked,
  isEssential,
  badgeLabel,
  quantityLabel,
  isLast,
  colors,
  isDark,
  styles,
  onToggleId,
  onPressProduct,
  onQuickAddProduct,
}: MemoChecklistItemProps) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const handleToggle = useCallback(() => {
    onToggleId(item.id);
  }, [item.id, onToggleId]);

  const hasLinkedProduct =
    item.product !== null &&
    Boolean(item.product_name) &&
    Boolean(item.product_price);

  const itemName = language === 'ne' ? item.name_ne : item.name_en;
  const localizedProductName =
    language === 'ne'
      ? item.product_name_ne || item.product_name
      : item.product_name;
  const formattedQty = formatQuantity(item.quantity, language);
  const formattedPrice = formatCurrencyNPR(
    item.product_price,
    currencyPrefix,
    language,
  );

  return (
    <View style={!isLast && hasLinkedProduct ? styles.linkedGroupDivider : undefined}>
      <ChecklistRow
        label={itemName}
        checked={checked}
        onToggle={handleToggle}
        badgeLabel={badgeLabel}
        isEssential={isEssential}
        quantity={formattedQty}
        quantityLabel={quantityLabel}
        isLast={isLast || hasLinkedProduct}
      />
      {hasLinkedProduct ? (
        <View style={styles.linkedProductRow}>
          <Pressable
            onPress={() => onPressProduct(item.product!)}
            accessibilityRole="button"
            accessibilityLabel={`${localizedProductName}, ${formattedPrice}, ${item.shop_name || ''}`}
            style={({ pressed }) => [
              styles.linkedProductChip,
              pressed && styles.linkedProductChipPressed,
            ]}
          >
            <AppIcon name="storefront" size={ICON_SIZES.xs} color={activeOnLightTint} />
            <View style={styles.linkedProductTextWrap}>
              <Text numberOfLines={2} style={styles.linkedProductName}>
                {localizedProductName}
              </Text>
              <Text numberOfLines={1} style={styles.linkedProductMeta}>
                {formattedPrice}
                {item.shop_name ? ` · ${item.shop_name}` : ''}
              </Text>
            </View>
            <AppIcon name="chevron-right" size={ICON_SIZES.sm} color={activeOnLightTint} />
          </Pressable>

          <Pressable
            onPress={() =>
              onQuickAddProduct(item.product!, localizedProductName!)
            }
            accessibilityRole="button"
            accessibilityLabel={`${quickAddLabel}: ${localizedProductName}`}
            style={({ pressed }) => [
              styles.quickAddBtn,
              pressed && styles.linkedProductChipPressed,
            ]}
          >
            <AppIcon name="cart" size={ICON_SIZES.xs} color={colors.textOnPrimary} />
            <Text style={styles.quickAddText} maxFontSizeMultiplier={1.3}>
              {quickAddLabel}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

export default function FestivalDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { slug } = route.params;
  const { t, language } = useLanguage();
  const today = useKathmanduToday();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [festival, setFestival] = useState<FestivalDetail | null>(null);
  const [rituals, setRituals] = useState<RitualStep[]>([]);
  const [checklist, setChecklist] = useState<FestivalChecklistResponse>({
    essential: [],
    optional: [],
  });
  const [checkedIds, setCheckedIds] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [cartNotice, setCartNotice] = useState('');
  const [cartError, setCartError] = useState('');
  const [orderingChecklist, setOrderingChecklist] = useState(false);
  const [trackedMatch, setTrackedMatch] = useState<TrackedCelebration | null>(null);

  const storageKey = `${CHECKLIST_STORAGE_PREFIX}${slug}`;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() =>
            navigation.navigate('AiAssistant', {
              festivalSlug: slug,
              festivalName: festival
                ? language === 'ne'
                  ? festival.name_ne
                  : festival.name_en
                : undefined,
            })
          }
          accessibilityRole="button"
          accessibilityLabel={t.ai.headerButtonLabel}
          style={({ pressed }) => [
            styles.headerSparkleBtn,
            pressed && styles.linkedProductChipPressed,
          ]}
        >
          <AppIcon name="sparkle" size={ICON_SIZES.md} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [
    colors.primary,
    festival,
    language,
    navigation,
    slug,
    styles.headerSparkleBtn,
    styles.linkedProductChipPressed,
    t.ai.headerButtonLabel,
  ]);

  const loadStoredTicks = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setCheckedIds(parsed);
        }
      } else {
        setCheckedIds({});
      }
    } catch {
      setCheckedIds({});
    }
  }, [storageKey]);

  const loadDetail = useCallback(async () => {
    setErrorMessage('');
    try {
      const [detailData, ritualsData, checklistData] = await Promise.all([
        getFestivalDetail(slug),
        getFestivalRituals(slug),
        getFestivalChecklist(slug),
      ]);
      setFestival(detailData);
      setRituals(ritualsData);
      setChecklist(checklistData);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [slug, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadStoredTicks();
    loadDetail();
  }, [loadStoredTicks, loadDetail]);

  useFocusEffect(
    useCallback(() => {
      if (!festival?.id) return;
      fetchTrackedCelebrations()
        .then((list) => {
          setTrackedMatch(list.find((c) => c.festival === festival.id) || null);
        })
        .catch(() => {
          setTrackedMatch(null);
        });
    }, [festival?.id]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadDetail();
  };

  const toggleChecklistItem = useCallback(
    (itemId: number) => {
      setCheckedIds((prev) => {
        const next = { ...prev, [itemId]: !prev[itemId] };
        AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {
          // Ignore storage write error
        });
        return next;
      });
    },
    [storageKey],
  );

  const handleOpenLinkedProduct = useCallback(
    (productId: number) => {
      navigation.navigate('ProductDetail', { productId });
    },
    [navigation],
  );

  const handleQuickAddProduct = useCallback(
    async (productId: number, productName: string) => {
      setCartNotice('');
      setCartError('');
      try {
        await addToCart({ product: productId, quantity: 1 });
        setCartNotice(t.cart.addedToCart.replace('{name}', productName));
      } catch (error) {
        setCartError(
          extractReadableError(error, t.common.error, t.common.networkError),
        );
      }
    },
    [t.cart.addedToCart, t.common.error, t.common.networkError],
  );

  const handleBrowseMarketplace = useCallback(() => {
    navigation.navigate('MainTabs', { screen: 'MarketplaceTab' });
  }, [navigation]);

  const handleOrderChecklistItems = useCallback(
    async (productIds: number[]) => {
      if (productIds.length === 0) {
        handleBrowseMarketplace();
        return;
      }
      setOrderingChecklist(true);
      setCartNotice('');
      setCartError('');
      try {
        for (const productId of productIds) {
          await addToCart({ product: productId, quantity: 1 });
        }
        navigation.navigate('Cart');
      } catch (error) {
        setCartError(
          extractReadableError(error, t.common.error, t.common.networkError),
        );
      } finally {
        setOrderingChecklist(false);
      }
    },
    [
      handleBrowseMarketplace,
      navigation,
      t.common.error,
      t.common.networkError,
    ],
  );

  if (loading) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <FestivalDetailSkeleton />
      </ScrollView>
    );
  }

  if (errorMessage || !festival) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={loadDetail}
          retrying={refreshing}
        />
      </View>
    );
  }

  const name = language === 'ne' ? festival.name_ne : festival.name_en;
  const description = (
    language === 'ne' ? festival.description_ne : festival.description_en
  )?.trim();
  const significance = (
    language === 'ne' ? festival.significance_ne : festival.significance_en
  )?.trim();
  const bsDate = language === 'ne' ? festival.date_bs.ne : festival.date_bs.en;
  const traditionLabel =
    language === 'ne'
      ? festival.tradition_label_ne
      : festival.tradition_label_en;
  const countdown = festivalDaysUntil(festival, today);
  const statusLabel = formatDaysUntilLabel(countdown, t.festivals);

  const allItems = [...checklist.essential, ...checklist.optional];
  const completedCount = allItems.filter((item) => checkedIds[item.id]).length;
  const doneCountDisplay =
    language === 'ne' ? toNepaliDigits(completedCount) : String(completedCount);
  const totalCountDisplay =
    language === 'ne' ? toNepaliDigits(allItems.length) : String(allItems.length);
  const progressText = t.festivals.checklistProgress
    .replace('{done}', doneCountDisplay)
    .replace('{total}', totalCountDisplay);
  const progressPercent =
    allItems.length > 0
      ? Math.min(
          FULL_PERCENT,
          Math.max(0, Math.round((completedCount / allItems.length) * FULL_PERCENT)),
        )
      : 0;
  const progressPercentDisplay =
    language === 'ne' ? toNepaliDigits(progressPercent) : String(progressPercent);
  const allDone = allItems.length > 0 && completedCount === allItems.length;

  const uniqueLinkedProductIds: number[] = [];
  const seenProductIds = new Set<number>();
  for (const item of allItems) {
    if (
      item.product !== null &&
      Boolean(item.product_name) &&
      Boolean(item.product_price) &&
      !seenProductIds.has(item.product)
    ) {
      seenProductIds.add(item.product);
      uniqueLinkedProductIds.push(item.product);
    }
  }

  const renderChecklistItem = (
    item: PujaItem,
    isEssential: boolean,
    isLast: boolean,
  ) => (
    <FestivalChecklistItem
      key={item.id}
      item={item}
      language={language}
      currencyPrefix={t.marketplace.currencyPrefix}
      quickAddLabel={t.cart.quickAdd}
      checked={!!checkedIds[item.id]}
      isEssential={isEssential}
      badgeLabel={isEssential ? t.festivals.essential : t.festivals.optional}
      quantityLabel={t.festivals.quantity}
      isLast={isLast}
      colors={colors}
      isDark={isDark}
      styles={styles}
      onToggleId={toggleChecklistItem}
      onPressProduct={handleOpenLinkedProduct}
      onQuickAddProduct={handleQuickAddProduct}
    />
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
    >
      {/* Header Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <View style={styles.headerTopRow}>
          <Text accessibilityRole="header" style={styles.festivalName}>
            {name}
          </Text>
          <StatusPill label={statusLabel} daysUntil={countdown} />
        </View>

        <View style={styles.datesList}>
          <View style={styles.dateRow}>
            <AppIcon
              name="calendar"
              size={ICON_SIZES.sm}
              color={colors.secondary}
            />
            <Text style={styles.bsDateText}>
              {t.festivals.bsDateLabel}: {bsDate}
            </Text>
          </View>

          <View style={styles.dateRow}>
            <AppIcon
              name="calendar"
              size={ICON_SIZES.sm}
              color={colors.textSecondary}
            />
            <Text style={styles.adDateText}>
              {t.festivals.adDateLabel}: {festival.date_ad}
            </Text>
          </View>
        </View>

        <FestivalMetaChips
          traditionLabel={traditionLabel}
          isNationalHoliday={festival.is_national_holiday}
          isFeatured={festival.is_featured}
          holidayLabel={t.festivals.holiday}
          featuredLabel={t.festivals.featured}
          style={styles.badgesRow}
        />

        {description ? (
          <Text style={styles.description}>{description}</Text>
        ) : null}
      </Card>

      <PlanTrackActionCard
        trackedMatch={trackedMatch}
        onPress={() =>
          navigation.navigate('CelebrationPlanner', {
            festivalId: festival.id,
            trackedId: trackedMatch?.id,
          })
        }
      />

      {/* Significance Section */}
      {significance ? (
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.festivals.significance}
            icon={
              <AppIcon
                name="book"
                size={ICON_SIZES.md}
                color={colors.secondary}
              />
            }
          />
          <Text style={styles.sectionBody}>{significance}</Text>
        </Card>
      ) : null}

      {/* Ritual Steps Timeline */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.festivals.rituals}
          icon={
            <AppIcon
              name="flame"
              size={ICON_SIZES.md}
              color={colors.secondary}
            />
          }
        />

        {rituals.length === 0 ? (
          <EmptyState
            iconName="book"
            message={t.festivals.noRituals}
            style={styles.inlineEmptyState}
          />
        ) : (
          <View>
            {rituals.map((step, index) => {
              const stepTitle = language === 'ne' ? step.title_ne : step.title_en;
              const stepDesc =
                language === 'ne' ? step.description_ne : step.description_en;
              return (
                <RitualStepCard
                  key={step.id}
                  stepNumber={step.order}
                  title={stepTitle}
                  description={stepDesc}
                  isLast={index === rituals.length - 1}
                />
              );
            })}
          </View>
        )}
      </Card>

      {/* Puja Checklist (Essential & Optional with AsyncStorage ticks) */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.festivals.checklist}
          icon={
            <AppIcon
              name="check"
              size={ICON_SIZES.md}
              color={colors.secondary}
            />
          }
        />

        {allItems.length === 0 ? (
          <EmptyState
            iconName="calendar"
            message={t.festivals.noChecklist}
            style={styles.inlineEmptyState}
          />
        ) : (
          <>
            <FeedbackBanner message={cartError} variant="error" />
            <FeedbackBanner message={cartNotice} variant="success" />
            {cartNotice ? (
              <View style={styles.quickCartCtaWrap}>
                <Button
                  title={t.cart.viewCart}
                  onPress={() => navigation.navigate('Cart')}
                  variant="secondary"
                  fullWidth
                />
              </View>
            ) : null}

            <View style={styles.progressWrap}>
              <View style={styles.progressLabelRow}>
                <Text
                  style={[
                    styles.progressText,
                    allDone && styles.progressTextComplete,
                  ]}
                >
                  {progressText}
                </Text>
                <Text
                  style={[
                    styles.progressCount,
                    allDone && styles.progressTextComplete,
                  ]}
                >
                  {progressPercentDisplay}%
                </Text>
              </View>
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityValue={{
                  min: 0,
                  max: allItems.length,
                  now: completedCount,
                }}
              >
                <View
                  style={[
                    styles.progressFill,
                    { width: `${progressPercent}%` },
                    allDone && styles.progressFillComplete,
                  ]}
                />
              </View>
            </View>

            {checklist.essential.length > 0 ? (
              <View style={styles.subsectionBlock}>
                <Text style={styles.subsectionTitle}>
                  {t.festivals.essential}
                </Text>
                {checklist.essential.map((item, idx) =>
                  renderChecklistItem(
                    item,
                    true,
                    idx === checklist.essential.length - 1,
                  ),
                )}
              </View>
            ) : null}

            {checklist.optional.length > 0 ? (
              <View style={styles.subsectionBlockLast}>
                <Text style={styles.subsectionTitle}>
                  {t.festivals.optional}
                </Text>
                {checklist.optional.map((item, idx) =>
                  renderChecklistItem(
                    item,
                    false,
                    idx === checklist.optional.length - 1,
                  ),
                )}
              </View>
            ) : null}
          </>
        )}

        <View style={styles.checklistFooter}>
          {allItems.length === 0 ? (
            <FeedbackBanner message={cartError} variant="error" />
          ) : null}
          {uniqueLinkedProductIds.length > 0 ? (
            <View style={styles.checklistActionsCol}>
              <Button
                title={t.festivals.orderChecklistItems.replace(
                  '{count}',
                  language === 'ne'
                    ? toNepaliDigits(uniqueLinkedProductIds.length)
                    : String(uniqueLinkedProductIds.length),
                )}
                onPress={() => handleOrderChecklistItems(uniqueLinkedProductIds)}
                loading={orderingChecklist}
                icon={
                  <AppIcon
                    name="cart"
                    size={ICON_SIZES.sm}
                    color={colors.textOnPrimary}
                  />
                }
                fullWidth
              />
              <Button
                title={t.festivals.browseShop}
                variant="secondary"
                disabled={orderingChecklist}
                onPress={handleBrowseMarketplace}
                icon={
                  <AppIcon
                    name="storefront"
                    size={ICON_SIZES.sm}
                    color={colors.secondary}
                  />
                }
                fullWidth
              />
            </View>
          ) : (
            <Button
              title={t.festivals.buyItemsFromShop}
              onPress={handleBrowseMarketplace}
              icon={
                <AppIcon
                  name="storefront"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              }
              fullWidth
            />
          )}
        </View>
      </Card>
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const solidPrimaryBg = isDark ? colors.primaryDark : colors.primary;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: SPACING.md,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    sectionCard: {
      marginBottom: SPACING.md,
    },
    headerTopRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    festivalName: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: COMPONENT_SIZES.detailTitleMinWidth,
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    datesList: {
      gap: SPACING.xs,
    },
    dateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    bsDateText: {
      flex: 1,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
    },
    adDateText: {
      flex: 1,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    badgesRow: {
      marginTop: SPACING.sm,
    },
    description: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textPrimary,
      marginTop: SPACING.md,
    },
    sectionBody: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
    },
    inlineEmptyState: {
      paddingVertical: SPACING.md,
      paddingHorizontal: SPACING.sm,
    },
    progressWrap: {
      marginBottom: SPACING.md,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
    },
    progressLabelRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.xs,
    },
    progressText: {
      flexGrow: 1,
      flexShrink: 1,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    progressCount: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textSecondary,
    },
    progressTextComplete: {
      color: colors.success,
    },
    progressTrack: {
      height: COMPONENT_SIZES.progressBarHeight,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.border,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primary,
    },
    progressFillComplete: {
      backgroundColor: colors.success,
    },
    subsectionBlock: {
      marginBottom: SPACING.md,
    },
    subsectionBlockLast: {
      marginBottom: 0,
    },
    subsectionTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    linkedGroupDivider: {
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
      paddingBottom: SPACING.sm,
    },
    linkedProductRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: SPACING.sm,
      marginLeft: COMPONENT_SIZES.checkboxSize + SPACING.md,
      marginBottom: SPACING.xs,
    },
    linkedProductChip: {
      flex: 1,
      minWidth: COMPONENT_SIZES.dayBadgeSize * 3,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    quickAddBtn: {
      minHeight: TOUCH_TARGET.min,
      minWidth: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: solidPrimaryBg,
    },
    quickAddText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textOnPrimary,
    },
    quickCartCtaWrap: {
      marginBottom: SPACING.sm,
    },
    linkedProductChipPressed: {
      opacity: OPACITY.pressed,
    },
    linkedProductTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    linkedProductName: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    linkedProductMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    checklistFooter: {
      marginTop: SPACING.md,
      paddingTop: SPACING.md,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    checklistActionsCol: {
      gap: SPACING.sm,
    },
    headerSparkleBtn: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
