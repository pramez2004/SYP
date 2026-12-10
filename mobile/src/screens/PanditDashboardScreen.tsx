import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  AppIcon,
  Card,
  EmptyState,
  ErrorState,
  ProfileAvatarButton,
  ScreenHeader,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import {
  fetchMyPanditProfile,
  fetchPanditBookings,
  formatKathmanduBookingInterval,
  getPanditBookingDisplayState,
  updateMyPanditProfile,
} from '../services/panditService';
import { PanditBookingSummary, PanditMyProfile } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import { getPanditBookingStatusStyle } from '../utils/panditUtils';

type FilterTab = 'active' | 'completed';

export default function PanditDashboardScreen(props: any) {
  const { authSession } = useAuth();
  return <PanditDashboardContent key={authSession} {...props} />;
}

function PanditDashboardContent({ navigation }: any) {
  const { authSession } = useAuth();
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [profile, setProfile] = useState<PanditMyProfile | null>(null);
  const [bookings, setBookings] = useState<PanditBookingSummary[]>([]);
  const [tab, setTab] = useState<FilterTab>('active');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionError, setActionError] = useState('');

  const loadDashboard = useCallback(async () => {
    setErrorMessage('');
    try {
      const [myProfile, bookingList] = await Promise.all([
        fetchMyPanditProfile(authSession),
        fetchPanditBookings(authSession),
      ]);
      if (!isAuthSessionCurrent(authSession)) return;
      setProfile(myProfile);
      setBookings(bookingList);
    } catch (error) {
      if (!isAuthSessionCurrent(authSession)) return;
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authSession, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadDashboard();
    const unsubscribe = navigation.addListener('focus', loadDashboard);
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active' && navigation.isFocused()) void loadDashboard();
    });
    return () => {
      unsubscribe();
      foreground.remove();
    };
  }, [loadDashboard, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionError('');
    loadDashboard();
  };

  const handleToggleAvailability = async (nextVal: boolean) => {
    if (togglingAvailability || !isAuthSessionCurrent(authSession)) return;
    setTogglingAvailability(true);
    setActionError('');
    try {
      const updated = await updateMyPanditProfile({ is_available: nextVal }, authSession);
      if (isAuthSessionCurrent(authSession)) setProfile(updated);
    } catch (error) {
      if (!isAuthSessionCurrent(authSession)) return;
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setTogglingAvailability(false);
    }
  };

  const { activeBookings, completedBookings } = useMemo(() => {
    const active: PanditBookingSummary[] = [];
    const history: PanditBookingSummary[] = [];
    for (const booking of bookings) {
      if (['completed', 'cancelled', 'declined', 'expired'].includes(booking.lifecycle_state)) {
        history.push(booking);
      } else {
        active.push(booking);
      }
    }
    return { activeBookings: active, completedBookings: history };
  }, [bookings]);
  const displayed = tab === 'active' ? activeBookings : completedBookings;

  const formatNum = (val: number) =>
    language === 'ne' ? toNepaliDigits(val) : String(val);

  const headerComponent = profile ? (
    <View>
      <FeedbackBanner message={actionError} variant="error" />

      {/* Availability & Earnings Summary Card */}
      <Card variant="default" padding="lg" style={styles.summaryCard}>
        <View style={styles.availRow}>
          <View style={styles.availTextCol}>
            <Text style={styles.availTitle}>{t.pandits.availabilityTitle}</Text>
            <Text style={styles.availSub}>
              {profile.is_available
                ? t.pandits.availabilityOnline
                : t.pandits.availabilityOffline}
            </Text>
          </View>
          <Switch
            value={profile.is_available}
            onValueChange={handleToggleAvailability}
            disabled={togglingAvailability}
            accessibilityLabel={t.pandits.availabilityTitle}
            trackColor={{ false: colors.border, true: colors.successLight }}
            thumbColor={profile.is_available ? colors.success : colors.surface}
          />
        </View>

        <View style={styles.kpiGrid}>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>{t.pandits.totalBookings}</Text>
            <Text style={styles.kpiValue}>
              {formatNum(profile.earnings_summary.total_bookings)}
            </Text>
          </View>

          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>{t.pandits.completedBookings}</Text>
            <Text style={styles.kpiValue}>
              {formatNum(profile.earnings_summary.completed_bookings)}
            </Text>
          </View>

          {([
            [t.pandits.agreedServiceFees, profile.earnings_summary.agreed_service_fees],
            [t.pandits.completedBookingValue, profile.earnings_summary.completed_booking_value],
            [t.pandits.estimatedEntitlement, profile.earnings_summary.estimated_pandit_entitlement],
            [t.pandits.estimatedCommission, profile.earnings_summary.estimated_platform_commission],
            [t.pandits.verifiedCollections, profile.earnings_summary.verified_collections],
            [t.pandits.actualPayouts, profile.earnings_summary.actual_payouts],
          ] as const).map(([label, amount]) => (
            <View style={styles.kpiBox} key={label}>
              <Text style={styles.kpiLabel}>{label}</Text>
              <Text style={styles.kpiValue}>
                {amount == null ? t.pandits.unavailableValue
                  : formatCurrencyNPR(amount, t.marketplace.currencyPrefix, language)}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      {/* Active | Completed Filter */}
      <View style={styles.tabsWrap} accessibilityRole="tablist">
        <Pressable
          onPress={() => setTab('active')}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === 'active' }}
          style={({ pressed }) => [
            styles.tabBtn,
            tab === 'active' && styles.tabBtnActive,
            pressed && styles.pressedFade,
          ]}
        >
          <Text
            style={[
              styles.tabText,
              tab === 'active' && styles.tabTextActive,
            ]}
          >
            {t.pandits.activeTab.replace('{count}', formatNum(activeBookings.length))}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setTab('completed')}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === 'completed' }}
          style={({ pressed }) => [
            styles.tabBtn,
            tab === 'completed' && styles.tabBtnActive,
            pressed && styles.pressedFade,
          ]}
        >
          <Text
            style={[
              styles.tabText,
              tab === 'completed' && styles.tabTextActive,
            ]}
          >
            {t.pandits.completedTab.replace(
              '{count}',
              formatNum(completedBookings.length),
            )}
          </Text>
        </Pressable>
      </View>
    </View>
  ) : undefined;

  if (loading) {
    return (
      <View style={styles.container}>
        <ScreenHeader
          title={t.pandits.dashboardTitle}
          subtitle={t.pandits.dashboardSubtitle}
          rightAccessory={<ProfileAvatarButton />}
        />
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t.pandits.dashboardTitle}
        subtitle={t.pandits.dashboardSubtitle}
        rightAccessory={<ProfileAvatarButton />}
      />

      <FlatList
        data={errorMessage ? [] : displayed}
        keyExtractor={(item) => `pandit-dash-${item.id}`}
        ListHeaderComponent={headerComponent}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => {
          const state = getPanditBookingDisplayState(item);
          const statusStyle = getPanditBookingStatusStyle(
            state === 'expired' ? 'declined' : state === 'review' ? 'requested' : item.status,
            colors,
            isDark,
          );
          const ritualTitle = item.life_ritual_summary
            ? language === 'ne'
              ? item.life_ritual_summary.name_ne
              : item.life_ritual_summary.name_en
            : item.custom_ritual_name ||
              (item.booking_type === 'consultation'
                ? t.pandits.bookingTypeConsultation
                : t.pandits.bookingTypeCeremony);
          const customerName =
            item.customer_summary.full_name || item.customer_summary.username;

          return (
            <Card
              variant="default"
              padding="md"
              onPress={() =>
                navigation.navigate('PanditBookingDetail', { bookingId: item.id })
              }
              style={styles.bookingCard}
            >
              <View style={styles.bookingTopRow}>
                <Text style={styles.codeText}>{item.booking_code}</Text>
                <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
                  <Text style={[styles.statusText, { color: statusStyle.fg }]}>
                    {t.pandits.statuses[state]}
                  </Text>
                </View>
              </View>

              <Text numberOfLines={2} style={styles.ritualTitle}>
                {ritualTitle}
              </Text>

              <Text numberOfLines={1} style={styles.customerLine}>
                {customerName} · {localizeCity(item.city, language)} ·{' '}
                {item.scheduled_start_at && item.scheduled_end_at
                  ? formatKathmanduBookingInterval(item.scheduled_start_at, item.scheduled_end_at, language)
                  : item.confirmed_date_ad || item.preferred_date_ad}
              </Text>

              <View style={styles.bookingFooterRow}>
                <Text style={styles.payoutLabel}>
                  {t.pandits.estimatedEntitlement}{' · '}
                  {item.estimated_pandit_entitlement == null ? t.pandits.unavailableValue
                    : formatCurrencyNPR(item.estimated_pandit_entitlement, t.marketplace.currencyPrefix, language)}
                </Text>
                <AppIcon
                  name="chevron-right"
                  size={ICON_SIZES.sm}
                  color={colors.textSecondary}
                />
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={
          errorMessage ? (
            <ErrorState
              message={errorMessage}
              retryLabel={t.common.retry}
              onRetry={loadDashboard}
              retrying={refreshing}
            />
          ) : (
            <EmptyState
              iconName="hands-pray"
              message={
                tab === 'active'
                  ? t.pandits.noActiveBookings
                  : t.pandits.noCompletedBookings
              }
            />
          )
        }
      />
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnSurfaceTint = isDark ? colors.primary : colors.primaryDark;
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
    summaryCard: {
      marginBottom: SPACING.md,
    },
    availRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.md,
      paddingBottom: SPACING.md,
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
      marginBottom: SPACING.md,
    },
    availTextCol: {
      flex: 1,
      minWidth: 0,
    },
    availTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    availSub: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    kpiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    kpiBox: {
      width: '48%',
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.sm,
    },
    kpiLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    kpiValue: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      marginTop: 2,
    },
    payoutValue: {
      color: colors.success,
    },
    tabsWrap: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.xs,
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    tabBtn: {
      flex: 1,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
    },
    tabBtnActive: {
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.primary,
    },
    tabText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    tabTextActive: {
      color: activeOnSurfaceTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    bookingCard: {
      marginBottom: SPACING.sm,
    },
    bookingTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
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
    },
    customerLine: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: 2,
    },
    bookingFooterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
      marginTop: SPACING.sm,
      paddingTop: SPACING.xs,
    },
    payoutLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
