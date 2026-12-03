import React, { useCallback, useEffect, useState } from 'react';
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
  TraditionFilterBar,
  TraditionFilterValue,
} from '../components/festivals/TraditionFilterBar';
import {
  AppIcon,
  EmptyState,
  ErrorState,
  ScreenHeader,
  SectionHeader,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  getFestivalDetail,
  getTodayFestivals,
  getUpcomingFestivals,
} from '../services/festivalService';
import { FestivalDetail, FestivalSummary } from '../types/api';
import { formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

export default function HomeScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language, toggleLanguage } = useLanguage();

  const [selectedTradition, setSelectedTradition] =
    useState<TraditionFilterValue>('all');
  const [upcomingFestivals, setUpcomingFestivals] = useState<FestivalSummary[]>([]);
  const [heroUpcomingFallback, setHeroUpcomingFallback] =
    useState<FestivalSummary | null>(null);
  const [todayFestival, setTodayFestival] = useState<FestivalSummary | null>(null);
  const [heroDetail, setHeroDetail] = useState<FestivalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadData = useCallback(async () => {
    setErrorMessage('');
    const traditionParam =
      selectedTradition === 'all' ? undefined : selectedTradition;
    try {
      const [upcomingFiltered, todayRes, upcomingAll] = await Promise.all([
        getUpcomingFestivals(traditionParam),
        getTodayFestivals(),
        traditionParam ? getUpcomingFestivals() : Promise.resolve(null),
      ]);
      setUpcomingFestivals(upcomingFiltered);
      const firstToday = todayRes.length > 0 ? todayRes[0] : null;
      setTodayFestival(firstToday);

      const allUpcoming = upcomingAll ?? upcomingFiltered;
      const nextHero = allUpcoming.length > 0 ? allUpcoming[0] : null;
      setHeroUpcomingFallback(nextHero);

      const featured = firstToday || nextHero;
      if (featured) {
        try {
          const detail = await getFestivalDetail(featured.slug);
          setHeroDetail(detail);
        } catch {
          setHeroDetail(null);
        }
      } else {
        setHeroDetail(null);
      }
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedTradition, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const getFestivalName = (f: FestivalSummary) =>
    language === 'ne' ? f.name_ne : f.name_en;
  const getBsDate = (f: FestivalSummary) =>
    language === 'ne' ? f.date_bs.ne : f.date_bs.en;

  const displayName = user?.first_name?.trim() || user?.username || '';
  const greetingEyebrow = displayName
    ? `${t.festivals.greeting}, ${displayName}`
    : t.festivals.greeting;

  const heroFestival = todayFestival || heroUpcomingFallback;
  const isHeroToday = Boolean(todayFestival);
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
        : formatDaysUntilLabel(heroFestival.days_until, t.festivals);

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
                  color={COLORS.statusUpcomingText}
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
                    color={COLORS.textOnPrimary}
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
                  color={COLORS.textOnPrimary}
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
                color={COLORS.statusUpcomingText}
              />
              <Text style={styles.heroEyebrowText}>{t.app.name}</Text>
            </View>
          </View>

          <Text style={styles.heroTitle}>{t.app.tagline}</Text>
          <Text numberOfLines={2} style={styles.heroDescription}>
            {t.festivals.noUpcoming}
          </Text>

          <View style={styles.heroCtaWrap}>
            <View style={styles.heroCtaPill}>
              <Text style={styles.heroCtaText}>
                {t.festivals.exploreCalendar}
              </Text>
              <AppIcon
                name="chevron-right"
                size={ICON_SIZES.sm}
                color={COLORS.textOnPrimary}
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
        }
      />

      {!loading && !errorMessage ? renderRoyalCrimsonHero() : null}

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
            <AppIcon name="sparkle" size={ICON_SIZES.md} color={COLORS.primary} />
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
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={COLORS.secondary} />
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
            <AppIcon name="flame" size={ICON_SIZES.md} color={COLORS.secondary} />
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
          <AppIcon name="chevron-right" size={ICON_SIZES.md} color={COLORS.secondary} />
        </Pressable>
      ) : null}

      {!loading && !errorMessage ? (
        <View>
          <TraditionFilterBar
            selected={selectedTradition}
            onSelect={setSelectedTradition}
          />
          <View style={styles.sectionHeaderWrap}>
            <SectionHeader
              title={t.festivals.upcoming}
              icon={
                <AppIcon
                  name="calendar"
                  size={ICON_SIZES.md}
                  color={COLORS.secondary}
                />
              }
              style={styles.sectionHeader}
            />
          </View>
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

    if (errorMessage) {
      return (
        <ErrorState
          message={errorMessage}
          retryLabel={t.common.retry}
          onRetry={loadData}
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
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    flexGrow: 1,
  },
  homeEyebrow: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.medium,
    color: COLORS.textPrimary,
  },
  homeTitle: {
    ...TYPOGRAPHY.hero,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
  },
  langMedallion: {
    width: TOUCH_TARGET.min,
    height: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: BORDER_WIDTH.medium,
    borderColor: COLORS.medallionRing,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  langMedallionPressed: {
    opacity: OPACITY.pressed,
    backgroundColor: COLORS.medallionBg,
  },
  langMedallionText: {
    ...TYPOGRAPHY.bodyLarge,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
  },
  heroCard: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
    borderRadius: BORDER_RADIUS.xl,
    backgroundColor: COLORS.primary,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.primaryDark,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  heroCardPressed: {
    backgroundColor: COLORS.primaryDark,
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
    borderColor: COLORS.heroGoldOrnament,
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
    backgroundColor: COLORS.medallionBg,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  heroEyebrowText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.statusUpcomingText,
  },
  heroMetaPill: {
    backgroundColor: COLORS.secondary,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  heroMetaText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textOnPrimary,
  },
  heroHolidayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.primaryDark,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  heroHolidayText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textOnPrimary,
  },
  heroTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textOnPrimary,
  },
  heroDateLine: {
    ...TYPOGRAPHY.body,
    color: COLORS.medallionBg,
    fontWeight: FONT_WEIGHTS.medium,
    marginTop: SPACING.xs,
  },
  heroDescription: {
    ...TYPOGRAPHY.body,
    color: COLORS.textOnPrimary,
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
    backgroundColor: COLORS.secondary,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.lg,
    ...SHADOWS.sm,
  },
  heroCtaText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textOnPrimary,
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
    backgroundColor: COLORS.surface,
    borderWidth: BORDER_WIDTH.medium,
    borderColor: COLORS.medallionRing,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    ...SHADOWS.sm,
  },
  saathiBannerPressed: {
    backgroundColor: COLORS.medallionBg,
  },
  saathiMedallion: {
    width: TOUCH_TARGET.min,
    height: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.medallionBg,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionRing,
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
    color: COLORS.secondary,
  },
  saathiTitle: {
    ...TYPOGRAPHY.subtitle,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primaryDark,
  },
  saathiSubtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
});
