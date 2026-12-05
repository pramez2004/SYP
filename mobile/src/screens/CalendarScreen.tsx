import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FestivalListCard } from '../components/festivals/FestivalListCard';
import { FestivalListSkeleton } from '../components/festivals/FestivalSkeletons';
import {
  TraditionFilterButton,
  TraditionFilterValue,
} from '../components/festivals/TraditionFilterBar';
import {
  AppIcon,
  Card,
  EmptyState,
  ErrorState,
  ProfileAvatarButton,
  ScreenHeader,
  SectionHeader,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getCalendarFestivals } from '../services/festivalService';
import { FestivalSummary } from '../types/api';
import {
  BS_MONTH_NAMES_EN,
  BS_MONTH_NAMES_NE,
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

const DAY_MS = 86_400_000;
const BS_YEAR_LIST = Array.from(
  { length: MAX_BS_YEAR - MIN_BS_YEAR + 1 },
  (_, idx) => MIN_BS_YEAR + idx,
);
const BS_MONTH_ROWS = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
  [10, 11, 12],
] as const;

interface DayFestivalBucket {
  list: FestivalSummary[];
  hasHoliday: boolean;
  hasOther: boolean;
}

function parseIsoUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatIsoUtcMs(utcMs: number): string {
  const d = new Date(utcMs);
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${d.getUTCFullYear()}-${m < 10 ? `0${m}` : m}-${day < 10 ? `0${day}` : day}`;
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

function buildAdMonthCacheKey(
  adYear: number,
  adMonth: number,
  tradition?: string,
): string {
  return `${adYear}-${adMonth}-${tradition || 'all'}`;
}

function mergeAndSortFestivals(
  batches: FestivalSummary[][],
  firstAdIso: string,
  lastAdIso: string,
): FestivalSummary[] {
  const deduped = new Map<number, FestivalSummary>();
  for (const batch of batches) {
    for (const item of batch) {
      if (festivalOverlapsRange(item, firstAdIso, lastAdIso)) {
        deduped.set(item.id, item);
      }
    }
  }
  return Array.from(deduped.values()).sort((a, b) =>
    a.date_start.localeCompare(b.date_start),
  );
}

type CalendarStyles = ReturnType<typeof createStyles>;

interface CalendarDayCellProps {
  bsYear: number;
  bsMonth: number;
  adDate: string;
  bsDay: number;
  adDay: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  isSaturday: boolean;
  hasHoliday: boolean;
  hasOtherFestival: boolean;
  language: string;
  styles: CalendarStyles;
  onPressDay: (
    adDate: string,
    bsYear: number,
    bsMonth: number,
    isCurrentMonth: boolean,
  ) => void;
}

const CalendarDayCell = React.memo(function CalendarDayCell({
  bsYear,
  bsMonth,
  adDate,
  bsDay,
  adDay,
  isCurrentMonth,
  isToday,
  isSelected,
  isSaturday,
  hasHoliday,
  hasOtherFestival,
  language,
  styles,
  onPressDay,
}: CalendarDayCellProps) {
  const isOutOfRange = bsYear < MIN_BS_YEAR || bsYear > MAX_BS_YEAR;
  const bsDayText = language === 'ne' ? toNepaliDigits(bsDay) : String(bsDay);
  const isSelectedPrimary = isSelected && isToday;
  const isSelectedSecondary = isSelected && !isToday;

  const bsTextStyle = isSelectedPrimary
    ? styles.dayNumberOnSolid
    : isSelectedSecondary
      ? styles.dayNumberOnSecondary
      : !isCurrentMonth
        ? styles.dayNumberAdjacent
        : isSaturday
          ? styles.saturdayText
          : isToday
            ? styles.todayDayText
            : styles.dayNumberDefault;

  const adTextStyle = isSelectedPrimary
    ? styles.adDayOnSolid
    : isSelectedSecondary
      ? styles.adDayOnSecondary
      : !isCurrentMonth
        ? styles.dayNumberAdjacent
        : styles.adDayDefault;

  const dotSelectedStyle = isSelectedPrimary
    ? styles.dotOnSolid
    : isSelectedSecondary
      ? styles.dotOnSecondary
      : undefined;

  return (
    <Pressable
      disabled={isOutOfRange}
      onPress={() => onPressDay(adDate, bsYear, bsMonth, isCurrentMonth)}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected, disabled: isOutOfRange }}
      accessibilityLabel={`${formatBsDateDisplay(bsYear, bsMonth, bsDay, language)}, ${adDate}`}
      style={({ pressed }) => [
        styles.dayCell,
        !isCurrentMonth && !isSelected && styles.dayCellAdjacent,
        isToday && !isSelected && styles.dayCellToday,
        isSelected && (isToday ? styles.dayCellSelectedToday : styles.dayCellSelected),
        pressed && !isOutOfRange && styles.controlPressed,
      ]}
    >
      <Text maxFontSizeMultiplier={1.25} style={[styles.bsDayText, bsTextStyle]}>
        {bsDayText}
      </Text>

      <View style={styles.dotsRow}>
        {hasHoliday ? (
          <View
            style={[
              styles.dot,
              dotSelectedStyle ??
                (!isCurrentMonth ? styles.dotAdjacent : styles.dotHoliday),
            ]}
          />
        ) : null}
        {hasOtherFestival ? (
          <View
            style={[
              styles.dot,
              dotSelectedStyle ??
                (!isCurrentMonth ? styles.dotAdjacent : styles.dotOther),
            ]}
          />
        ) : null}
      </View>

      <Text maxFontSizeMultiplier={1.2} style={[styles.adDayText, adTextStyle]}>
        {adDay}
      </Text>
    </Pressable>
  );
});

export default function CalendarScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const initialTodayBs = useMemo(() => getKathmanduTodayBs(), []);
  const [bsYear, setBsYear] = useState(initialTodayBs.year);
  const [bsMonth, setBsMonth] = useState(initialTodayBs.month);
  const [selectedAdDate, setSelectedAdDate] = useState<string>(() => {
    const firstGrid = getBsMonthGrid(initialTodayBs.year, initialTodayBs.month);
    const todayCell = firstGrid.cells.find((c) => c.isCurrentMonth && c.isToday);
    const firstActiveCell = firstGrid.cells.find((c) => c.isCurrentMonth);
    return todayCell?.adDate || firstActiveCell?.adDate || firstGrid.firstAdIso;
  });

  const [selectedTradition, setSelectedTradition] =
    useState<TraditionFilterValue>('all');
  const [festivals, setFestivals] = useState<FestivalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerYear, setPickerYear] = useState(initialTodayBs.year);

  const responseCacheRef = useRef<Map<string, FestivalSummary[]>>(new Map());
  const requestIdRef = useRef(0);

  const monthGrid = useMemo(
    () => getBsMonthGrid(bsYear, bsMonth),
    [bsYear, bsMonth],
  );

  const prefetchAdjacentMonths = useCallback(
    (anchorYear: number, anchorMonth: number, traditionParam?: string) => {
      const targets: Array<{ year: number; month: number }> = [];
      if (anchorYear > MIN_BS_YEAR || anchorMonth > 1) {
        targets.push(
          anchorMonth === 1
            ? { year: anchorYear - 1, month: 12 }
            : { year: anchorYear, month: anchorMonth - 1 },
        );
      }
      if (anchorYear < MAX_BS_YEAR || anchorMonth < 12) {
        targets.push(
          anchorMonth === 12
            ? { year: anchorYear + 1, month: 1 }
            : { year: anchorYear, month: anchorMonth + 1 },
        );
      }

      for (const target of targets) {
        const adjGrid = getBsMonthGrid(target.year, target.month);
        for (const { year, month } of adjGrid.spanningAdMonths) {
          const cacheKey = buildAdMonthCacheKey(year, month, traditionParam);
          if (responseCacheRef.current.has(cacheKey)) {
            continue;
          }
          void getCalendarFestivals(year, month, traditionParam)
            .then((batch) => {
              responseCacheRef.current.set(cacheKey, batch);
            })
            .catch(() => {
              // Silent background prefetch failure does not affect active month UI
            });
        }
      }
    },
    [],
  );

  const loadCalendar = useCallback(
    async (bypassCache = false) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      setErrorMessage('');

      const traditionParam =
        selectedTradition === 'all' ? undefined : selectedTradition;
      const cache = responseCacheRef.current;

      const allCached =
        !bypassCache &&
        monthGrid.spanningAdMonths.every(({ year, month }) =>
          cache.has(buildAdMonthCacheKey(year, month, traditionParam)),
        );

      if (allCached) {
        const cachedBatches = monthGrid.spanningAdMonths.map(
          ({ year, month }) =>
            cache.get(buildAdMonthCacheKey(year, month, traditionParam)) || [],
        );
        setFestivals(
          mergeAndSortFestivals(
            cachedBatches,
            monthGrid.firstAdIso,
            monthGrid.lastAdIso,
          ),
        );
        setLoading(false);
        setRefreshing(false);
        prefetchAdjacentMonths(bsYear, bsMonth, traditionParam);
        return;
      }

      if (!bypassCache) {
        setLoading(true);
      }

      try {
        const responses = await Promise.all(
          monthGrid.spanningAdMonths.map(async ({ year, month }) => {
            const key = buildAdMonthCacheKey(year, month, traditionParam);
            if (!bypassCache && cache.has(key)) {
              return cache.get(key)!;
            }
            const batch = await getCalendarFestivals(year, month, traditionParam);
            cache.set(key, batch);
            return batch;
          }),
        );

        if (requestIdRef.current !== requestId) {
          return;
        }

        setFestivals(
          mergeAndSortFestivals(
            responses,
            monthGrid.firstAdIso,
            monthGrid.lastAdIso,
          ),
        );
        prefetchAdjacentMonths(bsYear, bsMonth, traditionParam);
      } catch (error) {
        if (requestIdRef.current !== requestId) {
          return;
        }
        setFestivals([]);
        setErrorMessage(
          extractReadableError(error, t.common.loadFailed, t.common.networkError),
        );
      } finally {
        if (requestIdRef.current === requestId) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      bsMonth,
      bsYear,
      monthGrid.firstAdIso,
      monthGrid.lastAdIso,
      monthGrid.spanningAdMonths,
      prefetchAdjacentMonths,
      selectedTradition,
      t.common.loadFailed,
      t.common.networkError,
    ],
  );

  useEffect(() => {
    void loadCalendar(false);
  }, [loadCalendar]);

  const onRefresh = useCallback(() => {
    responseCacheRef.current.clear();
    setRefreshing(true);
    void loadCalendar(true);
  }, [loadCalendar]);

  const selectMonthAndDefaultDay = useCallback(
    (nextYear: number, nextMonth: number, explicitAdDate?: string) => {
      setBsYear(nextYear);
      setBsMonth(nextMonth);
      if (explicitAdDate) {
        setSelectedAdDate(explicitAdDate);
        return;
      }
      const nextGrid = getBsMonthGrid(nextYear, nextMonth);
      const todayCell = nextGrid.cells.find((c) => c.isCurrentMonth && c.isToday);
      const firstActiveCell = nextGrid.cells.find((c) => c.isCurrentMonth);
      setSelectedAdDate(
        todayCell?.adDate || firstActiveCell?.adDate || nextGrid.firstAdIso,
      );
    },
    [],
  );

  const handlePressDay = useCallback(
    (
      adDate: string,
      cellBsYear: number,
      cellBsMonth: number,
      isCurrentMonth: boolean,
    ) => {
      if (isCurrentMonth) {
        setSelectedAdDate(adDate);
        return;
      }
      if (cellBsYear >= MIN_BS_YEAR && cellBsYear <= MAX_BS_YEAR) {
        selectMonthAndDefaultDay(cellBsYear, cellBsMonth, adDate);
      }
    },
    [selectMonthAndDefaultDay],
  );

  const canGoPrev = bsYear > MIN_BS_YEAR || bsMonth > 1;
  const canGoNext = bsYear < MAX_BS_YEAR || bsMonth < 12;

  const handlePrevMonth = useCallback(() => {
    if (!canGoPrev) return;
    if (bsMonth === 1) {
      selectMonthAndDefaultDay(bsYear - 1, 12);
    } else {
      selectMonthAndDefaultDay(bsYear, bsMonth - 1);
    }
  }, [bsMonth, bsYear, canGoPrev, selectMonthAndDefaultDay]);

  const handleNextMonth = useCallback(() => {
    if (!canGoNext) return;
    if (bsMonth === 12) {
      selectMonthAndDefaultDay(bsYear + 1, 1);
    } else {
      selectMonthAndDefaultDay(bsYear, bsMonth + 1);
    }
  }, [bsMonth, bsYear, canGoNext, selectMonthAndDefaultDay]);

  const handleJumpToday = useCallback(() => {
    const todayBs = getKathmanduTodayBs();
    selectMonthAndDefaultDay(todayBs.year, todayBs.month);
  }, [selectMonthAndDefaultDay]);

  const openMonthYearPicker = useCallback(() => {
    setPickerYear(bsYear);
    setPickerVisible(true);
  }, [bsYear]);

  const closeMonthYearPicker = useCallback(() => {
    setPickerVisible(false);
  }, []);

  const weekRows = useMemo(() => {
    const rows: BsGridCell[][] = [];
    for (let i = 0; i < monthGrid.cells.length; i += 7) {
      rows.push(monthGrid.cells.slice(i, i + 7));
    }
    return rows;
  }, [monthGrid.cells]);

  // O(1) festival indexing per AD date once per data load
  const festivalMapByAdDate = useMemo(() => {
    const map = new Map<string, DayFestivalBucket>();
    if (festivals.length === 0) {
      return map;
    }

    const rangeStartMs = parseIsoUtcMs(monthGrid.firstAdIso);
    const rangeEndMs = parseIsoUtcMs(monthGrid.lastAdIso);

    for (const festival of festivals) {
      const startIso = festival.date_start;
      const endIso = festival.date_end || startIso;
      const clampedStartMs = Math.max(parseIsoUtcMs(startIso), rangeStartMs);
      const clampedEndMs = Math.min(parseIsoUtcMs(endIso), rangeEndMs);

      for (let cursor = clampedStartMs; cursor <= clampedEndMs; cursor += DAY_MS) {
        const iso = formatIsoUtcMs(cursor);
        const existing = map.get(iso);
        if (existing) {
          existing.list.push(festival);
          if (festival.is_national_holiday) {
            existing.hasHoliday = true;
          } else {
            existing.hasOther = true;
          }
        } else {
          map.set(iso, {
            list: [festival],
            hasHoliday: festival.is_national_holiday,
            hasOther: !festival.is_national_holiday,
          });
        }
      }
    }

    return map;
  }, [festivals, monthGrid.firstAdIso, monthGrid.lastAdIso]);

  const selectedCell = useMemo(() => {
    const found = monthGrid.cells.find((c) => c.adDate === selectedAdDate);
    if (found) return found;
    return (
      monthGrid.cells.find((c) => c.isCurrentMonth) || monthGrid.cells[0] || null
    );
  }, [monthGrid.cells, selectedAdDate]);

  const selectedDayFestivals = useMemo(() => {
    if (!selectedCell) return [];
    return festivalMapByAdDate.get(selectedCell.adDate)?.list || [];
  }, [festivalMapByAdDate, selectedCell]);

  const currentMonthFestivals = useMemo(() => {
    const firstActive = monthGrid.cells.find((c) => c.isCurrentMonth);
    const lastActive = [...monthGrid.cells]
      .reverse()
      .find((c) => c.isCurrentMonth);
    if (!firstActive || !lastActive) return festivals;
    return festivals.filter((item) =>
      festivalOverlapsRange(item, firstActive.adDate, lastActive.adDate),
    );
  }, [festivals, monthGrid.cells]);

  const activeMonthTitle =
    language === 'ne'
      ? `${toNepaliDigits(bsYear)} ${getBsMonthName(bsMonth, 'ne')}`
      : `${bsYear} ${getBsMonthName(bsMonth, 'en')}`;

  const weekdays = language === 'ne' ? WEEKDAYS_SHORT_NE : WEEKDAYS_SHORT_EN;
  const localizedMonthNames =
    language === 'ne' ? BS_MONTH_NAMES_NE : BS_MONTH_NAMES_EN;

  const listHeader = useMemo(
    () => (
      <View>
        <ScreenHeader
          title={t.tabs.calendar}
          rightAccessory={
            <View style={styles.headerActions}>
              <TraditionFilterButton
                selected={selectedTradition}
                onSelect={setSelectedTradition}
              />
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
                  color={activeOnLightTint}
                />
                <Text style={styles.todayBtnText}>{t.festivals.jumpToday}</Text>
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate('GlobalSearch')}
                accessibilityRole="button"
                accessibilityLabel={t.search.buttonLabel}
                style={({ pressed }) => [
                  styles.searchCircleBtn,
                  pressed && styles.controlPressed,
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

        {/* Month & Year Bar (tappable center opens quick Month/Year Picker) */}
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
                  color={canGoPrev ? colors.primary : colors.textMuted}
                />
              </Pressable>

              <Pressable
                onPress={openMonthYearPicker}
                accessibilityRole="button"
                accessibilityLabel={t.festivals.selectMonthYear}
                style={({ pressed }) => [
                  styles.monthCenterPressable,
                  pressed && styles.controlPressed,
                ]}
              >
                <View style={styles.monthTitleRow}>
                  <Text numberOfLines={1} style={styles.bsMonthTitle}>
                    {activeMonthTitle}
                  </Text>
                  <AppIcon
                    name="chevron-down"
                    size={ICON_SIZES.sm}
                    color={colors.primary}
                  />
                </View>
                <Text numberOfLines={1} style={styles.adSpanSubtitle}>
                  {monthGrid.spanningAdTitle}
                </Text>
              </Pressable>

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
                  color={canGoNext ? colors.primary : colors.textMuted}
                />
              </Pressable>
            </View>
          </Card>
        </View>

        {/* 7-Column BS Monthly Grid */}
        <View style={styles.gridWrap}>
          <Card variant="default" padding="sm">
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

            {weekRows.map((row, rowIdx) => (
              <View key={`wk-${rowIdx}`} style={styles.weekRow}>
                {row.map((cell) => {
                  const cellFest = festivalMapByAdDate.get(cell.adDate);
                  return (
                    <CalendarDayCell
                      key={cell.adDate}
                      bsYear={cell.bsYear}
                      bsMonth={cell.bsMonth}
                      adDate={cell.adDate}
                      bsDay={cell.bsDay}
                      adDay={cell.adDay}
                      isCurrentMonth={cell.isCurrentMonth}
                      isToday={cell.isToday}
                      isSelected={cell.adDate === selectedCell?.adDate}
                      isSaturday={cell.isSaturday}
                      hasHoliday={Boolean(cellFest?.hasHoliday)}
                      hasOtherFestival={Boolean(cellFest?.hasOther)}
                      language={language}
                      styles={styles}
                      onPressDay={handlePressDay}
                    />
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
                    {getWeekdayName(selectedCell.weekday, language)} ·{' '}
                    {selectedCell.adDate}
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
                    const festName =
                      language === 'ne' ? fest.name_ne : fest.name_en;
                    return (
                      <Pressable
                        key={`sel-fest-${fest.id}`}
                        onPress={() =>
                          navigation.navigate('FestivalDetail', {
                            slug: fest.slug,
                          })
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
                          color={isDark ? colors.primary : colors.primaryDark}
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
                color={colors.secondary}
              />
            }
          />
        </View>
      </View>
    ),
    [
      activeMonthTitle,
      activeOnLightTint,
      canGoNext,
      canGoPrev,
      colors.primary,
      colors.secondary,
      colors.textMuted,
      festivalMapByAdDate,
      handleJumpToday,
      handleNextMonth,
      handlePressDay,
      handlePrevMonth,
      isDark,
      language,
      monthGrid.spanningAdTitle,
      navigation,
      openMonthYearPicker,
      selectedCell,
      selectedDayFestivals,
      selectedTradition,
      styles,
      t.festivals.festivalsThisMonth,
      t.festivals.jumpToday,
      t.festivals.nextMonth,
      t.festivals.previousMonth,
      t.festivals.selectMonthYear,
      t.festivals.selectedDayEmpty,
      t.festivals.todayBadge,
      t.tabs.calendar,
      weekRows,
      weekdays,
    ],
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

  const renderEmpty = useCallback(() => {
    if (loading) {
      return <FestivalListSkeleton count={3} />;
    }

    if (errorMessage) {
      return (
        <ErrorState
          message={errorMessage}
          retryLabel={t.common.retry}
          onRetry={() => void loadCalendar(false)}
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
  }, [
    errorMessage,
    loadCalendar,
    loading,
    refreshing,
    t.common.retry,
    t.festivals.noBsMonthFestivals,
  ]);

  const pickerYearDisplay =
    language === 'ne' ? toNepaliDigits(pickerYear) : String(pickerYear);

  return (
    <View style={styles.container}>
      <FlatList
        style={styles.container}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.lg },
        ]}
        data={loading || errorMessage ? [] : currentMonthFestivals}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={renderEmpty}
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

      {/* Quick BS Month & Year Picker Modal */}
      <Modal
        visible={pickerVisible}
        transparent
        animationType="fade"
        onRequestClose={closeMonthYearPicker}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeMonthYearPicker}
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
          />

          <View style={styles.modalCardWrap}>
            <Card variant="elevated" padding="md" style={styles.modalCard}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>
                  {t.festivals.selectMonthYear}
                </Text>
                <Pressable
                  onPress={closeMonthYearPicker}
                  accessibilityRole="button"
                  accessibilityLabel={t.common.close}
                  style={({ pressed }) => [
                    styles.navBtn,
                    pressed && styles.controlPressed,
                  ]}
                >
                  <AppIcon
                    name="close"
                    size={ICON_SIZES.md}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>

              {/* Year Stepper Row */}
              <View style={styles.yearStepperRow}>
                <Pressable
                  onPress={() =>
                    setPickerYear((prev) => Math.max(MIN_BS_YEAR, prev - 1))
                  }
                  disabled={pickerYear <= MIN_BS_YEAR}
                  accessibilityRole="button"
                  accessibilityLabel={t.festivals.previousYear}
                  style={({ pressed }) => [
                    styles.navBtn,
                    pickerYear <= MIN_BS_YEAR && styles.navBtnDisabled,
                    pressed && pickerYear > MIN_BS_YEAR && styles.controlPressed,
                  ]}
                >
                  <AppIcon
                    name="chevron-left"
                    size={ICON_SIZES.md}
                    color={
                      pickerYear > MIN_BS_YEAR
                        ? colors.primary
                        : colors.textMuted
                    }
                  />
                </Pressable>

                <Text style={styles.pickerYearLabel}>
                  {pickerYearDisplay} {t.festivals.bsDateLabel}
                </Text>

                <Pressable
                  onPress={() =>
                    setPickerYear((prev) => Math.min(MAX_BS_YEAR, prev + 1))
                  }
                  disabled={pickerYear >= MAX_BS_YEAR}
                  accessibilityRole="button"
                  accessibilityLabel={t.festivals.nextYear}
                  style={({ pressed }) => [
                    styles.navBtn,
                    pickerYear >= MAX_BS_YEAR && styles.navBtnDisabled,
                    pressed && pickerYear < MAX_BS_YEAR && styles.controlPressed,
                  ]}
                >
                  <AppIcon
                    name="chevron-right"
                    size={ICON_SIZES.md}
                    color={
                      pickerYear < MAX_BS_YEAR
                        ? colors.primary
                        : colors.textMuted
                    }
                  />
                </Pressable>
              </View>

              {/* Horizontal Year Selector Pills (2075-2090 BS) */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.yearPillsContent}
                style={styles.yearPillsScroll}
              >
                {BS_YEAR_LIST.map((yr) => {
                  const isActiveYear = yr === pickerYear;
                  return (
                    <Pressable
                      key={`picker-yr-${yr}`}
                      onPress={() => setPickerYear(yr)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActiveYear }}
                      style={({ pressed }) => [
                        styles.yearPill,
                        isActiveYear && styles.yearPillActive,
                        pressed && styles.controlPressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.yearPillText,
                          isActiveYear && styles.yearPillTextActive,
                        ]}
                      >
                        {language === 'ne' ? toNepaliDigits(yr) : String(yr)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* 3x4 Grid of 12 BS Months */}
              <View style={styles.monthGridWrap}>
                {BS_MONTH_ROWS.map((monthRow, rowIdx) => (
                  <View key={`m-row-${rowIdx}`} style={styles.monthPickerRow}>
                    {monthRow.map((monthNumber) => {
                      const isActiveMonth =
                        pickerYear === bsYear && monthNumber === bsMonth;
                      const monthLabel = localizedMonthNames[monthNumber - 1];
                      return (
                        <Pressable
                          key={`picker-m-${monthNumber}`}
                          onPress={() => {
                            selectMonthAndDefaultDay(pickerYear, monthNumber);
                            closeMonthYearPicker();
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isActiveMonth }}
                          accessibilityLabel={`${pickerYearDisplay} ${monthLabel}`}
                          style={({ pressed }) => [
                            styles.monthPickerCell,
                            isActiveMonth && styles.monthPickerCellActive,
                            pressed && styles.controlPressed,
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            maxFontSizeMultiplier={1.2}
                            style={[
                              styles.monthPickerCellText,
                              isActiveMonth && styles.monthPickerCellTextActive,
                            ]}
                          >
                            {monthLabel}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </Card>
          </View>
        </View>
      </Modal>
    </View>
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
    listContent: {
      flexGrow: 1,
    },
    todayBtn: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
    },
    todayBtnText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    headerActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: SPACING.xs,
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
    monthBarWrap: {
      paddingHorizontal: SPACING.md,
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
    monthCenterPressable: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xs,
      borderRadius: BORDER_RADIUS.md,
    },
    monthTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
    },
    bsMonthTitle: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    adSpanSubtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    gridWrap: {
      paddingHorizontal: SPACING.md,
      marginBottom: SPACING.md,
    },
    weekdayRow: {
      flexDirection: 'row',
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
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
      color: colors.textSecondary,
    },
    saturdayText: {
      color: isDark ? colors.errorDark : colors.error,
    },
    weekRow: {
      flexDirection: 'row',
      gap: SPACING.xxs,
      marginBottom: SPACING.xxs,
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
    dayCellAdjacent: {
      opacity: OPACITY.disabled,
    },
    dayCellToday: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
    },
    dayCellSelected: {
      backgroundColor: colors.secondary,
    },
    dayCellSelectedToday: {
      backgroundColor: solidPrimaryBg,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: isDark ? colors.border : colors.primaryDark,
    },
    bsDayText: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    dayNumberDefault: {
      color: colors.textPrimary,
    },
    dayNumberAdjacent: {
      color: colors.textMuted,
    },
    todayDayText: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    dayNumberOnSolid: {
      color: colors.textOnPrimary,
      fontWeight: FONT_WEIGHTS.bold,
    },
    dayNumberOnSecondary: {
      color: colors.textOnSecondary,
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
      backgroundColor: colors.primary,
    },
    dotOther: {
      backgroundColor: colors.accent,
    },
    dotAdjacent: {
      backgroundColor: colors.textMuted,
    },
    dotOnSolid: {
      backgroundColor: colors.textOnPrimary,
    },
    dotOnSecondary: {
      backgroundColor: colors.textOnSecondary,
    },
    adDayText: {
      ...TYPOGRAPHY.caption,
      alignSelf: 'flex-end',
    },
    adDayDefault: {
      color: colors.textSecondary,
    },
    adDayOnSolid: {
      color: colors.textOnPrimary,
    },
    adDayOnSecondary: {
      color: colors.textOnSecondary,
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
      color: isDark ? colors.primary : colors.primaryDark,
    },
    selectedAdSubtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    todayBadge: {
      backgroundColor: colors.statusTodayBg,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    todayBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.statusTodayText,
    },
    selectedEmptyText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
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
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    selectedFestName: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    monthSectionHeaderWrap: {
      paddingHorizontal: SPACING.lg,
      marginBottom: SPACING.xs,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'center',
      alignItems: 'center',
      padding: SPACING.md,
    },
    modalCardWrap: {
      width: '100%',
      maxWidth: COMPONENT_SIZES.authCardMaxWidth,
    },
    modalCard: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      ...SHADOWS.lg,
    },
    modalHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    modalTitle: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.primary : colors.primaryDark,
    },
    yearStepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.background,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.xs,
      marginBottom: SPACING.sm,
    },
    pickerYearLabel: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    yearPillsScroll: {
      marginBottom: SPACING.md,
    },
    yearPillsContent: {
      gap: SPACING.xs,
    },
    yearPill: {
      minHeight: TOUCH_TARGET.min,
      minWidth: TOUCH_TARGET.min,
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    yearPillActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
    },
    yearPillText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    yearPillTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    monthGridWrap: {
      gap: SPACING.xs,
    },
    monthPickerRow: {
      flexDirection: 'row',
      gap: SPACING.xs,
    },
    monthPickerCell: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xs,
    },
    monthPickerCellActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
    },
    monthPickerCellText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    monthPickerCellTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    controlPressed: {
      opacity: OPACITY.pressed,
    },
  });
}
