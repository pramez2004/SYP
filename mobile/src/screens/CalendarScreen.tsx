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
import { FestivalListSkeleton } from '../components/festivals/FestivalSkeletons';
import {
  AppIcon,
  EmptyState,
  ErrorState,
  ScreenHeader,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { getCalendarFestivals } from '../services/festivalService';
import { FestivalSummary } from '../types/api';
import { formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

export default function CalendarScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [festivals, setFestivals] = useState<FestivalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadCalendar = useCallback(async () => {
    setErrorMessage('');
    try {
      const data = await getCalendarFestivals(selectedYear, selectedMonth);
      setFestivals(data);
    } catch (error) {
      setFestivals([]);
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedYear, selectedMonth, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    setLoading(true);
    loadCalendar();
  }, [loadCalendar]);

  const onRefresh = () => {
    setRefreshing(true);
    loadCalendar();
  };

  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const months = t.festivals.months;

  const renderHeader = () => (
    <View>
      <ScreenHeader title={t.tabs.calendar} />

      <View style={styles.selectorsRow}>
        {/* Year selector */}
        <View style={[styles.selectorPill, styles.yearPill]}>
          <Pressable
            onPress={() => setSelectedYear((y) => y - 1)}
            accessibilityRole="button"
            accessibilityLabel={t.festivals.previousYear}
            style={({ pressed }) => [
              styles.navButton,
              pressed && styles.navButtonPressed,
            ]}
          >
            <AppIcon
              name="chevron-left"
              size={ICON_SIZES.md}
              color={COLORS.primary}
            />
          </Pressable>

          <Text maxFontSizeMultiplier={1.4} style={styles.selectorText}>
            {selectedYear}
          </Text>

          <Pressable
            onPress={() => setSelectedYear((y) => y + 1)}
            accessibilityRole="button"
            accessibilityLabel={t.festivals.nextYear}
            style={({ pressed }) => [
              styles.navButton,
              pressed && styles.navButtonPressed,
            ]}
          >
            <AppIcon
              name="chevron-right"
              size={ICON_SIZES.md}
              color={COLORS.primary}
            />
          </Pressable>
        </View>

        {/* Month selector */}
        <View style={[styles.selectorPill, styles.monthPill]}>
          <Pressable
            onPress={handlePrevMonth}
            accessibilityRole="button"
            accessibilityLabel={t.festivals.previousMonth}
            style={({ pressed }) => [
              styles.navButton,
              pressed && styles.navButtonPressed,
            ]}
          >
            <AppIcon
              name="chevron-left"
              size={ICON_SIZES.md}
              color={COLORS.primary}
            />
          </Pressable>

          <Text
            maxFontSizeMultiplier={1.4}
            style={styles.monthText}
            numberOfLines={2}
          >
            {months[selectedMonth - 1]}
          </Text>

          <Pressable
            onPress={handleNextMonth}
            accessibilityRole="button"
            accessibilityLabel={t.festivals.nextMonth}
            style={({ pressed }) => [
              styles.navButton,
              pressed && styles.navButtonPressed,
            ]}
          >
            <AppIcon
              name="chevron-right"
              size={ICON_SIZES.md}
              color={COLORS.primary}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );

  const renderItem = useCallback(
    ({ item }: { item: FestivalSummary }) => (
      <FestivalListCard
        festival={item}
        name={language === 'ne' ? item.name_ne : item.name_en}
        bsDate={language === 'ne' ? item.date_bs.ne : item.date_bs.en}
        bsDateLabel={t.festivals.bsDateLabel}
        adDateLabel={t.festivals.adDateLabel}
        statusLabel={formatDaysUntilLabel(item.days_until, t.festivals)}
        holidayLabel={t.festivals.holiday}
        featuredLabel={t.festivals.featured}
        showMetaBadges
        onPress={() => navigation.navigate('FestivalDetail', { slug: item.slug })}
      />
    ),
    [language, navigation, t.festivals],
  );

  const renderEmpty = () => {
    if (loading) {
      return <FestivalListSkeleton count={4} />;
    }

    if (errorMessage) {
      return (
        <ErrorState
          message={errorMessage}
          retryLabel={t.common.retry}
          onRetry={loadCalendar}
          retrying={refreshing}
        />
      );
    }

    return (
      <EmptyState
        iconName="calendar"
        message={t.festivals.noMonthFestivals}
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
      data={loading || errorMessage ? [] : festivals}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderItem}
      ListHeaderComponent={renderHeader}
      ListEmptyComponent={renderEmpty}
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
  selectorsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  selectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  yearPill: {
    minWidth: COMPONENT_SIZES.calendarYearMinWidth,
  },
  monthPill: {
    flex: 1,
    minWidth: COMPONENT_SIZES.calendarMonthMinWidth,
  },
  navButton: {
    minWidth: TOUCH_TARGET.min,
    minHeight: TOUCH_TARGET.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BORDER_RADIUS.full,
  },
  navButtonPressed: {
    opacity: OPACITY.pressed,
    backgroundColor: COLORS.surfaceElevated,
  },
  selectorText: {
    ...TYPOGRAPHY.subtitle,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textPrimary,
  },
  monthText: {
    ...TYPOGRAPHY.subtitle,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'center',
    paddingHorizontal: SPACING.xs,
  },
});
