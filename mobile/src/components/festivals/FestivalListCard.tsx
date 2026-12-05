import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SHADOWS,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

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
            color={colors.secondary}
          />
          <Text style={styles.traditionText}>{safeTradition}</Text>
        </View>
      ) : null}

      {showHoliday ? (
        <View style={styles.holidayChip}>
          <AppIcon
            name="flag"
            size={ICON_SIZES.xs}
            color={colors.textSecondary}
          />
          <Text style={styles.holidayText}>{holidayLabel}</Text>
        </View>
      ) : null}

      {showFeatured ? (
        <View style={styles.featuredChip}>
          <AppIcon
            name="star"
            size={ICON_SIZES.xs}
            color={colors.statusTomorrowText}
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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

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

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      marginHorizontal: SPACING.lg,
      marginBottom: SPACING.sm,
      borderRadius: BORDER_RADIUS.lg,
      backgroundColor: colors.surface,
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
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.medallionRing,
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
      borderColor: colors.medallionInnerRing,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xxs,
    },
    medallionMonth: {
      fontSize: 9.5,
      lineHeight: 11,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
      textAlign: 'center',
    },
    medallionDay: {
      ...TYPOGRAPHY.subtitle,
      lineHeight: 20,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.statusUpcomingText,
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
      color: colors.textPrimary,
      flexGrow: 1,
      flexShrink: 1,
      minWidth: COMPONENT_SIZES.cardTitleMinWidth,
    },
    dateLine: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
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
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionInnerRing,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      borderRadius: BORDER_RADIUS.full,
    },
    traditionText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.secondary,
    },
    holidayChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surfaceElevated,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      borderRadius: BORDER_RADIUS.full,
    },
    holidayText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    featuredChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.accentLight,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
      borderRadius: BORDER_RADIUS.full,
    },
    featuredText: {
      ...TYPOGRAPHY.caption,
      color: colors.statusTomorrowText,
      fontWeight: FONT_WEIGHTS.semibold,
    },
  });
}
