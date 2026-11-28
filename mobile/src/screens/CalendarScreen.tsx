import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BORDER_RADIUS, COLORS, FONT_SIZES, SHADOWS, SPACING } from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { getCalendarFestivals } from '../services/festivalService';
import { FestivalSummary } from '../types/api';
import { formatDaysUntilLabel, getDayFromIsoDate } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_NE = [
  'जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन',
  'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर',
];

export default function CalendarScreen({ navigation }: any) {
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

  const months = language === 'ne' ? MONTHS_NE : MONTHS_EN;
  const getName = (f: FestivalSummary) => (language === 'ne' ? f.name_ne : f.name_en);
  const getBsDate = (f: FestivalSummary) => (language === 'ne' ? f.date_bs.ne : f.date_bs.en);

  const renderHeader = () => (
    <View style={styles.headerBlock}>
      <Text style={styles.title}>{t.tabs.calendar}</Text>

      <View style={styles.selectorsRow}>
        {/* Year selector */}
        <View style={styles.selectorPill}>
          <TouchableOpacity onPress={() => setSelectedYear((y) => y - 1)}>
            <Text style={styles.arrow}>◀</Text>
          </TouchableOpacity>
          <Text style={styles.selectorText}>{selectedYear}</Text>
          <TouchableOpacity onPress={() => setSelectedYear((y) => y + 1)}>
            <Text style={styles.arrow}>▶</Text>
          </TouchableOpacity>
        </View>

        {/* Month selector */}
        <View style={[styles.selectorPill, styles.monthPill]}>
          <TouchableOpacity onPress={handlePrevMonth}>
            <Text style={styles.arrow}>◀</Text>
          </TouchableOpacity>
          <Text style={styles.selectorText} numberOfLines={1}>
            {months[selectedMonth - 1]}
          </Text>
          <TouchableOpacity onPress={handleNextMonth}>
            <Text style={styles.arrow}>▶</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: FestivalSummary }) => {
    const statusLabel = formatDaysUntilLabel(item.days_until, t.festivals);
    return (
      <TouchableOpacity
        style={styles.calendarItem}
        onPress={() => navigation.navigate('FestivalDetail', { slug: item.slug })}
      >
        <View style={styles.dateBox}>
          <Text style={styles.dateDay}>{getDayFromIsoDate(item.date_start)}</Text>
        </View>
        <View style={styles.calendarInfo}>
          <Text style={styles.calendarName}>{getName(item)}</Text>
          <Text style={styles.dateLine}>
            {t.festivals.bsDateLabel}: {getBsDate(item)}
          </Text>
          <Text style={styles.dateLine}>
            {t.festivals.adDateLabel}: {item.date_ad}
          </Text>
          <View style={styles.badges}>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>{statusLabel}</Text>
            </View>
            {item.is_national_holiday ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>🏳️ {t.festivals.holiday}</Text>
              </View>
            ) : null}
            {item.is_featured ? (
              <View style={[styles.badge, styles.featuredBadge]}>
                <Text style={[styles.badgeText, styles.featuredBadgeText]}>
                  ⭐ {t.festivals.featured}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.stateText}>{t.common.loading}</Text>
        </View>
      );
    }

    if (errorMessage) {
      return (
        <View style={styles.stateBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadCalendar}>
            <Text style={styles.retryBtnText}>{t.common.retry}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.stateBox}>
        <Text style={styles.emptyEmoji}>📅</Text>
        <Text style={styles.stateText}>{t.festivals.noMonthFestivals}</Text>
      </View>
    );
  };

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.listContent}
      data={loading || errorMessage ? [] : festivals}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderItem}
      ListHeaderComponent={renderHeader}
      ListEmptyComponent={renderEmpty}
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
    paddingBottom: SPACING.xxl,
  },
  headerBlock: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 60,
    paddingBottom: SPACING.md,
  },
  title: {
    fontSize: FONT_SIZES.heading,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  selectorsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  selectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.full,
    ...SHADOWS.sm,
  },
  monthPill: {
    flex: 1,
  },
  arrow: {
    fontSize: 14,
    color: COLORS.primary,
    paddingHorizontal: SPACING.sm,
  },
  selectorText: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginHorizontal: SPACING.xs,
  },
  calendarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.lg,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.md,
    marginBottom: SPACING.sm,
    ...SHADOWS.sm,
  },
  dateBox: {
    width: 48,
    height: 48,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.primaryLight + '20',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dateDay: {
    fontSize: FONT_SIZES.title,
    fontWeight: '800',
    color: COLORS.primary,
  },
  calendarInfo: {
    flex: 1,
    marginLeft: SPACING.md,
  },
  calendarName: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  dateLine: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: SPACING.xs,
    gap: SPACING.xs,
  },
  statusBadge: {
    backgroundColor: '#FFF0ED',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.full,
  },
  statusBadgeText: {
    fontSize: 11,
    color: COLORS.primary,
    fontWeight: '700',
  },
  badge: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.full,
  },
  badgeText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  featuredBadge: {
    backgroundColor: COLORS.accentLight + '40',
  },
  featuredBadgeText: {
    color: COLORS.accent,
  },
  stateBox: {
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xxl,
  },
  emptyEmoji: {
    fontSize: 44,
    marginBottom: SPACING.sm,
  },
  stateText: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textMuted,
    marginTop: SPACING.sm,
    textAlign: 'center',
  },
  errorText: {
    fontSize: FONT_SIZES.body,
    color: COLORS.error,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  retryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
  },
  retryBtnText: {
    color: COLORS.textOnPrimary,
    fontWeight: '700',
    fontSize: FONT_SIZES.body,
  },
});
