import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FestivalListCard } from '../components/festivals/FestivalListCard';
import { HomeSkeleton } from '../components/festivals/FestivalSkeletons';
import {
  TraditionFilterButton,
  TraditionFilterValue,
} from '../components/festivals/TraditionFilterBar';
import {
  AppIcon,
  EmptyState,
  ErrorState,
  ProfileAvatarButton,
  ScreenHeader,
  SectionHeader,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useKathmanduToday } from '../hooks/useKathmanduToday';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchTrackedCelebrations,
  getFestivalDetail,
  getTodayFestivals,
  getUpcomingFestivals,
} from '../services/festivalService';
import { FestivalDetail, FestivalSummary, TrackedCelebration } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { festivalDaysUntil, formatDaysUntilLabel, homeFestivalView } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';
import {
  computeDaysRemainingFromIso,
  formatCountdownBadgeLabel,
  getLocalizedTierShortLabel,
  getLocalizedTrackedTitle,
} from '../utils/plannerUtils';

export default function HomeScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language, toggleLanguage } = useLanguage();
  const today = useKathmanduToday();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [selectedTradition, setSelectedTradition] =
    useState<TraditionFilterValue>('all');
  const [upcoming, setUpcomingFestivals] = useState<FestivalSummary[]>([]);
  const [heroCandidates, setHeroCandidates] = useState<FestivalSummary[]>([]);
  const [loadedDay, setLoadedDay] = useState<string | null>(null);
  const [heroDetail, setHeroDetail] = useState<FestivalDetail | null>(null);
  const [trackedCelebrations, setTrackedCelebrations] = useState<TrackedCelebration[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const latestLoad = useRef(0);
  const loadedTradition = useRef<TraditionFilterValue | null>(null);
  const loadData = useCallback(async (dayChanged = false) => {
    const request = ++latestLoad.current;
    setErrorMessage('');
    const traditionParam =
      selectedTradition === 'all' ? undefined : selectedTradition;
    try {
      const [upcomingFiltered, todayRes, upcomingAll] = await Promise.all([
        getUpcomingFestivals(traditionParam),
        getTodayFestivals(),
        traditionParam ? getUpcomingFestivals() : Promise.resolve(null),
      ]);
      if (request !== latestLoad.current) return;
      loadedTradition.current = selectedTradition;
      setUpcomingFestivals(upcomingFiltered);
      const candidates = [...todayRes, ...(upcomingAll ?? upcomingFiltered)];
      setHeroCandidates(candidates);
      setLoadedDay(today);
      const featured = candidates[0];
      if (featured) {
        try {
          const detail = await getFestivalDetail(featured.slug);
          if (request === latestLoad.current) setHeroDetail(detail);
        } catch {
          if (request === latestLoad.current) setHeroDetail(null);
        }
      } else {
        setHeroDetail(null);
      }
    } catch (error) {
      if (request !== latestLoad.current) return;
      // Keep the previous matching data and local countdowns during an offline rollover.
      if (dayChanged && loadedTradition.current === selectedTradition) return;
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      if (request === latestLoad.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [selectedTradition, t.common.loadFailed, t.common.networkError, today]);

  const loadTracked = useCallback(async () => {
    if (!user) {
      setTrackedCelebrations([]);
      return;
    }
    try {
      const list = await fetchTrackedCelebrations();
      setTrackedCelebrations(list);
    } catch {
      // Keep Home responsive if tracked fetch fails
    }
  }, [user]);

  const lastDay = useRef(today);
  useEffect(() => {
    void loadData(lastDay.current !== today);
    lastDay.current = today;
    return () => { latestLoad.current++; };
  }, [loadData, today]);

  useFocusEffect(
    useCallback(() => {
      loadTracked();
    }, [loadTracked]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
    loadTracked();
  };

  const getFestivalName = (f: FestivalSummary) =>
    language === 'ne' ? f.name_ne : f.name_en;
  const getBsDate = (f: FestivalSummary) =>
    language === 'ne' ? f.date_bs.ne : f.date_bs.en;

  const displayName = user?.first_name?.trim() || user?.username || '';
  const greetingEyebrow = displayName
    ? `${t.festivals.greeting}, ${displayName}`
    : t.festivals.greeting;

  const { rows: upcomingFestivals, hero: heroFestival } = useMemo(
    () => homeFestivalView(upcoming, heroCandidates, today),
    [upcoming, heroCandidates, today],
  );
  const stale = loadedDay !== today;
  const isHeroToday = heroFestival && festivalDaysUntil(heroFestival, today) === 0;
  const matchingHeroDetail =
    heroFestival && heroDetail?.slug === heroFestival.slug ? heroDetail : null;
  const heroDescription = matchingHeroDetail
    ? (language === 'ne'
        ? matchingHeroDetail.description_ne
        : matchingHeroDetail.description_en
      ).trim()
    : '';

  const renderHeroOrnaments = () => (
    <View style={styles.ornamentLayer} pointerEvents="none">
      <View style={[styles.ornamentRing, styles.ornamentRightOuter]} />
      <View style={[styles.ornamentRing, styles.ornamentRightInner]} />
      <View style={[styles.ornamentRing, styles.ornamentLeftOuter]} />
      <View style={[styles.ornamentRing, styles.ornamentLeftInner]} />
    </View>
  );

  const renderRoyalCrimsonHero = () => {
    if (heroFestival) {
      const festivalTitle = isHeroToday
        ? t.festivals.todayHeroTitle.replace('{name}', getFestivalName(heroFestival))
        : getFestivalName(heroFestival);
      const eyebrowText = isHeroToday
        ? t.festivals.today
        : t.festivals.nextUpcoming;
      const countdownText = isHeroToday
        ? null
        : formatDaysUntilLabel(festivalDaysUntil(heroFestival, today), t.festivals);

      return (
        <Pressable
          onPress={() =>
            navigation.navigate('FestivalDetail', { slug: heroFestival.slug })
          }
          accessibilityRole="button"
          accessibilityLabel={`${eyebrowText}: ${festivalTitle}. ${t.festivals.viewDetailsCta}`}
          style={({ pressed }) => [
            styles.heroCard,
            pressed && styles.heroCardPressed,
          ]}
        >
          {renderHeroOrnaments()}

          <View style={styles.heroContent}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroEyebrowPill}>
                <AppIcon
                  name={isHeroToday ? 'flame' : 'star'}
                  size={ICON_SIZES.xs}
                  color={colors.statusUpcomingText}
                />
                <Text style={styles.heroEyebrowText}>{eyebrowText}</Text>
              </View>

              {countdownText ? (
                <View style={styles.heroMetaPill}>
                  <Text style={styles.heroMetaText}>{countdownText}</Text>
                </View>
              ) : null}

              {heroFestival.is_national_holiday ? (
                <View style={styles.heroHolidayPill}>
                  <AppIcon
                    name="flag"
                    size={ICON_SIZES.xs}
                    color={colors.textOnPrimary}
                  />
                  <Text style={styles.heroHolidayText}>
                    {t.festivals.holiday}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.heroTitle}>{festivalTitle}</Text>

            <Text style={styles.heroDateLine}>
              {t.festivals.bsDateLabel}: {getBsDate(heroFestival)} ·{' '}
              {t.festivals.adDateLabel}: {heroFestival.date_ad}
            </Text>

            {heroDescription ? (
              <Text numberOfLines={2} style={styles.heroDescription}>
                {heroDescription}
              </Text>
            ) : null}

            <View style={styles.heroCtaWrap}>
              <View style={styles.heroCtaPill}>
                <Text style={styles.heroCtaText}>
                  {t.festivals.viewDetailsCta}
                </Text>
                <AppIcon
                  name="chevron-right"
                  size={ICON_SIZES.sm}
                  color={colors.textOnSecondary}
                />
              </View>
            </View>
          </View>
        </Pressable>
      );
    }

    return (
      <Pressable
        onPress={() => navigation.navigate('CalendarTab')}
        accessibilityRole="button"
        accessibilityLabel={`${t.app.tagline}. ${t.festivals.exploreCalendar}`}
        style={({ pressed }) => [
          styles.heroCard,
          pressed && styles.heroCardPressed,
        ]}
      >
        {renderHeroOrnaments()}

        <View style={styles.heroContent}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroEyebrowPill}>
              <AppIcon
                name="calendar"
                size={ICON_SIZES.xs}
                color={colors.statusUpcomingText}
              />
              <Text style={styles.heroEyebrowText}>{t.app.name}</Text>
            </View>
          </View>

          <Text style={styles.heroTitle}>{t.app.tagline}</Text>
          <Text numberOfLines={2} style={styles.heroDescription}>
            {stale ? t.common.loadFailed : t.festivals.noUpcoming}
          </Text>

          <View style={styles.heroCtaWrap}>
            <View style={styles.heroCtaPill}>
              <Text style={styles.heroCtaText}>
                {t.festivals.exploreCalendar}
              </Text>
              <AppIcon
                name="chevron-right"
                size={ICON_SIZES.sm}
                color={colors.textOnSecondary}
              />
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  const renderHeader = () => (
    <View>
      <ScreenHeader
        eyebrow={greetingEyebrow}
        eyebrowStyle={styles.homeEyebrow}
        title={t.app.name}
        titleStyle={styles.homeTitle}
        subtitle={t.app.tagline}
        rightAccessory={
          <View style={styles.headerActions}>
            <Pressable
              onPress={toggleLanguage}
              accessibilityRole="button"
              accessibilityLabel={t.profile.switchLanguage}
              style={({ pressed }) => [
                styles.langMedallion,
                pressed && styles.langMedallionPressed,
              ]}
            >
              <Text maxFontSizeMultiplier={1.25} style={styles.langMedallionText}>
                {t.profile.switchShort}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('GlobalSearch')}
              accessibilityRole="button"
              accessibilityLabel={t.search.buttonLabel}
              style={({ pressed }) => [
                styles.searchCircleBtn,
                pressed && styles.langMedallionPressed,
              ]}
            >
              <AppIcon
                name="search"
                size={ICON_SIZES.sm}
                color={colors.textPrimary}
              />
            </Pressable>
            <ProfileAvatarButton />
          </View>
        }
      />

      {!loading && !errorMessage ? renderRoyalCrimsonHero() : null}

      {!loading && !errorMessage && trackedCelebrations.length > 0 ? (
        <View style={styles.trackedSection}>
          <View style={styles.trackedSectionHeader}>
            <SectionHeader
              title={t.planner.homeSectionTitle}
              subtitle={t.planner.homeSectionSubtitle}
              icon={
                <AppIcon
                  name="clock"
                  size={ICON_SIZES.md}
                  color={colors.primary}
                />
              }
            />
          </View>

          {trackedCelebrations.map((trackedItem) => {
            const title = getLocalizedTrackedTitle(trackedItem, language);
            const remaining = computeDaysRemainingFromIso(trackedItem.target_date_ad, today)
              ?? trackedItem.days_remaining;
            const countdownLabel = formatCountdownBadgeLabel(
              remaining,
              t.planner,
              language,
            );
            const guestsDisplay =
              language === 'ne'
                ? toNepaliDigits(trackedItem.guest_count)
                : String(trackedItem.guest_count);
            const tierDisplay = getLocalizedTierShortLabel(
              trackedItem.tier,
              language,
            );
            const summaryLine = t.planner.guestTierSummary
              .replace('{guests}', guestsDisplay)
              .replace('{tier}', tierDisplay);
            const readinessText =
              language === 'ne'
                ? `${toNepaliDigits(trackedItem.readiness_percent)}%`
                : `${trackedItem.readiness_percent}%`;

            return (
              <Pressable
                key={trackedItem.id}
                onPress={() =>
                  navigation.navigate('CelebrationPlanner', {
                    trackedId: trackedItem.id,
                    festivalId: trackedItem.festival ?? undefined,
                    ritualId: trackedItem.life_ritual ?? undefined,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`${title}, ${countdownLabel}, ${summaryLine}`}
                style={({ pressed }) => [
                  styles.trackedCard,
                  pressed && styles.saathiBannerPressed,
                ]}
              >
                <View style={styles.trackedTopRow}>
                  <View style={styles.trackedTitleWrap}>
                    <Text numberOfLines={1} style={styles.trackedTitle}>
                      {title}
                    </Text>
                    <Text numberOfLines={1} style={styles.trackedMeta}>
                      {summaryLine}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.trackedBadge,
                      remaining === 0 && styles.trackedBadgeToday,
                    ]}
                  >
                    <Text
                      style={[
                        styles.trackedBadgeText,
                        remaining === 0 &&
                          styles.trackedBadgeTextToday,
                      ]}
                    >
                      {countdownLabel}
                    </Text>
                  </View>
                </View>

                <View style={styles.trackedProgressRow}>
                  <Text style={styles.trackedReadinessLabel}>
                    {t.planner.readinessLabel}
                  </Text>
                  <Text style={styles.trackedReadinessPct}>{readinessText}</Text>
                </View>
                <View style={styles.trackedTrack}>
                  <View
                    style={[
                      styles.trackedFill,
                      { width: `${trackedItem.readiness_percent}%` },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {!loading && !errorMessage ? (
        <Pressable
          onPress={() => navigation.navigate('AiAssistant')}
          accessibilityRole="button"
          accessibilityLabel={`${t.ai.homeBannerTitle}. ${t.ai.homeBannerSubtitle}`}
          style={({ pressed }) => [
            styles.saathiBanner,
            pressed && styles.saathiBannerPressed,
          ]}
        >
          <View style={styles.saathiMedallion}>
            <AppIcon name="sparkle" size={ICON_SIZES.md} color={colors.primary} />
          </View>
          <View style={styles.saathiTextWrap}>
            <Text numberOfLines={1} style={styles.saathiEyebrow}>
              {t.ai.homeBannerEyebrow}
            </Text>
            <Text numberOfLines={1} style={styles.saathiTitle}>
              {t.ai.homeBannerTitle}
            </Text>
            <Text numberOfLines={2} style={styles.saathiSubtitle}>
              {t.ai.homeBannerSubtitle}
            </Text>
          </View>
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.secondary} />
        </Pressable>
      ) : null}

      {!loading && !errorMessage ? (
        <Pressable
          onPress={() => navigation.navigate('Rituals')}
          accessibilityRole="button"
          accessibilityLabel={`${t.rituals.homeBannerTitle}. ${t.rituals.homeBannerSubtitle}`}
          style={({ pressed }) => [
            styles.saathiBanner,
            pressed && styles.saathiBannerPressed,
          ]}
        >
          <View style={styles.saathiMedallion}>
            <AppIcon name="flame" size={ICON_SIZES.md} color={colors.secondary} />
          </View>
          <View style={styles.saathiTextWrap}>
            <Text numberOfLines={1} style={styles.saathiEyebrow}>
              {t.rituals.homeBannerEyebrow}
            </Text>
            <Text numberOfLines={2} style={styles.saathiTitle}>
              {t.rituals.homeBannerTitle}
            </Text>
            <Text numberOfLines={2} style={styles.saathiSubtitle}>
              {t.rituals.homeBannerSubtitle}
            </Text>
          </View>
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.secondary} />
        </Pressable>
      ) : null}

      {!loading && !errorMessage ? (
        <Pressable
          onPress={() => navigation.navigate('Pandits')}
          accessibilityRole="button"
          accessibilityLabel={`${t.pandits.homeBannerTitle}. ${t.pandits.homeBannerSubtitle}`}
          style={({ pressed }) => [
            styles.saathiBanner,
            pressed && styles.saathiBannerPressed,
          ]}
        >
          <View style={styles.saathiMedallion}>
            <AppIcon name="hands-pray" size={ICON_SIZES.md} color={colors.primary} />
          </View>
          <View style={styles.saathiTextWrap}>
            <Text numberOfLines={1} style={styles.saathiEyebrow}>
              {t.pandits.homeBannerEyebrow}
            </Text>
            <Text numberOfLines={2} style={styles.saathiTitle}>
              {t.pandits.homeBannerTitle}
            </Text>
            <Text numberOfLines={2} style={styles.saathiSubtitle}>
              {t.pandits.homeBannerSubtitle}
            </Text>
          </View>
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.secondary} />
        </Pressable>
      ) : null}

      {!loading && !errorMessage ? (
        <View style={styles.sectionHeaderWrap}>
          <SectionHeader
            title={t.festivals.upcoming}
            icon={
              <AppIcon
                name="calendar"
                size={ICON_SIZES.md}
                color={colors.secondary}
              />
            }
            action={
              <TraditionFilterButton
                selected={selectedTradition}
                onSelect={setSelectedTradition}
              />
            }
            style={styles.sectionHeader}
          />
        </View>
      ) : null}
    </View>
  );

  const renderFestivalItem = useCallback(
    ({ item }: { item: FestivalSummary }) => (
      <FestivalListCard
        festival={item}
        name={language === 'ne' ? item.name_ne : item.name_en}
        bsDate={language === 'ne' ? item.date_bs.ne : item.date_bs.en}
        bsDateLabel={t.festivals.bsDateLabel}
        adDateLabel={t.festivals.adDateLabel}
        statusLabel={formatDaysUntilLabel(item.days_until, t.festivals)}
        onPress={() => navigation.navigate('FestivalDetail', { slug: item.slug })}
      />
    ),
    [language, navigation, t.festivals],
  );

  const renderEmptyOrError = () => {
    if (loading) {
      return <HomeSkeleton />;
    }

    if (errorMessage || stale) {
      return (
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={() => void loadData()}
          retrying={refreshing}
        />
      );
    }

    return (
      <EmptyState
        iconName="calendar"
        message={
          selectedTradition === 'all'
            ? t.festivals.noUpcoming
            : t.festivals.noTraditionUpcoming
        }
      />
    );
  };

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.lg },
      ]}
      data={loading || errorMessage ? [] : upcomingFestivals}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderFestivalItem}
      ListHeaderComponent={renderHeader}
      ListEmptyComponent={renderEmptyOrError}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={7}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
    />
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const solidPrimaryBg = isDark ? colors.primaryDark : colors.primary;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    listContent: {
      flexGrow: 1,
    },
    homeEyebrow: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
    },
    homeTitle: {
      ...TYPOGRAPHY.hero,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    langMedallion: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      ...SHADOWS.sm,
    },
    searchCircleBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      ...SHADOWS.sm,
    },
    langMedallionPressed: {
      opacity: OPACITY.pressed,
      backgroundColor: colors.medallionBg,
    },
    langMedallionText: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    heroCard: {
      marginHorizontal: SPACING.lg,
      marginTop: SPACING.xs,
      marginBottom: SPACING.lg,
      borderRadius: BORDER_RADIUS.xl,
      backgroundColor: solidPrimaryBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: isDark ? colors.border : colors.primaryDark,
      overflow: 'hidden',
      ...SHADOWS.lg,
    },
    heroCardPressed: {
      backgroundColor: colors.primaryDark,
    },
    ornamentLayer: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    ornamentRing: {
      position: 'absolute',
      borderRadius: BORDER_RADIUS.full,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.heroGoldOrnament,
    },
    ornamentRightOuter: {
      width: 148,
      height: 148,
      right: -46,
      top: -32,
    },
    ornamentRightInner: {
      width: 102,
      height: 102,
      right: -23,
      top: -9,
    },
    ornamentLeftOuter: {
      width: 112,
      height: 112,
      left: -56,
      bottom: -44,
    },
    ornamentLeftInner: {
      width: 74,
      height: 74,
      left: -37,
      bottom: -25,
    },
    heroContent: {
      padding: SPACING.lg,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    heroEyebrowPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.medallionBg,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
    },
    heroEyebrowText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.statusUpcomingText,
    },
    heroMetaPill: {
      backgroundColor: colors.secondary,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
    },
    heroMetaText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnSecondary,
    },
    heroHolidayPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryDark,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
    },
    heroHolidayText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textOnPrimary,
    },
    heroTitle: {
      ...TYPOGRAPHY.heading,
      color: colors.textOnPrimary,
    },
    heroDateLine: {
      ...TYPOGRAPHY.body,
      color: isDark ? colors.textOnPrimary : colors.medallionBg,
      fontWeight: FONT_WEIGHTS.medium,
      marginTop: SPACING.xs,
    },
    heroDescription: {
      ...TYPOGRAPHY.body,
      color: colors.textOnPrimary,
      marginTop: SPACING.sm,
    },
    heroCtaWrap: {
      marginTop: SPACING.md,
      alignItems: 'flex-start',
    },
    heroCtaPill: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.secondary,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.lg,
      ...SHADOWS.sm,
    },
    heroCtaText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnSecondary,
    },
    sectionHeaderWrap: {
      paddingHorizontal: SPACING.lg,
    },
    sectionHeader: {
      marginBottom: SPACING.sm,
    },
    saathiBanner: {
      marginHorizontal: SPACING.lg,
      marginBottom: SPACING.md,
      minHeight: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.lg,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.medallionRing,
      padding: SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      ...SHADOWS.sm,
    },
    saathiBannerPressed: {
      backgroundColor: colors.medallionBg,
    },
    saathiMedallion: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    saathiTextWrap: {
      flex: 1,
      minWidth: 0,
      gap: SPACING.xxs,
    },
    saathiEyebrow: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    saathiTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.textPrimary : colors.primaryDark,
    },
    saathiSubtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    trackedSection: {
      marginBottom: SPACING.md,
    },
    trackedSectionHeader: {
      paddingHorizontal: SPACING.lg,
    },
    trackedCard: {
      marginHorizontal: SPACING.lg,
      marginBottom: SPACING.sm,
      borderRadius: BORDER_RADIUS.lg,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      padding: SPACING.md,
      ...SHADOWS.sm,
    },
    trackedTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    trackedTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    trackedTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    trackedMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    trackedBadge: {
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.statusUpcomingBg,
      flexShrink: 0,
    },
    trackedBadgeToday: {
      backgroundColor: colors.statusTodayBg,
    },
    trackedBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.statusUpcomingText,
    },
    trackedBadgeTextToday: {
      color: colors.statusTodayText,
    },
    trackedProgressRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    trackedReadinessLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    trackedReadinessPct: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.success,
    },
    trackedTrack: {
      height: 6,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
      overflow: 'hidden',
    },
    trackedFill: {
      height: '100%',
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.success,
    },
  });
}
