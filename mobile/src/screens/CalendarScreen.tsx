import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  TraditionFilterBar,
  TraditionFilterValue,
} from '../components/festivals/TraditionFilterBar';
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
import { useLanguage } from '../context/LanguageContext';
import { getCalendarFestivals } from '../services/festivalService';
import { FestivalSummary } from '../types/api';
import {
  BsGridCell,
  MAX_BS_YEAR,
  MIN_BS_YEAR,
  WEEKDAYS_SHORT_EN,
  WEEKDAYS_SHORT_NE,
  formatBsDateDisplay,
  getBsMonthGrid,
  getBsMonthName,
  getKathmanduTodayBs,
  getWeekdayName,
  toNepaliDigits,
} from '../utils/bsCalendar';
import { formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

function festivalCoversAdDate(festival: FestivalSummary, adIso: string): boolean {
  const start = festival.date_start;
  const end = festival.date_end || festival.date_start;
  return adIso >= start && adIso <= end;
}

function festivalOverlapsRange(
  festival: FestivalSummary,
  rangeStart: string,
  rangeEnd: string,
): boolean {
  const start = festival.date_start;
  const end = festival.date_end || festival.date_start;
  return start <= rangeEnd && end >= rangeStart;
}

export default function CalendarScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();

  const initialTodayBs = useMemo(() => getKathmanduTodayBs(), []);
  const [bsYear, setBsYear] = useState(initialTodayBs.year);
  const [bsMonth, setBsMonth] = useState(initialTodayBs.month);
  const [selectedAdDate, setSelectedAdDate] = useState<string>(() => {
    const firstGrid = getBsMonthGrid(initialTodayBs.year, initialTodayBs.month);
    const todayCell = firstGrid.cells.find((c) => c?.isToday);
    return todayCell?.adDate || firstGrid.firstAdIso;
  });

  const [selectedTradition, setSelectedTradition] =
    useState<TraditionFilterValue>('all');
  const [festivals, setFestivals] = useState<FestivalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const monthGrid = useMemo(
    () => getBsMonthGrid(bsYear, bsMonth),
    [bsYear, bsMonth],
  );

  const loadCalendar = useCallback(async () => {
    setErrorMessage('');
    const traditionParam =
      selectedTradition === 'all' ? undefined : selectedTradition;
    try {
      const responses = await Promise.all(
        monthGrid.spanningAdMonths.map(({ year, month }) =>
          getCalendarFestivals(year, month, traditionParam),
        ),
      );
      const deduped = new Map<number, FestivalSummary>();
      for (const batch of responses) {
        for (const item of batch) {
          if (
            festivalOverlapsRange(item, monthGrid.firstAdIso, monthGrid.lastAdIso)
          ) {
            deduped.set(item.id, item);
          }
        }
      }
      const sorted = Array.from(deduped.values()).sort((a, b) =>
        a.date_start.localeCompare(b.date_start),
      );
      setFestivals(sorted);
    } catch (error) {
      setFestivals([]);
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    monthGrid.firstAdIso,
    monthGrid.lastAdIso,
    monthGrid.spanningAdMonths,
    selectedTradition,
    t.common.loadFailed,
    t.common.networkError,
  ]);

  useEffect(() => {
    setLoading(true);
    loadCalendar();
  }, [loadCalendar]);

  const onRefresh = () => {
    setRefreshing(true);
    loadCalendar();
  };

  const selectMonthAndDefaultDay = (nextYear: number, nextMonth: number) => {
    setBsYear(nextYear);
    setBsMonth(nextMonth);
    const nextGrid = getBsMonthGrid(nextYear, nextMonth);
    const todayCell = nextGrid.cells.find((c) => c?.isToday);
    setSelectedAdDate(todayCell ? todayCell.adDate : nextGrid.firstAdIso);
  };

  const canGoPrev = bsYear > MIN_BS_YEAR || bsMonth > 1;
  const canGoNext = bsYear < MAX_BS_YEAR || bsMonth < 12;

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    if (bsMonth === 1) {
      selectMonthAndDefaultDay(bsYear - 1, 12);
    } else {
      selectMonthAndDefaultDay(bsYear, bsMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNext) return;
    if (bsMonth === 12) {
      selectMonthAndDefaultDay(bsYear + 1, 1);
    } else {
      selectMonthAndDefaultDay(bsYear, bsMonth + 1);
    }
  };

  const handleJumpToday = () => {
    const todayBs = getKathmanduTodayBs();
    selectMonthAndDefaultDay(todayBs.year, todayBs.month);
  };

  const weekRows = useMemo(() => {
    const rows: (BsGridCell | null)[][] = [];
    for (let i = 0; i < monthGrid.cells.length; i += 7) {
      rows.push(monthGrid.cells.slice(i, i + 7));
    }
    return rows;
  }, [monthGrid.cells]);

  const festivalMapByAdDate = useMemo(() => {
    const map = new Map<
      string,
      { list: FestivalSummary[]; hasHoliday: boolean; hasOther: boolean }
    >();
    for (const cell of monthGrid.cells) {
      if (!cell) continue;
      const matches = festivals.filter((f) =>
        festivalCoversAdDate(f, cell.adDate),
      );
      if (matches.length > 0) {
        map.set(cell.adDate, {
          list: matches,
          hasHoliday: matches.some((f) => f.is_national_holiday),
          hasOther: matches.some((f) => !f.is_national_holiday),
        });
      }
    }
    return map;
  }, [festivals, monthGrid.cells]);

  const selectedCell = useMemo(() => {
    const found = monthGrid.cells.find((c) => c?.adDate === selectedAdDate);
    if (found) return found;
    return monthGrid.cells.find((c): c is BsGridCell => c !== null) || null;
  }, [monthGrid.cells, selectedAdDate]);

  const selectedDayFestivals = useMemo(() => {
    if (!selectedCell) return [];
    return festivalMapByAdDate.get(selectedCell.adDate)?.list || [];
  }, [festivalMapByAdDate, selectedCell]);

  const activeMonthTitle =
    language === 'ne'
      ? `${toNepaliDigits(bsYear)} ${getBsMonthName(bsMonth, 'ne')}`
      : `${bsYear} ${getBsMonthName(bsMonth, 'en')}`;

  const weekdays = language === 'ne' ? WEEKDAYS_SHORT_NE : WEEKDAYS_SHORT_EN;

  const renderHeader = () => (
    <View>
      <ScreenHeader
        title={t.tabs.calendar}
        rightAccessory={
          <Pressable
            onPress={handleJumpToday}
            accessibilityRole="button"
            accessibilityLabel={t.festivals.jumpToday}
            style={({ pressed }) => [
              styles.todayBtn,
              pressed && styles.controlPressed,
            ]}
          >
            <AppIcon
              name="calendar"
              size={ICON_SIZES.xs}
              color={COLORS.primaryDark}
            />
            <Text style={styles.todayBtnText}>{t.festivals.jumpToday}</Text>
          </Pressable>
        }
      />

      {/* Month & Year Bar */}
      <View style={styles.monthBarWrap}>
        <Card variant="default" padding="xs" style={styles.monthBarCard}>
          <View style={styles.monthBarRow}>
            <Pressable
              onPress={handlePrevMonth}
              disabled={!canGoPrev}
              accessibilityRole="button"
              accessibilityLabel={t.festivals.previousMonth}
              style={({ pressed }) => [
                styles.navBtn,
                !canGoPrev && styles.navBtnDisabled,
                pressed && canGoPrev && styles.controlPressed,
              ]}
            >
              <AppIcon
                name="chevron-left"
                size={ICON_SIZES.md}
                color={canGoPrev ? COLORS.primary : COLORS.textMuted}
              />
            </Pressable>

            <View style={styles.monthCenterCol}>
              <Text style={styles.bsMonthTitle}>{activeMonthTitle}</Text>
              <Text style={styles.adSpanSubtitle}>{monthGrid.spanningAdTitle}</Text>
            </View>

            <Pressable
              onPress={handleNextMonth}
              disabled={!canGoNext}
              accessibilityRole="button"
              accessibilityLabel={t.festivals.nextMonth}
              style={({ pressed }) => [
                styles.navBtn,
                !canGoNext && styles.navBtnDisabled,
                pressed && canGoNext && styles.controlPressed,
              ]}
            >
              <AppIcon
                name="chevron-right"
                size={ICON_SIZES.md}
                color={canGoNext ? COLORS.primary : COLORS.textMuted}
              />
            </Pressable>
          </View>
        </Card>
      </View>

      {/* Tradition Filter Chips */}
      <TraditionFilterBar
        selected={selectedTradition}
        onSelect={setSelectedTradition}
        contentPaddingHorizontal={SPACING.md}
        style={styles.traditionFilterBar}
      />

      {/* 7-Column BS Monthly Grid */}
      <View style={styles.gridWrap}>
        <Card variant="default" padding="sm">
          {/* Weekday Headers */}
          <View style={styles.weekdayRow}>
            {weekdays.map((dayLabel, idx) => (
              <View key={dayLabel} style={styles.weekdayCell}>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.25}
                  style={[
                    styles.weekdayText,
                    idx === 6 && styles.saturdayText,
                  ]}
                >
                  {dayLabel}
                </Text>
              </View>
            ))}
          </View>

          {/* Week Rows */}
          {weekRows.map((row, rowIdx) => (
            <View key={`wk-${rowIdx}`} style={styles.weekRow}>
              {row.map((cell, colIdx) => {
                if (!cell) {
                  return <View key={`empty-${rowIdx}-${colIdx}`} style={styles.dayCellSpacer} />;
                }

                const isSelected = cell.adDate === selectedCell?.adDate;
                const isToday = cell.isToday;
                const cellFest = festivalMapByAdDate.get(cell.adDate);
                const bsDayText =
                  language === 'ne'
                    ? toNepaliDigits(cell.bsDay)
                    : String(cell.bsDay);

                const isSolidBg = isSelected;
                const bsTextStyle = isSolidBg
                  ? styles.dayNumberOnSolid
                  : cell.isSaturday
                    ? styles.saturdayText
                    : isToday
                      ? styles.todayDayText
                      : styles.dayNumberDefault;

                const adTextStyle = isSolidBg
                  ? styles.adDayOnSolid
                  : styles.adDayDefault;

                return (
                  <Pressable
                    key={cell.adDate}
                    onPress={() => setSelectedAdDate(cell.adDate)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${formatBsDateDisplay(cell.bsYear, cell.bsMonth, cell.bsDay, language)}, ${cell.adDate}`}
                    style={({ pressed }) => [
                      styles.dayCell,
                      isToday && !isSelected && styles.dayCellToday,
                      isSelected && (isToday ? styles.dayCellSelectedToday : styles.dayCellSelected),
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.3}
                      style={[styles.bsDayText, bsTextStyle]}
                    >
                      {bsDayText}
                    </Text>

                    {/* Festival Indicator Dots */}
                    <View style={styles.dotsRow}>
                      {cellFest?.hasHoliday ? (
                        <View
                          style={[
                            styles.dot,
                            isSolidBg ? styles.dotOnSolid : styles.dotHoliday,
                          ]}
                        />
                      ) : null}
                      {cellFest?.hasOther ? (
                        <View
                          style={[
                            styles.dot,
                            isSolidBg ? styles.dotOnSolid : styles.dotOther,
                          ]}
                        />
                      ) : null}
                    </View>

                    <Text
                      maxFontSizeMultiplier={1.2}
                      style={[styles.adDayText, adTextStyle]}
                    >
                      {cell.adDay}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </Card>
      </View>

      {/* Selected Date Detail Strip */}
      {selectedCell ? (
        <View style={styles.selectedStripWrap}>
          <Card variant="elevated" padding="md">
            <View style={styles.selectedHeaderRow}>
              <View style={styles.selectedDateCol}>
                <Text style={styles.selectedBsTitle}>
                  {formatBsDateDisplay(
                    selectedCell.bsYear,
                    selectedCell.bsMonth,
                    selectedCell.bsDay,
                    language,
                  )}
                </Text>
                <Text style={styles.selectedAdSubtitle}>
                  {getWeekdayName(selectedCell.weekday, language)} · {selectedCell.adDate}
                </Text>
              </View>

              {selectedCell.isToday ? (
                <View style={styles.todayBadge}>
                  <Text style={styles.todayBadgeText}>
                    {t.festivals.todayBadge}
                  </Text>
                </View>
              ) : null}
            </View>

            {selectedDayFestivals.length === 0 ? (
              <Text style={styles.selectedEmptyText}>
                {t.festivals.selectedDayEmpty}
              </Text>
            ) : (
              <View style={styles.selectedFestList}>
                {selectedDayFestivals.map((fest) => {
                  const festName = language === 'ne' ? fest.name_ne : fest.name_en;
                  return (
                    <Pressable
                      key={`sel-fest-${fest.id}`}
                      onPress={() =>
                        navigation.navigate('FestivalDetail', { slug: fest.slug })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={festName}
                      style={({ pressed }) => [
                        styles.selectedFestRow,
                        pressed && styles.controlPressed,
                      ]}
                    >
                      <View
                        style={[
                          styles.dot,
                          fest.is_national_holiday
                            ? styles.dotHoliday
                            : styles.dotOther,
                        ]}
                      />
                      <Text numberOfLines={2} style={styles.selectedFestName}>
                        {festName}
                      </Text>
                      <AppIcon
                        name="chevron-right"
                        size={ICON_SIZES.sm}
                        color={COLORS.primaryDark}
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Card>
        </View>
      ) : null}

      <View style={styles.monthSectionHeaderWrap}>
        <SectionHeader
          title={t.festivals.festivalsThisMonth}
          icon={
            <AppIcon
              name="flame"
              size={ICON_SIZES.md}
              color={COLORS.secondary}
            />
          }
        />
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
      return <FestivalListSkeleton count={3} />;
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
        message={t.festivals.noBsMonthFestivals}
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
  todayBtn: {
    minHeight: TOUCH_TARGET.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.primaryLight,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.md,
  },
  todayBtnText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primaryDark,
  },
  monthBarWrap: {
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
  },
  traditionFilterBar: {
    marginBottom: SPACING.sm,
  },
  monthBarCard: {
    borderRadius: BORDER_RADIUS.lg,
    ...SHADOWS.sm,
  },
  monthBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  navBtn: {
    minWidth: TOUCH_TARGET.min,
    minHeight: TOUCH_TARGET.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BORDER_RADIUS.full,
  },
  navBtnDisabled: {
    opacity: OPACITY.disabled,
  },
  monthCenterCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bsMonthTitle: {
    ...TYPOGRAPHY.title,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  adSpanSubtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  gridWrap: {
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.md,
  },
  weekdayRow: {
    flexDirection: 'row',
    borderBottomWidth: BORDER_WIDTH.hairline,
    borderBottomColor: COLORS.divider,
    paddingBottom: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textSecondary,
  },
  saturdayText: {
    color: COLORS.error,
  },
  weekRow: {
    flexDirection: 'row',
    gap: SPACING.xxs,
    marginBottom: SPACING.xxs,
  },
  dayCellSpacer: {
    flex: 1,
    minHeight: TOUCH_TARGET.min,
  },
  dayCell: {
    flex: 1,
    minHeight: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.xxs,
  },
  dayCellToday: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: BORDER_WIDTH.focus,
    borderColor: COLORS.primary,
  },
  dayCellSelected: {
    backgroundColor: COLORS.secondary,
  },
  dayCellSelectedToday: {
    backgroundColor: COLORS.primary,
    borderWidth: BORDER_WIDTH.medium,
    borderColor: COLORS.primaryDark,
  },
  bsDayText: {
    ...TYPOGRAPHY.bodyLarge,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  dayNumberDefault: {
    color: COLORS.textPrimary,
  },
  todayDayText: {
    color: COLORS.primaryDark,
    fontWeight: FONT_WEIGHTS.bold,
  },
  dayNumberOnSolid: {
    color: COLORS.textOnPrimary,
    fontWeight: FONT_WEIGHTS.bold,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xxs,
    minHeight: SPACING.sm,
  },
  dot: {
    width: SPACING.xs + SPACING.xxs,
    height: SPACING.xs + SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
  },
  dotHoliday: {
    backgroundColor: COLORS.primary,
  },
  dotOther: {
    backgroundColor: COLORS.accent,
  },
  dotOnSolid: {
    backgroundColor: COLORS.textOnPrimary,
  },
  adDayText: {
    ...TYPOGRAPHY.caption,
    alignSelf: 'flex-end',
  },
  adDayDefault: {
    color: COLORS.textSecondary,
  },
  adDayOnSolid: {
    color: COLORS.textOnPrimary,
  },
  selectedStripWrap: {
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.md,
  },
  selectedHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  selectedDateCol: {
    flex: 1,
    minWidth: 0,
  },
  selectedBsTitle: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.primaryDark,
  },
  selectedAdSubtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: SPACING.xxs,
  },
  todayBadge: {
    backgroundColor: COLORS.statusTodayBg,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  todayBadgeText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.statusTodayText,
  },
  selectedEmptyText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
  },
  selectedFestList: {
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  selectedFestRow: {
    minHeight: TOUCH_TARGET.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  selectedFestName: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.bodyLarge,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textPrimary,
  },
  monthSectionHeaderWrap: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.xs,
  },
  controlPressed: {
    opacity: OPACITY.pressed,
  },
});
