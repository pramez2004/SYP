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
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getTodayFestivals, getUpcomingFestivals } from '../services/festivalService';
import { FestivalSummary } from '../types/api';
import { formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

export default function HomeScreen({ navigation }: any) {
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

  const renderHeader = () => (
    <View>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.greeting}>
            {t.festivals.greeting}{displayName ? `, ${displayName}` : ''}
          </Text>
          <Text style={styles.appName}>{t.app.name}</Text>
          <Text style={styles.tagline}>{t.app.tagline}</Text>
        </View>
        <TouchableOpacity style={styles.langButton} onPress={toggleLanguage}>
          <Text style={styles.langButtonText}>{language === 'en' ? 'ने' : 'EN'}</Text>
        </TouchableOpacity>
      </View>

      {todayFestival ? (
        <TouchableOpacity
          style={styles.todayBanner}
          onPress={() => navigation.navigate('FestivalDetail', { slug: todayFestival.slug })}
        >
          <View style={styles.todayBadge}>
            <Text style={styles.todayBadgeText}>{t.festivals.today}</Text>
          </View>
          <Text style={styles.todayName}>{getFestivalName(todayFestival)}</Text>
          <Text style={styles.todayDate}>
            {getBsDate(todayFestival)} · {todayFestival.date_ad}
          </Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t.common.quickAccess}</Text>
        <View style={styles.quickActions}>
          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('CalendarTab')}
          >
            <Text style={styles.quickActionEmoji}>📅</Text>
            <Text style={styles.quickActionText}>{t.tabs.calendar}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickAction}
            onPress={() => navigation.navigate('ProfileTab')}
          >
            <Text style={styles.quickActionEmoji}>👤</Text>
            <Text style={styles.quickActionText}>{t.tabs.profile}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>{t.festivals.upcoming}</Text>
      </View>
    </View>
  );

  const renderFestivalItem = ({ item }: { item: FestivalSummary }) => {
    const statusText = formatDaysUntilLabel(item.days_until, t.festivals);
    return (
      <TouchableOpacity
        style={styles.festivalCard}
        onPress={() => navigation.navigate('FestivalDetail', { slug: item.slug })}
      >
        <View style={styles.festivalIcon}>
          <Text style={styles.festivalEmoji}>{item.is_national_holiday ? '🏳️' : '🪔'}</Text>
        </View>
        <View style={styles.festivalInfo}>
          <Text style={styles.festivalName}>{getFestivalName(item)}</Text>
          <Text style={styles.festivalDate}>
            {t.festivals.bsDateLabel}: {getBsDate(item)}
          </Text>
          <Text style={styles.festivalDate}>
            {t.festivals.adDateLabel}: {item.date_ad}
          </Text>
        </View>
        <View style={styles.daysBadge}>
          <Text style={styles.daysBadgeText}>{statusText}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmptyOrError = () => {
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
          <TouchableOpacity style={styles.retryBtn} onPress={loadData}>
            <Text style={styles.retryBtnText}>{t.common.retry}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.stateBox}>
        <Text style={styles.emptyEmoji}>🎪</Text>
        <Text style={styles.stateText}>{t.festivals.noUpcoming}</Text>
      </View>
    );
  };

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.listContent}
      data={errorMessage ? [] : upcomingFestivals}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderFestivalItem}
      ListHeaderComponent={renderHeader}
      ListEmptyComponent={renderEmptyOrError}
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: 60,
    paddingBottom: SPACING.md,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  greeting: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  appName: {
    fontSize: FONT_SIZES.heading,
    fontWeight: '800',
    color: COLORS.primary,
  },
  tagline: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  langButton: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  langButtonText: {
    fontSize: FONT_SIZES.body,
    fontWeight: '700',
    color: COLORS.primary,
  },
  todayBanner: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.lg,
    borderRadius: BORDER_RADIUS.lg,
    backgroundColor: COLORS.primary,
    ...SHADOWS.md,
  },
  todayBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignSelf: 'flex-start',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    marginBottom: SPACING.sm,
  },
  todayBadgeText: {
    color: COLORS.textOnPrimary,
    fontSize: FONT_SIZES.caption,
    fontWeight: '600',
  },
  todayName: {
    color: COLORS.textOnPrimary,
    fontSize: FONT_SIZES.title,
    fontWeight: '800',
  },
  todayDate: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: FONT_SIZES.body,
    marginTop: SPACING.xs,
  },
  section: {
    marginTop: SPACING.lg,
    paddingHorizontal: SPACING.lg,
  },
  sectionHeaderRow: {
    marginTop: SPACING.lg,
    paddingHorizontal: SPACING.lg,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.subtitle,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  festivalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.lg,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.md,
    marginBottom: SPACING.sm,
    ...SHADOWS.sm,
  },
  festivalIcon: {
    width: 48,
    height: 48,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  festivalEmoji: {
    fontSize: 24,
  },
  festivalInfo: {
    flex: 1,
    marginLeft: SPACING.md,
    marginRight: SPACING.sm,
  },
  festivalName: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  festivalDate: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  daysBadge: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.md,
  },
  daysBadgeText: {
    fontSize: FONT_SIZES.caption,
    fontWeight: '700',
    color: COLORS.primary,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quickAction: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.md,
    marginHorizontal: SPACING.xs,
    ...SHADOWS.sm,
  },
  quickActionEmoji: {
    fontSize: 28,
    marginBottom: SPACING.sm,
  },
  quickActionText: {
    fontSize: FONT_SIZES.caption,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  stateBox: {
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xl,
  },
  emptyEmoji: {
    fontSize: 48,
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
