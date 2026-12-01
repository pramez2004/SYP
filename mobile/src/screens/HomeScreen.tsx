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
  AppIcon,
  Card,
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
import { getTodayFestivals, getUpcomingFestivals } from '../services/festivalService';
import { FestivalSummary } from '../types/api';
import { formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

export default function HomeScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language, toggleLanguage } = useLanguage();

  const [upcomingFestivals, setUpcomingFestivals] = useState<FestivalSummary[]>([]);
  const [todayFestival, setTodayFestival] = useState<FestivalSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadData = useCallback(async () => {
    setErrorMessage('');
    try {
      const [upcomingRes, todayRes] = await Promise.all([
        getUpcomingFestivals(),
        getTodayFestivals(),
      ]);
      setUpcomingFestivals(upcomingRes);
      setTodayFestival(todayRes.length > 0 ? todayRes[0] : null);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const getFestivalName = (f: FestivalSummary) => (language === 'ne' ? f.name_ne : f.name_en);
  const getBsDate = (f: FestivalSummary) => (language === 'ne' ? f.date_bs.ne : f.date_bs.en);
  const displayName = user?.first_name?.trim() || user?.username || '';
  const greetingEyebrow = displayName
    ? `${t.festivals.greeting}, ${displayName}`
    : t.festivals.greeting;

  const renderHeader = () => (
    <View>
      <ScreenHeader
        eyebrow={greetingEyebrow}
        title={t.app.name}
        subtitle={t.app.tagline}
        rightAccessory={
          <Pressable
            onPress={toggleLanguage}
            accessibilityRole="button"
            accessibilityLabel={t.profile.switchLanguage}
            style={({ pressed }) => [
              styles.langButton,
              pressed && styles.langButtonPressed,
            ]}
          >
            <AppIcon name="globe" size={ICON_SIZES.sm} color={COLORS.primary} />
            <Text maxFontSizeMultiplier={1.4} style={styles.langButtonText}>
              {t.profile.switchShort}
            </Text>
          </Pressable>
        }
      />

      {!loading && !errorMessage && todayFestival ? (
        <Card
          variant="default"
          padding="lg"
          onPress={() =>
            navigation.navigate('FestivalDetail', { slug: todayFestival.slug })
          }
          accessibilityLabel={`${t.festivals.today}: ${getFestivalName(todayFestival)}`}
          style={styles.todayBanner}
          pressedStyle={styles.todayBannerPressed}
        >
          <View style={styles.todayTopRow}>
            <View style={styles.todayBadge}>
              <AppIcon
                name="flame"
                size={ICON_SIZES.xs}
                color={COLORS.primaryDark}
              />
              <Text style={styles.todayBadgeText}>{t.festivals.today}</Text>
            </View>

            {todayFestival.is_national_holiday ? (
              <View style={styles.todayHolidayBadge}>
                <AppIcon
                  name="flag"
                  size={ICON_SIZES.xs}
                  color={COLORS.textOnPrimary}
                />
                <Text style={styles.todayHolidayText}>
                  {t.festivals.holiday}
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.todayName}>{getFestivalName(todayFestival)}</Text>

          <View style={styles.todayDateBlock}>
            <Text style={styles.todayDate}>
              {t.festivals.bsDateLabel}: {getBsDate(todayFestival)}
            </Text>
            <Text style={styles.todayDate}>
              {t.festivals.adDateLabel}: {todayFestival.date_ad}
            </Text>
          </View>

          <View style={styles.todayCtaRow}>
            <Text style={styles.todayCtaText}>{t.festivals.viewDetails}</Text>
            <AppIcon
              name="chevron-right"
              size={ICON_SIZES.sm}
              color={COLORS.textOnPrimary}
            />
          </View>
        </Card>
      ) : null}

      {!loading && !errorMessage ? (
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
        message={t.festivals.noUpcoming}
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
  langButton: {
    minWidth: TOUCH_TARGET.min,
    minHeight: TOUCH_TARGET.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  langButtonPressed: {
    opacity: OPACITY.pressed,
    backgroundColor: COLORS.surfaceElevated,
  },
  langButtonText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.primary,
  },
  todayBanner: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
    borderRadius: BORDER_RADIUS.xl,
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
    ...SHADOWS.lg,
  },
  todayBannerPressed: {
    backgroundColor: COLORS.primaryDark,
  },
  todayTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  todayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  todayBadgeText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primaryDark,
  },
  todayHolidayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.primaryDark,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  todayHolidayText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textOnPrimary,
  },
  todayName: {
    ...TYPOGRAPHY.heading,
    color: COLORS.textOnPrimary,
  },
  todayDateBlock: {
    marginTop: SPACING.xs,
    gap: SPACING.xxs,
  },
  todayDate: {
    ...TYPOGRAPHY.body,
    color: COLORS.textOnPrimary,
  },
  todayCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SPACING.xs,
    marginTop: SPACING.md,
  },
  todayCtaText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textOnPrimary,
  },
  sectionHeaderWrap: {
    paddingHorizontal: SPACING.lg,
  },
  sectionHeader: {
    marginBottom: SPACING.sm,
  },
});
