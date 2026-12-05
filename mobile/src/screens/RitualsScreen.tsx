import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppIcon,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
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
import { getLifeRituals } from '../services/ritualService';
import { LifeRitualCategory, LifeRitualSummary } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';

type CategoryFilterValue = 'all' | LifeRitualCategory;

const RITUAL_CATEGORIES: CategoryFilterValue[] = [
  'all',
  'sanskar',
  'newar_buddhist',
  'daily_sagun',
  'home_business',
  'deity',
  'ancestor',
  'planetary',
  'havan_yagya',
];

export default function RitualsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [selectedCategory, setSelectedCategory] =
    useState<CategoryFilterValue>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [rituals, setRituals] = useState<LifeRitualSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadRituals = useCallback(async () => {
    setErrorMessage('');
    try {
      const list = await getLifeRituals({
        category: selectedCategory,
        search: searchQuery,
      });
      setRituals(list);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    searchQuery,
    selectedCategory,
    t.common.loadFailed,
    t.common.networkError,
  ]);

  useEffect(() => {
    loadRituals();
  }, [loadRituals]);

  const onRefresh = () => {
    setRefreshing(true);
    loadRituals();
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategory !== 'all',
  );

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
  };

  const renderControlsHeader = () => (
    <View style={styles.controlsWrap}>
      <Text style={styles.subtitleText}>{t.rituals.screenSubtitle}</Text>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <AppIcon
          name="search"
          size={ICON_SIZES.sm}
          color={colors.textSecondary}
        />
        <RNTextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.rituals.searchPlaceholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          accessibilityLabel={t.rituals.searchPlaceholder}
          style={styles.searchInput}
        />
        {searchQuery ? (
          <Pressable
            onPress={() => setSearchQuery('')}
            accessibilityRole="button"
            accessibilityLabel={t.rituals.clearSearch}
            style={({ pressed }) => [
              styles.clearBtn,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon
              name="close"
              size={ICON_SIZES.sm}
              color={colors.textSecondary}
            />
          </Pressable>
        ) : null}
      </View>

      {/* Horizontal Category Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {RITUAL_CATEGORIES.map((cat) => {
          const selected = selectedCategory === cat;
          const label = t.rituals.categories[cat];
          return (
            <Pressable
              key={cat}
              onPress={() => setSelectedCategory(cat)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.filterChip,
                selected && styles.filterChipActive,
                pressed && styles.pressedFade,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.filterChipText,
                  selected && styles.filterChipTextActive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderRitualCard = ({ item }: { item: LifeRitualSummary }) => {
    const title = language === 'ne' ? item.name_ne : item.name_en;
    const categoryLabel =
      language === 'ne' ? item.category_label_ne : item.category_label_en;
    const traditionLabel =
      language === 'ne' ? item.tradition_label_ne : item.tradition_label_en;
    const timingNote =
      language === 'ne' ? item.timing_note_ne : item.timing_note_en;

    return (
      <Card
        variant="default"
        padding="lg"
        onPress={() => navigation.navigate('RitualDetail', { slug: item.slug })}
        accessibilityLabel={`${title}. ${categoryLabel}. ${timingNote}`}
        style={styles.ritualCard}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.medallionBadge}>
            <AppIcon name="flame" size={ICON_SIZES.md} color={colors.primary} />
          </View>

          <View style={styles.cardTitleCol}>
            <Text style={styles.ritualTitle}>{title}</Text>
            <View style={styles.chipsWrap}>
              <View style={styles.categoryTag}>
                <Text numberOfLines={1} style={styles.categoryTagText}>
                  {categoryLabel}
                </Text>
              </View>
              <View style={styles.traditionTag}>
                <Text numberOfLines={1} style={styles.traditionTagText}>
                  {traditionLabel}
                </Text>
              </View>
              {item.needs_pandit ? (
                <View style={styles.panditTag}>
                  <AppIcon
                    name="verified"
                    size={ICON_SIZES.xs}
                    color={colors.secondary}
                  />
                  <Text numberOfLines={1} style={styles.panditTagText}>
                    {t.rituals.panditRecommended}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <AppIcon
            name="chevron-right"
            size={ICON_SIZES.md}
            color={colors.textSecondary}
          />
        </View>

        {timingNote ? (
          <View style={styles.timingRow}>
            <AppIcon
              name="clock"
              size={ICON_SIZES.xs}
              color={colors.secondary}
            />
            <Text style={styles.timingText}>{timingNote}</Text>
          </View>
        ) : null}
      </Card>
    );
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      data={errorMessage ? [] : rituals}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderRitualCard}
      ListHeaderComponent={renderControlsHeader}
      ListEmptyComponent={
        errorMessage ? (
          <ErrorState
            message={errorMessage}
            retryLabel={t.common.retry}
            onRetry={loadRituals}
            retrying={refreshing}
          />
        ) : (
          <EmptyState
            iconName="flame"
            message={t.rituals.noRitualsFound}
            actionLabel={hasActiveFilters ? t.rituals.clearFilters : undefined}
            onAction={hasActiveFilters ? clearFilters : undefined}
          />
        )
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      showsVerticalScrollIndicator={false}
    />
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    skeletonWrap: {
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    listContent: {
      padding: SPACING.md,
      flexGrow: 1,
    },
    controlsWrap: {
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    subtitleText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    searchBar: {
      minHeight: COMPONENT_SIZES.inputMinHeight,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingLeft: SPACING.md,
      paddingRight: SPACING.xs,
      gap: SPACING.sm,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET.min,
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textPrimary,
    },
    clearBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    filterChip: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    filterChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    filterChipText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    filterChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    ritualCard: {
      marginBottom: SPACING.md,
      gap: SPACING.sm,
    },
    cardTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.md,
    },
    medallionBadge: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      ...SHADOWS.sm,
    },
    cardTitleCol: {
      flex: 1,
      minWidth: 0,
      gap: SPACING.xs,
    },
    ritualTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    chipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    categoryTag: {
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    categoryTagText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    traditionTag: {
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    traditionTagText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    panditTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xxs,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    panditTagText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    timingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingTop: SPACING.xs,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    timingText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
