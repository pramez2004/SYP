import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BORDER_RADIUS, COLORS, FONT_SIZES, SHADOWS, SPACING } from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import {
  getFestivalChecklist,
  getFestivalDetail,
  getFestivalRituals,
} from '../services/festivalService';
import { FestivalChecklistResponse, FestivalDetail, PujaItem, RitualStep } from '../types/api';
import { formatDaysUntilLabel } from '../utils/dateUtils';
import { extractReadableError } from '../utils/errorMessages';

const CHECKLIST_STORAGE_PREFIX = 'festival_checklist_ticks_';

export default function FestivalDetailScreen({ route }: any) {
  const { slug } = route.params;
  const { t, language } = useLanguage();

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

  const storageKey = `${CHECKLIST_STORAGE_PREFIX}${slug}`;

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

  const onRefresh = () => {
    setRefreshing(true);
    loadDetail();
  };

  const toggleChecklistItem = (itemId: number) => {
    setCheckedIds((prev) => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {
        // Ignore storage write error
      });
      return next;
    });
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>{t.common.loading}</Text>
      </View>
    );
  }

  if (errorMessage || !festival) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>{errorMessage || t.common.loadFailed}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={loadDetail}>
          <Text style={styles.retryBtnText}>{t.common.retry}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const name = language === 'ne' ? festival.name_ne : festival.name_en;
  const description = language === 'ne' ? festival.description_ne : festival.description_en;
  const significance = language === 'ne' ? festival.significance_ne : festival.significance_en;
  const bsDate = language === 'ne' ? festival.date_bs.ne : festival.date_bs.en;
  const statusLabel = formatDaysUntilLabel(festival.days_until, t.festivals);

  const allItems = [...checklist.essential, ...checklist.optional];
  const completedCount = allItems.filter((item) => checkedIds[item.id]).length;
  const progressText = t.festivals.checklistProgress
    .replace('{done}', String(completedCount))
    .replace('{total}', String(allItems.length));

  const renderChecklistRow = (item: PujaItem, isEssential: boolean) => {
    const itemName = language === 'ne' ? item.name_ne : item.name_en;
    const isChecked = !!checkedIds[item.id];
    return (
      <TouchableOpacity
        key={item.id}
        style={styles.checklistItem}
        onPress={() => toggleChecklistItem(item.id)}
        activeOpacity={0.7}
      >
        <View style={[styles.checkbox, isChecked && styles.checkboxChecked]}>
          <Text style={styles.checkboxMark}>{isChecked ? '✓' : ''}</Text>
        </View>
        <View style={styles.checkItemInfo}>
          <View style={styles.checkItemHeader}>
            <Text style={[styles.checkItemName, isChecked && styles.checkItemDone]}>
              {itemName}
            </Text>
            <View style={isEssential ? styles.essentialChip : styles.optionalChip}>
              <Text style={isEssential ? styles.essentialText : styles.optionalText}>
                {isEssential ? t.festivals.essential : t.festivals.optional}
              </Text>
            </View>
          </View>
          {item.quantity ? (
            <Text style={styles.checkItemQty}>
              {t.festivals.quantity}: {item.quantity}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
    >
      {/* Banner / Title Header */}
      <View style={styles.headerCard}>
        <View style={styles.headerTopRow}>
          <Text style={styles.festivalName}>{name}</Text>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipText}>{statusLabel}</Text>
          </View>
        </View>

        <Text style={styles.dateRow}>
          📅 {t.festivals.bsDateLabel}: {bsDate}
        </Text>
        <Text style={styles.adDateRow}>
          🗓️ {t.festivals.adDateLabel}: {festival.date_ad}
        </Text>

        {festival.is_national_holiday ? (
          <View style={styles.holidayChip}>
            <Text style={styles.holidayChipText}>🏳️ {t.festivals.holiday}</Text>
          </View>
        ) : null}

        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>

      {/* Significance Section */}
      {significance ? (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>📖 {t.festivals.significance}</Text>
          <Text style={styles.sectionBody}>{significance}</Text>
        </View>
      ) : null}

      {/* Ritual Steps */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>🙏 {t.festivals.rituals}</Text>
        {rituals.length === 0 ? (
          <Text style={styles.emptySectionText}>{t.festivals.noRituals}</Text>
        ) : (
          rituals.map((step) => {
            const stepTitle = language === 'ne' ? step.title_ne : step.title_en;
            const stepDesc = language === 'ne' ? step.description_ne : step.description_en;
            return (
              <View key={step.id} style={styles.stepItem}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepBadgeText}>{step.order}</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>{stepTitle}</Text>
                  {stepDesc ? <Text style={styles.stepDesc}>{stepDesc}</Text> : null}
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Puja Checklist (Essential & Optional with AsyncStorage ticks) */}
      <View style={styles.sectionCard}>
        <View style={styles.checklistHeaderRow}>
          <Text style={styles.sectionTitle}>🪔 {t.festivals.checklist}</Text>
          {allItems.length > 0 ? (
            <Text style={styles.progressText}>{progressText}</Text>
          ) : null}
        </View>

        {allItems.length === 0 ? (
          <Text style={styles.emptySectionText}>{t.festivals.noChecklist}</Text>
        ) : (
          <>
            {checklist.essential.length > 0 ? (
              <View style={styles.subsectionBlock}>
                <Text style={styles.subsectionTitle}>{t.festivals.essential}</Text>
                {checklist.essential.map((item) => renderChecklistRow(item, true))}
              </View>
            ) : null}

            {checklist.optional.length > 0 ? (
              <View style={styles.subsectionBlock}>
                <Text style={styles.subsectionTitle}>{t.festivals.optional}</Text>
                {checklist.optional.map((item) => renderChecklistRow(item, false))}
              </View>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: SPACING.sm,
    color: COLORS.textMuted,
    fontSize: FONT_SIZES.body,
  },
  errorText: {
    color: COLORS.error,
    fontSize: FONT_SIZES.bodyLarge,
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
  headerCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  festivalName: {
    flex: 1,
    fontSize: FONT_SIZES.heading,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  statusChip: {
    backgroundColor: '#FFF0ED',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
  },
  statusChipText: {
    fontSize: FONT_SIZES.caption,
    fontWeight: '700',
    color: COLORS.primary,
  },
  dateRow: {
    fontSize: FONT_SIZES.body,
    color: COLORS.secondary,
    fontWeight: '600',
    marginTop: SPACING.xs,
  },
  adDateRow: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  holidayChip: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.full,
    marginTop: SPACING.sm,
  },
  holidayChipText: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  description: {
    fontSize: FONT_SIZES.bodyLarge,
    color: COLORS.textPrimary,
    marginTop: SPACING.sm,
    lineHeight: 22,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.subtitle,
    fontWeight: 'bold',
    color: COLORS.secondary,
    marginBottom: SPACING.md,
  },
  sectionBody: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textSecondary,
    lineHeight: 22,
  },
  emptySectionText: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textMuted,
  },
  stepItem: {
    flexDirection: 'row',
    marginBottom: SPACING.md,
    alignItems: 'flex-start',
  },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
    marginTop: 2,
  },
  stepBadgeText: {
    color: COLORS.textOnPrimary,
    fontWeight: 'bold',
    fontSize: FONT_SIZES.caption,
  },
  stepContent: {
    flex: 1,
  },
  stepTitle: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
  },
  stepDesc: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 20,
  },
  checklistHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  progressText: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textSecondary,
    fontWeight: '600',
    marginBottom: SPACING.md,
  },
  subsectionBlock: {
    marginBottom: SPACING.md,
  },
  subsectionTitle: {
    fontSize: FONT_SIZES.body,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  checklistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 2,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
    backgroundColor: COLORS.surfaceElevated,
  },
  checkboxChecked: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  checkboxMark: {
    color: COLORS.textOnPrimary,
    fontWeight: 'bold',
    fontSize: 14,
  },
  checkItemInfo: {
    flex: 1,
  },
  checkItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  checkItemName: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  checkItemDone: {
    textDecorationLine: 'line-through',
    color: COLORS.textMuted,
  },
  essentialChip: {
    backgroundColor: '#FFF0ED',
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.sm,
  },
  essentialText: {
    fontSize: 10,
    color: COLORS.primary,
    fontWeight: '700',
  },
  optionalChip: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.sm,
  },
  optionalText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: '700',
  },
  checkItemQty: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
