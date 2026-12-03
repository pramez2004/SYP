import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { FestivalSummary } from '../../types/api';
import { getBsMonthName, toNepaliDigits } from '../../utils/bsCalendar';
import { getDayFromIsoDate } from '../../utils/dateUtils';
import { AppIcon, Card, StatusPill } from '../ui';

interface FestivalMetaChipsProps {
  isNationalHoliday: boolean;
  isFeatured: boolean;
  traditionLabel?: string;
  holidayLabel?: string;
  featuredLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function FestivalMetaChips({
  isNationalHoliday,
  isFeatured,
  traditionLabel,
  holidayLabel,
  featuredLabel,
  style,
}: FestivalMetaChipsProps) {
  const safeTradition = traditionLabel?.trim();
  const showTradition = Boolean(safeTradition);
  const showHoliday = isNationalHoliday && Boolean(holidayLabel);
  const showFeatured = isFeatured && Boolean(featuredLabel);

  if (!showTradition && !showHoliday && !showFeatured) {
    return null;
  }

  return (
    <View style={[styles.metaRow, style]}>
      {showTradition ? (
        <View style={styles.traditionChip}>
          <AppIcon
            name="tag"
            size={ICON_SIZES.xs}
            color={COLORS.secondary}
          />
          <Text style={styles.traditionText}>{safeTradition}</Text>
        </View>
      ) : null}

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
  const { language } = useLanguage();
  const hasBsDateParts =
    Number.isFinite(festival.bs_month) &&
    festival.bs_month >= 1 &&
    festival.bs_month <= 12 &&
    Number.isFinite(festival.bs_day) &&
    festival.bs_day > 0;

  const bsMonthLabel = hasBsDateParts
    ? getBsMonthName(festival.bs_month, language)
    : '';
  const medallionDayText = hasBsDateParts
    ? language === 'ne'
      ? toNepaliDigits(festival.bs_day)
      : String(festival.bs_day)
    : getDayFromIsoDate(festival.date_start);

  const safeName = name.trim() || festival.name_en.trim() || festival.slug;
  const safeBsDate = bsDate.trim();
  const safeAdDate = festival.date_ad?.trim();
  const traditionLabel =
    language === 'ne'
      ? festival.tradition_label_ne
      : festival.tradition_label_en;

  return (
    <Card
      variant="default"
      padding="md"
      onPress={onPress}
      accessibilityLabel={`${safeName}, ${traditionLabel ? `${traditionLabel}, ` : ''}${bsDateLabel} ${safeBsDate}, ${statusLabel}`}
      style={styles.card}
    >
      <View style={styles.row}>
        <View style={styles.medallionOuter}>
          <View style={styles.medallionInner}>
            {bsMonthLabel ? (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.15}
                style={styles.medallionMonth}
              >
                {bsMonthLabel}
              </Text>
            ) : null}
            <Text maxFontSizeMultiplier={1.25} style={styles.medallionDay}>
              {medallionDayText}
            </Text>
          </View>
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

          <FestivalMetaChips
            traditionLabel={traditionLabel}
            isNationalHoliday={showMetaBadges ? festival.is_national_holiday : false}
            isFeatured={showMetaBadges ? festival.is_featured : false}
            holidayLabel={holidayLabel}
            featuredLabel={featuredLabel}
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    borderRadius: BORDER_RADIUS.lg,
    backgroundColor: COLORS.surface,
    ...SHADOWS.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  medallionOuter: {
    width: COMPONENT_SIZES.medallionSize,
    height: COMPONENT_SIZES.medallionSize,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.medallionBg,
    borderWidth: BORDER_WIDTH.medium,
    borderColor: COLORS.medallionRing,
    padding: SPACING.xs - 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  medallionInner: {
    width: '100%',
    height: '100%',
    borderRadius: BORDER_RADIUS.full,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionInnerRing,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xxs,
  },
  medallionMonth: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.secondary,
    textAlign: 'center',
  },
  medallionDay: {
    ...TYPOGRAPHY.subtitle,
    lineHeight: 20,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.statusUpcomingText,
    textAlign: 'center',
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
    fontWeight: FONT_WEIGHTS.bold,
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
  traditionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionInnerRing,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
  },
  traditionText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.secondary,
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
