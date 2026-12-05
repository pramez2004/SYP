import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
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
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { fetchPanditBookings } from '../services/panditService';
import { PanditBookingSummary } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import {
  getLocalizedPanditName,
  getPanditBookingStatusStyle,
} from '../utils/panditUtils';

export default function PanditBookingsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [bookings, setBookings] = useState<PanditBookingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadBookings = useCallback(async () => {
    setErrorMessage('');
    try {
      const list = await fetchPanditBookings();
      setBookings(list);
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
    loadBookings();
    const unsubscribe = navigation.addListener('focus', () => {
      loadBookings();
    });
    return unsubscribe;
  }, [loadBookings, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    loadBookings();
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
      data={errorMessage ? [] : bookings}
      keyExtractor={(item) => `pbooking-${item.id}`}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      renderItem={({ item }) => {
        const statusStyle = getPanditBookingStatusStyle(item.status, colors, isDark);
        const ritualTitle = item.life_ritual_summary
          ? language === 'ne'
            ? item.life_ritual_summary.name_ne
            : item.life_ritual_summary.name_en
          : item.custom_ritual_name ||
            (item.booking_type === 'consultation'
              ? t.pandits.bookingTypeConsultation
              : t.pandits.bookingTypeCeremony);
        const counterpartyName =
          user?.role === 'pandit'
            ? item.customer_summary.full_name || item.customer_summary.username
            : getLocalizedPanditName(item.pandit_summary, language);
        const dateLine =
          item.confirmed_sait_note?.trim() ||
          `${item.confirmed_date_ad || item.preferred_date_ad} · ${t.pandits[item.time_slot]}`;

        return (
          <Card
            variant="default"
            padding="md"
            onPress={() =>
              navigation.navigate('PanditBookingDetail', { bookingId: item.id })
            }
            accessibilityLabel={`${item.booking_code}, ${ritualTitle}, ${t.pandits.statuses[item.status]}`}
            style={styles.card}
          >
            <View style={styles.topRow}>
              <Text style={styles.codeText}>{item.booking_code}</Text>
              <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
                <Text style={[styles.statusText, { color: statusStyle.fg }]}>
                  {t.pandits.statuses[item.status]}
                </Text>
              </View>
            </View>

            <Text numberOfLines={2} style={styles.ritualTitle}>
              {ritualTitle}
            </Text>

            <View style={styles.metaRow}>
              <AppIcon
                name="hands-pray"
                size={ICON_SIZES.xs}
                color={colors.secondary}
              />
              <Text numberOfLines={1} style={styles.metaText}>
                {counterpartyName} · {localizeCity(item.city, language)}
              </Text>
            </View>

            <View style={styles.metaRow}>
              <AppIcon
                name="calendar"
                size={ICON_SIZES.xs}
                color={colors.textSecondary}
              />
              <Text numberOfLines={1} style={styles.metaText}>
                {dateLine}
              </Text>
            </View>

            <View style={styles.footerRow}>
              <Text style={styles.feeText}>
                {formatCurrencyNPR(
                  item.quoted_fee,
                  t.marketplace.currencyPrefix,
                  language,
                )}
              </Text>
              <View style={styles.modeRow}>
                <Text style={styles.modeText}>
                  {item.service_mode === 'home_visit'
                    ? t.pandits.homeVisit
                    : t.pandits.onlineMode}
                </Text>
                <AppIcon
                  name="chevron-right"
                  size={ICON_SIZES.sm}
                  color={colors.textSecondary}
                />
              </View>
            </View>
          </Card>
        );
      }}
      ListEmptyComponent={
        errorMessage ? (
          <ErrorState
            message={errorMessage}
            retryLabel={t.common.retry}
            onRetry={loadBookings}
            retrying={refreshing}
          />
        ) : (
          <EmptyState
            iconName="hands-pray"
            message={t.pandits.noBookingsFound}
            actionLabel={t.pandits.browseAllPandits}
            onAction={() => navigation.navigate('Pandits')}
          />
        )
      }
    />
  );
}

function createStyles(colors: ThemeColors) {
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
    card: {
      marginBottom: SPACING.md,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.xs,
    },
    codeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    statusBadge: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
    },
    statusText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    ritualTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: 2,
    },
    metaText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
      marginTop: SPACING.sm,
      paddingTop: SPACING.sm,
    },
    feeText: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    modeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    modeText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
  });
}
