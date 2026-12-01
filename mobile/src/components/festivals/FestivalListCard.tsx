import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';
import { FestivalSummary } from '../../types/api';
import { getDayFromIsoDate } from '../../utils/dateUtils';
import { AppIcon, Card, StatusPill } from '../ui';

interface FestivalMetaChipsProps {
  isNationalHoliday: boolean;
  isFeatured: boolean;
  holidayLabel?: string;
  featuredLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function FestivalMetaChips({
  isNationalHoliday,
  isFeatured,
  holidayLabel,
  featuredLabel,
  style,
}: FestivalMetaChipsProps) {
  const showHoliday = isNationalHoliday && Boolean(holidayLabel);
  const showFeatured = isFeatured && Boolean(featuredLabel);

  if (!showHoliday && !showFeatured) {
    return null;
  }

  return (
    <View style={[styles.metaRow, style]}>
      {showHoliday ? (
        <View style={styles.holidayChip}>
          <AppIcon
            name="flag"
            size={ICON_SIZES.xs}
            color={COLORS.textSecondary}
          />
          <Text style={styles.holidayText}>{holidayLabel}</Text>
        </View>
      ) : null}

      {showFeatured ? (
        <View style={styles.featuredChip}>
          <AppIcon
            name="star"
            size={ICON_SIZES.xs}
            color={COLORS.statusTomorrowText}
          />
          <Text style={styles.featuredText}>{featuredLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

interface FestivalListCardProps {
  festival: FestivalSummary;
  name: string;
  bsDate: string;
  bsDateLabel: string;
  adDateLabel: string;
  statusLabel: string;
  holidayLabel?: string;
  featuredLabel?: string;
  showMetaBadges?: boolean;
  onPress: () => void;
}

export function FestivalListCard({
  festival,
  name,
  bsDate,
  bsDateLabel,
  adDateLabel,
  statusLabel,
  holidayLabel,
  featuredLabel,
  showMetaBadges = false,
  onPress,
}: FestivalListCardProps) {
  const dayNumber = getDayFromIsoDate(festival.date_start);
  const safeName = name.trim() || festival.name_en.trim() || festival.slug;
  const safeBsDate = bsDate.trim();
  const safeAdDate = festival.date_ad?.trim();

  return (
    <Card
      variant="default"
      padding="md"
      onPress={onPress}
      accessibilityLabel={`${safeName}, ${bsDateLabel} ${safeBsDate}, ${statusLabel}`}
      style={styles.card}
    >
      <View style={styles.row}>
        <View style={styles.dayCircle}>
          <Text maxFontSizeMultiplier={1.35} style={styles.dayText}>
            {dayNumber}
          </Text>
        </View>

        <View style={styles.infoCol}>
          <View style={styles.topRow}>
            <Text style={styles.name}>{safeName}</Text>
            <StatusPill label={statusLabel} daysUntil={festival.days_until} />
          </View>

          {safeBsDate ? (
            <Text style={styles.dateLine}>
              {bsDateLabel}: {safeBsDate}
            </Text>
          ) : null}
          {safeAdDate ? (
            <Text style={styles.dateLine}>
              {adDateLabel}: {safeAdDate}
            </Text>
          ) : null}

          {showMetaBadges ? (
            <FestivalMetaChips
              isNationalHoliday={festival.is_national_holiday}
              isFeatured={festival.is_featured}
              holidayLabel={holidayLabel}
              featuredLabel={featuredLabel}
            />
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  dayCircle: {
    width: COMPONENT_SIZES.dayBadgeSize,
    height: COMPONENT_SIZES.dayBadgeSize,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dayText: {
    ...TYPOGRAPHY.title,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primaryDark,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  name: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: COMPONENT_SIZES.cardTitleMinWidth,
  },
  dateLine: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginTop: SPACING.xxs,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  holidayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
  },
  holidayText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  featuredChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.accentLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
  },
  featuredText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.statusTomorrowText,
    fontWeight: FONT_WEIGHTS.semibold,
  },
});
