import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { useIsFocused } from '@react-navigation/native';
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
import { API_ENDPOINTS } from '../constants/config';
import PaginationFooter from '../components/ui/PaginationFooter';
import { usePagedCollection } from '../hooks/usePagedCollection';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import {
  fetchMyPanditProfile,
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

  const focused = useIsFocused();
  const [profile, setProfile] = useState<PanditMyProfile | null>(null);
  const [profileError, setProfileError] = useState('');
  const profileRequest = useRef<AbortController | null>(null);
  const [tab, setTab] = useState<FilterTab>('active');
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  const [actionError, setActionError] = useState('');

  const activeBookings = usePagedCollection<PanditBookingSummary>(API_ENDPOINTS.PANDIT_BOOKINGS, { group: 'active' }, {
    protected: true,
    refreshOnFocus: true,
  });
  const completedBookings = usePagedCollection<PanditBookingSummary>(API_ENDPOINTS.PANDIT_BOOKINGS, { group: 'history' }, {
    protected: true,
    refreshOnFocus: true,
  });
  const list = tab === 'active' ? activeBookings : completedBookings;
  const { refresh: refreshActive } = activeBookings;
  const { refresh: refreshCompleted } = completedBookings;
  const { items: displayed, loading, refreshing } = list;
  const errorMessage = list.initialError
    ? extractReadableError(list.initialError.cause, t.common.loadFailed, t.common.networkError)
    : '';

  const loadProfile = useCallback(async () => {
    if (!focused || !isAuthSessionCurrent(authSession)) return;
    profileRequest.current?.abort();
    const request = new AbortController();
    profileRequest.current = request;
    setProfileError('');
    const isCurrent = () => profileRequest.current === request && !request.signal.aborted
      && isAuthSessionCurrent(authSession);
    try {
      const nextProfile = await fetchMyPanditProfile(authSession, request.signal);
      if (isCurrent()) setProfile(nextProfile);
    } catch (error) {
      if (isCurrent()) setProfileError(extractReadableError(error, t.common.loadFailed, t.common.networkError));
    }
  }, [authSession, focused, t.common.loadFailed, t.common.networkError]);

  useLayoutEffect(() => {
    void loadProfile();
    return () => profileRequest.current?.abort();
  }, [loadProfile]);

  const loadDashboard = useCallback(async () => {
    await Promise.all([loadProfile(), refreshActive(), refreshCompleted()]);
  }, [loadProfile, refreshActive, refreshCompleted]);

  useEffect(() => {
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active' && navigation.isFocused()) void loadDashboard();
    });
    return () => foreground.remove();
  }, [loadDashboard, navigation]);

  const onRefresh = () => {
    setActionError('');
    void loadDashboard();
  };

  const handleToggleAvailability = async (nextVal: boolean) => {
    if (togglingAvailability || !isAuthSessionCurrent(authSession)) return;
    profileRequest.current?.abort();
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

  const formatNum = (val: number) =>
    language === 'ne' ? toNepaliDigits(val) : String(val);

  const headerComponent = (
    <View>
      <FeedbackBanner message={actionError} variant="error" />

      {profile ? (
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
      ) : profileError ? (
        <ErrorState message={profileError} retryLabel={t.common.retry} onRetry={loadProfile} />
      ) : <SkeletonCard />}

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
            {activeBookings.count === undefined ? t.pandits.activeTabLabel
              : t.pandits.activeTab.replace('{count}', formatNum(activeBookings.count))}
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
            {completedBookings.count === undefined ? t.pandits.completedTabLabel
              : t.pandits.completedTab.replace('{count}', formatNum(completedBookings.count))}
          </Text>
        </Pressable>
      </View>
    </View>
  );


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
        ListFooterComponent={<PaginationFooter list={list} />}
        ListEmptyComponent={
          loading ? (
            <View
              style={styles.skeletonWrap}
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={t.common.loading}
              accessibilityState={{ busy: true }}
            >
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : errorMessage ? (
            <ErrorState
              message={errorMessage}
              retryLabel={t.common.retry}
              onRetry={list.refresh}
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
