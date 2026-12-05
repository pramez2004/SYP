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
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { fetchTrackedCelebrations } from '../services/festivalService';
import { addToCart } from '../services/orderService';
import { fetchRecommendedPandits } from '../services/panditService';
import {
  getLifeRitualChecklist,
  getLifeRitualDetail,
} from '../services/ritualService';
import {
  LifeRitualChecklistResponse,
  LifeRitualDetail,
  LifeRitualItem,
  PanditSummary,
  TrackedCelebration,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, formatQuantity, localizeCity } from '../utils/marketplaceUtils';
import { getLocalizedPanditName } from '../utils/panditUtils';

const RITUAL_TICKS_PREFIX = 'ritual_checklist_ticks_';
const FULL_PERCENT = 100;

type RitualDetailStyles = ReturnType<typeof createStyles>;

interface MemoRitualChecklistItemProps {
  item: LifeRitualItem;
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
  styles: RitualDetailStyles;
  onToggleId: (id: number) => void;
  onPressProduct: (productId: number) => void;
  onQuickAddProduct: (productId: number, productName: string) => void;
}

const RitualChecklistItemRow = memo(function RitualChecklistItemRow({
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
}: MemoRitualChecklistItemProps) {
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
    <View
      style={
        !isLast && hasLinkedProduct ? styles.linkedGroupDivider : undefined
      }
    >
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
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon
              name="storefront"
              size={ICON_SIZES.xs}
              color={activeOnLightTint}
            />
            <View style={styles.linkedProductTextWrap}>
              <Text numberOfLines={2} style={styles.linkedProductName}>
                {localizedProductName}
              </Text>
              <Text numberOfLines={1} style={styles.linkedProductMeta}>
                {formattedPrice}
                {item.shop_name ? ` · ${item.shop_name}` : ''}
              </Text>
            </View>
            <AppIcon
              name="chevron-right"
              size={ICON_SIZES.sm}
              color={activeOnLightTint}
            />
          </Pressable>

          <Pressable
            onPress={() =>
              onQuickAddProduct(item.product!, localizedProductName!)
            }
            accessibilityRole="button"
            accessibilityLabel={`${quickAddLabel}: ${localizedProductName}`}
            style={({ pressed }) => [
              styles.quickAddBtn,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon
              name="cart"
              size={ICON_SIZES.xs}
              color={colors.textOnPrimary}
            />
            <Text style={styles.quickAddText} maxFontSizeMultiplier={1.3}>
              {quickAddLabel}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

export default function RitualDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { slug } = route.params;
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [ritual, setRitual] = useState<LifeRitualDetail | null>(null);
  const [checklist, setChecklist] = useState<LifeRitualChecklistResponse>({
    essential: [],
    optional: [],
  });
  const [recommendedPandits, setRecommendedPandits] = useState<PanditSummary[]>([]);
  const [checkedIds, setCheckedIds] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [cartNotice, setCartNotice] = useState('');
  const [cartError, setCartError] = useState('');
  const [orderingChecklist, setOrderingChecklist] = useState(false);
  const [trackedMatch, setTrackedMatch] = useState<TrackedCelebration | null>(null);

  const storageKey = `${RITUAL_TICKS_PREFIX}${slug}`;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() =>
            navigation.navigate('AiAssistant', {
              festivalSlug: slug,
              festivalName: ritual
                ? language === 'ne'
                  ? ritual.name_ne
                  : ritual.name_en
                : undefined,
            })
          }
          accessibilityRole="button"
          accessibilityLabel={t.ai.headerButtonLabel}
          style={({ pressed }) => [
            styles.headerSparkleBtn,
            pressed && styles.pressedFade,
          ]}
        >
          <AppIcon name="sparkle" size={ICON_SIZES.md} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [
    colors.primary,
    language,
    navigation,
    ritual,
    slug,
    styles.headerSparkleBtn,
    styles.pressedFade,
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
      const [detailData, checklistData] = await Promise.all([
        getLifeRitualDetail(slug),
        getLifeRitualChecklist(slug),
      ]);
      setRitual(detailData);
      setChecklist(checklistData);
      fetchRecommendedPandits({
        ritual_id: detailData.id,
        city: user?.city || undefined,
      })
        .then((list) => setRecommendedPandits(list.slice(0, 3)))
        .catch(() => setRecommendedPandits([]));
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [slug, t.common.loadFailed, t.common.networkError, user?.city]);

  useEffect(() => {
    loadStoredTicks();
    loadDetail();
  }, [loadDetail, loadStoredTicks]);

  useFocusEffect(
    useCallback(() => {
      if (!ritual?.id) return;
      fetchTrackedCelebrations()
        .then((list) => {
          setTrackedMatch(list.find((c) => c.life_ritual === ritual.id) || null);
        })
        .catch(() => {
          setTrackedMatch(null);
        });
    }, [ritual?.id]),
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
          // Ignore storage write errors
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

  if (errorMessage || !ritual) {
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

  const name = language === 'ne' ? ritual.name_ne : ritual.name_en;
  const description = (
    language === 'ne' ? ritual.description_ne : ritual.description_en
  )?.trim();
  const significance = (
    language === 'ne' ? ritual.significance_ne : ritual.significance_en
  )?.trim();
  const categoryLabel =
    language === 'ne' ? ritual.category_label_ne : ritual.category_label_en;
  const traditionLabel =
    language === 'ne' ? ritual.tradition_label_ne : ritual.tradition_label_en;
  const timingNote =
    language === 'ne' ? ritual.timing_note_ne : ritual.timing_note_en;

  const allItems = [...checklist.essential, ...checklist.optional];
  const completedCount = allItems.filter((item) => checkedIds[item.id]).length;
  const doneCountDisplay =
    language === 'ne' ? toNepaliDigits(completedCount) : String(completedCount);
  const totalCountDisplay =
    language === 'ne'
      ? toNepaliDigits(allItems.length)
      : String(allItems.length);
  const progressText = t.festivals.checklistProgress
    .replace('{done}', doneCountDisplay)
    .replace('{total}', totalCountDisplay);
  const progressPercent =
    allItems.length > 0
      ? Math.min(
          FULL_PERCENT,
          Math.max(
            0,
            Math.round((completedCount / allItems.length) * FULL_PERCENT),
          ),
        )
      : 0;
  const progressPercentDisplay =
    language === 'ne'
      ? toNepaliDigits(progressPercent)
      : String(progressPercent);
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
    item: LifeRitualItem,
    isEssential: boolean,
    isLast: boolean,
  ) => (
    <RitualChecklistItemRow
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
        <Text accessibilityRole="header" style={styles.ritualName}>
          {name}
        </Text>

        <View style={styles.badgesRow}>
          <View style={styles.categoryBadge}>
            <Text style={styles.categoryBadgeText}>{categoryLabel}</Text>
          </View>
          <View style={styles.traditionBadge}>
            <Text style={styles.traditionBadgeText}>{traditionLabel}</Text>
          </View>
          {ritual.needs_pandit ? (
            <View style={styles.panditBadge}>
              <AppIcon
                name="verified"
                size={ICON_SIZES.xs}
                color={colors.secondary}
              />
              <Text style={styles.panditBadgeText}>
                {t.rituals.panditRecommended}
              </Text>
            </View>
          ) : (
            <View style={styles.traditionBadge}>
              <Text style={styles.traditionBadgeText}>
                {t.rituals.selfGuided}
              </Text>
            </View>
          )}
        </View>

        {timingNote ? (
          <View style={styles.timingRow}>
            <AppIcon
              name="clock"
              size={ICON_SIZES.sm}
              color={colors.secondary}
            />
            <Text style={styles.timingText}>
              {t.rituals.timingLabel}: {timingNote}
            </Text>
          </View>
        ) : null}

        {description ? (
          <Text style={styles.description}>{description}</Text>
        ) : null}
      </Card>

      <PlanTrackActionCard
        trackedMatch={trackedMatch}
        onPress={() =>
          navigation.navigate('CelebrationPlanner', {
            ritualId: ritual.id,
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

      {/* Step-by-Step Ritual Guide */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.rituals.stepsTitle}
          icon={
            <AppIcon
              name="flame"
              size={ICON_SIZES.md}
              color={colors.secondary}
            />
          }
        />

        {ritual.steps.length === 0 ? (
          <EmptyState
            iconName="book"
            message={t.rituals.noSteps}
            style={styles.inlineEmptyState}
          />
        ) : (
          <View>
            {ritual.steps.map((step, index) => {
              const stepTitle = language === 'ne' ? step.title_ne : step.title_en;
              const stepDesc =
                language === 'ne' ? step.description_ne : step.description_en;
              const stepNumDisplay =
                language === 'ne'
                  ? toNepaliDigits(step.order)
                  : step.order;
              return (
                <RitualStepCard
                  key={step.id}
                  stepNumber={stepNumDisplay}
                  title={stepTitle}
                  description={stepDesc}
                  isLast={index === ritual.steps.length - 1}
                />
              );
            })}
          </View>
        )}
      </Card>

      {/* Puja Checklist Card */}
      <Card variant="default" padding="lg" style={styles.sectionCard}>
        <SectionHeader
          title={t.rituals.checklistTitle}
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
            iconName="flame"
            message={t.rituals.noChecklist}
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
                title={t.rituals.orderRitualItems.replace(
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

      {/* Recommended Pandits for This Ritual */}
      {recommendedPandits.length > 0 ? (
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.pandits.ritualRecTitle}
            subtitle={t.pandits.ritualRecSubtitle}
            icon={<AppIcon name="hands-pray" size={ICON_SIZES.md} color={colors.primary} />}
          />

          <View style={styles.recPanditsList}>
            {recommendedPandits.map((pandit) => {
              const pName = getLocalizedPanditName(pandit, language);
              const pCity = localizeCity(pandit.city, language);
              const ratingDisplay =
                language === 'ne'
                  ? toNepaliDigits(pandit.average_rating)
                  : pandit.average_rating;

              return (
                <View key={pandit.id} style={styles.recPanditCard}>
                  <View style={styles.recPanditTopRow}>
                    <Text numberOfLines={1} style={styles.recPanditName}>
                      {pName}
                    </Text>
                    <View style={styles.recRatingPill}>
                      <AppIcon name="star-filled" size={ICON_SIZES.xs} color={colors.accent} />
                      <Text style={styles.recRatingText}>{ratingDisplay}</Text>
                    </View>
                  </View>

                  <Text numberOfLines={1} style={styles.recPanditMeta}>
                    {pCity}
                    {pandit.match_reason ? ` · ${pandit.match_reason}` : ''}
                  </Text>

                  <View style={styles.recPanditFooterRow}>
                    <Text style={styles.recPanditFee}>
                      {t.pandits.consultationFee}:{' '}
                      {formatCurrencyNPR(
                        pandit.consultation_fee,
                        t.marketplace.currencyPrefix,
                        language,
                      )}{' '}
                      · {t.pandits.ceremonyFee}:{' '}
                      {formatCurrencyNPR(
                        pandit.ceremony_base_fee,
                        t.marketplace.currencyPrefix,
                        language,
                      )}
                    </Text>
                    <Pressable
                      onPress={() =>
                        navigation.navigate('PanditDetail', {
                          panditId: pandit.id,
                          preselectedRitualId: ritual.id,
                        })
                      }
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.recViewBookBtn,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <Text style={styles.recViewBookText}>{t.pandits.viewAndBook}</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}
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
    headerSparkleBtn: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionCard: {
      marginBottom: SPACING.md,
    },
    ritualName: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
      marginBottom: SPACING.sm,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.sm,
    },
    categoryBadge: {
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    categoryBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    traditionBadge: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    traditionBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    panditBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xxs,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    panditBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    timingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginBottom: SPACING.sm,
    },
    timingText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.secondary,
    },
    description: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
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
    },
    progressLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: SPACING.xs,
    },
    progressText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    progressCount: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    progressTextComplete: {
      color: colors.success,
    },
    progressTrack: {
      height: COMPONENT_SIZES.progressBarHeight,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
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
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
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
    checklistFooter: {
      marginTop: SPACING.md,
      paddingTop: SPACING.md,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    checklistActionsCol: {
      gap: SPACING.sm,
    },
    recPanditsList: {
      gap: SPACING.sm,
    },
    recPanditCard: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.sm,
      gap: 4,
    },
    recPanditTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    recPanditName: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    recRatingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.xs + 2,
      paddingVertical: 2,
    },
    recRatingText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    recPanditMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    recPanditFooterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.xs,
      marginTop: 4,
    },
    recPanditFee: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      flexShrink: 1,
    },
    recViewBookBtn: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      backgroundColor: solidPrimaryBg,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.md,
    },
    recViewBookText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnPrimary,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
