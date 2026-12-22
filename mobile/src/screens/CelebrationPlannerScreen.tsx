import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { MarketplaceImage } from '../components/marketplace/MarketplaceImage';
import { AppIcon, Button, Card, SectionHeader } from '../components/ui';
import { APP_CONFIG } from '../constants/config';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useKathmanduToday } from '../hooks/useKathmanduToday';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { generateCelebrationPackages } from '../services/aiService';
import {
  addTrackedPackageToCart,
  createTrackedCelebration,
  deleteTrackedCelebration,
  fetchTrackedCelebrationDetail,
  fetchTrackedCelebrations,
  updateTrackedCelebration,
} from '../services/festivalService';
import {
  CelebrationPackagesResponse,
  CelebrationTier,
  MilestoneStatus,
  SmartPackageItem,
  SpaceSize,
  TrackedCelebration,
  TrackedCelebrationPayload,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import {
  computeDaysRemainingFromIso,
  festivalTarget,
  formatCountdownBadgeLabel,
  getDefaultFutureIsoDate,
  getLocalizedTierShortLabel,
  getScalingPillLabel,
  isValidIsoDate,
} from '../utils/plannerUtils';

const GUEST_PRESETS = [5, 15, 25, 50] as const;
const SPACE_OPTIONS: SpaceSize[] = ['puja_room', 'full_home', 'courtyard'];
const TIER_ORDER: CelebrationTier[] = ['essential', 'standard', 'grand'];

export default function CelebrationPlannerScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const today = useKathmanduToday();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const paramFestivalId: number | undefined = route?.params?.festivalId;
  const paramRitualId: number | undefined = route?.params?.ritualId;
  const paramTrackedId: number | undefined = route?.params?.trackedId;

  const [tracked, setTracked] = useState<TrackedCelebration | null>(null);
  const [effectiveFestivalId, setEffectiveFestivalId] = useState<number | undefined>(
    paramFestivalId,
  );
  const [effectiveRitualId, setEffectiveRitualId] = useState<number | undefined>(
    paramRitualId,
  );
  const [customTitle, setCustomTitle] = useState('');
  const [customTarget, setTargetDateAd] = useState(() => getDefaultFutureIsoDate(14));

  const [guestCount, setGuestCount] = useState(8);
  const [guestText, setGuestText] = useState('8');
  const [spaceSize, setSpaceSize] = useState<SpaceSize>('full_home');
  const [selectedTier, setSelectedTier] = useState<CelebrationTier>('standard');
  const [selectedCity, setSelectedCity] = useState(user?.city?.trim() || '');
  const [budgetText, setBudgetText] = useState('');

  const [packageData, setPackageData] = useState<CelebrationPackagesResponse | null>(
    null,
  );
  const [customTierItems, setCustomTierItems] = useState<
    Partial<Record<CelebrationTier, SmartPackageItem[]>>
  >({});

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const configSectionY = useRef(0);
  const packageSectionY = useRef(0);

  const [hydrating, setHydrating] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingMilestoneKey, setTogglingMilestoneKey] = useState<string | null>(
    null,
  );

  const [notice, setNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const parsedBudget = useMemo(() => {
    const cleaned = budgetText.trim();
    if (!cleaned) return null;
    const val = Number(cleaned);
    return Number.isFinite(val) && val > 0 ? val : null;
  }, [budgetText]);

  const targetDateAd = effectiveFestivalId
    ? festivalTarget(tracked?.target_date_ad, packageData?.event?.date_ad) ?? ''
    : customTarget;

  const runCalculate = useCallback(
    async (opts?: {
      festivalId?: number;
      ritualId?: number;
      guests?: number;
      space?: SpaceSize;
      city?: string;
      budget?: number | null;
    }) => {
      const fId = opts?.festivalId ?? effectiveFestivalId;
      const rId = opts?.ritualId ?? effectiveRitualId;
      const gCount = Math.max(1, Math.min(500, opts?.guests ?? guestCount));
      const spSize = opts?.space ?? spaceSize;
      const cityVal = opts?.city ?? selectedCity;
      const budgetVal = opts?.budget !== undefined ? opts.budget : parsedBudget;

      setCalculating(true);
      setErrorMessage('');
      try {
        const res = await generateCelebrationPackages({
          festival_id: fId,
          life_ritual_id: rId,
          guest_count: gCount,
          space_size: spSize,
          city: cityVal.trim() || undefined,
          budget_npr: budgetVal,
          language,
        });
        setPackageData(res);
        setCustomTierItems({});
      } catch (err) {
        setErrorMessage(
          extractReadableError(err, t.common.loadFailed, t.common.networkError),
        );
      } finally {
        setCalculating(false);
      }
    },
    [
      effectiveFestivalId,
      effectiveRitualId,
      guestCount,
      language,
      parsedBudget,
      selectedCity,
      spaceSize,
      t.common.loadFailed,
      t.common.networkError,
    ],
  );

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      setHydrating(true);
      let matched: TrackedCelebration | null = null;
      let initFestId = paramFestivalId;
      let initRitualId = paramRitualId;
      let initGuests = 8;
      let initSpace: SpaceSize = 'full_home';
      let initTier: CelebrationTier = 'standard';
      let initCity = user?.city?.trim() || '';
      let initBudget: number | null = null;

      try {
        if (paramTrackedId) {
          matched = await fetchTrackedCelebrationDetail(paramTrackedId);
        } else {
          const allTracked = await fetchTrackedCelebrations();
          if (paramFestivalId) {
            matched =
              allTracked.find((item) => item.festival === paramFestivalId) || null;
          } else if (paramRitualId) {
            matched =
              allTracked.find((item) => item.life_ritual === paramRitualId) || null;
          } else if (allTracked.length > 0) {
            matched = allTracked[0];
          }
        }
      } catch {
        matched = null;
      }

      if (cancelled) return;

      if (matched) {
        setTracked(matched);
        initFestId = matched.festival ?? initFestId;
        initRitualId = matched.life_ritual ?? initRitualId;
        initGuests = matched.guest_count || 8;
        initSpace = matched.space_size || 'full_home';
        initTier = matched.tier || 'standard';
        initCity = matched.city ?? initCity;
        if (matched.budget_npr) {
          const parsed = Number(matched.budget_npr);
          if (Number.isFinite(parsed) && parsed > 0) {
            initBudget = parsed;
            setBudgetText(String(Math.round(parsed)));
          }
        }
        if (matched.custom_title) {
          setCustomTitle(matched.custom_title);
        }
        if (matched.target_date_ad) {
          setTargetDateAd(matched.target_date_ad);
        }
        setEffectiveFestivalId(initFestId);
        setEffectiveRitualId(initRitualId);
        setGuestCount(initGuests);
        setGuestText(String(initGuests));
        setSpaceSize(initSpace);
        setSelectedTier(initTier);
        setSelectedCity(initCity);
      }

      setHydrating(false);

      await runCalculate({
        festivalId: initFestId,
        ritualId: initRitualId,
        guests: initGuests,
        space: initSpace,
        city: initCity,
        budget: initBudget,
      });

      if (!cancelled && matched?.planned_items?.length) {
        setCustomTierItems({ [initTier]: matched.planned_items });
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
    // Run once on initial mount/route param change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramFestivalId, paramRitualId, paramTrackedId]);

  const updateGuestCount = (nextVal: number) => {
    const clamped = Math.max(1, Math.min(500, nextVal));
    setGuestCount(clamped);
    setGuestText(String(clamped));
  };

  const handleGuestTextChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '');
    setGuestText(digitsOnly);
    const parsed = Number(digitsOnly);
    if (Number.isFinite(parsed) && parsed >= 1) {
      setGuestCount(Math.min(500, parsed));
    }
  };

  const tierPackages = useMemo(() => {
    const list = packageData?.packages || [];
    return TIER_ORDER.map((tierKey) => {
      const base = list.find((p) => p.tier === tierKey);
      if (!base) return null;
      const items = customTierItems[tierKey] ?? base.items;
      const totalAmount = items.reduce(
        (sum, it) => sum + Number(it.line_total || it.unit_price * it.quantity),
        0,
      );
      const totalUnits = items.reduce((sum, it) => sum + it.quantity, 0);
      const withinBudget =
        parsedBudget !== null ? totalAmount <= parsedBudget : base.within_budget;
      return {
        ...base,
        items,
        item_count: items.length,
        total_units: totalUnits,
        total_amount: Math.round(totalAmount * 100) / 100,
        within_budget: withinBudget,
      };
    }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [customTierItems, packageData?.packages, parsedBudget]);

  const activePackage = useMemo(
    () =>
      tierPackages.find((p) => p.tier === selectedTier) ||
      tierPackages[0] ||
      null,
    [selectedTier, tierPackages],
  );

  const handleAdjustItemQuantity = (productId: number, delta: number) => {
    if (!activePackage) return;
    const currentItems = activePackage.items;
    const nextItems = currentItems.map((it) => {
      if (it.product_id !== productId) return it;
      const nextQty = Math.max(1, Math.min(99, it.quantity + delta));
      const nextLineTotal = Math.round(it.unit_price * nextQty * 100) / 100;
      return {
        ...it,
        quantity: nextQty,
        line_total: nextLineTotal,
      };
    });
    setCustomTierItems((prev) => ({
      ...prev,
      [activePackage.tier]: nextItems,
    }));
  };

  const buildSavePayload = (): TrackedCelebrationPayload | null => {
    const hasFestival = Boolean(effectiveFestivalId);
    if (!hasFestival && !isValidIsoDate(targetDateAd)) {
      setErrorMessage(t.planner.invalidTargetDate);
      return null;
    }

    const items = activePackage?.items || [];
    const payload: TrackedCelebrationPayload = {
      guest_count: Math.max(1, Math.min(500, guestCount)),
      space_size: spaceSize,
      tier: selectedTier,
      city: selectedCity.trim(),
      budget_npr: parsedBudget !== null ? parsedBudget : null,
      planned_items: items,
    };

    if (effectiveFestivalId) {
      payload.festival = effectiveFestivalId;
    }
    if (effectiveRitualId) {
      payload.life_ritual = effectiveRitualId;
    }
    if (!effectiveFestivalId) {
      payload.target_date_ad = targetDateAd.trim();
    }
    if (!effectiveFestivalId && !effectiveRitualId) {
      payload.custom_title =
        customTitle.trim() ||
        packageData?.event?.name_en ||
        'Family Puja & Celebration';
    } else if (customTitle.trim()) {
      payload.custom_title = customTitle.trim();
    }
    return payload;
  };

  const persistCelebrationPlan = async (): Promise<TrackedCelebration | null> => {
    setErrorMessage('');
    setNotice('');
    const payload = buildSavePayload();
    if (!payload) return null;

    if (tracked && (!effectiveFestivalId || tracked.festival === effectiveFestivalId)) {
      const updated = await updateTrackedCelebration(tracked.id, payload);
      setTracked(updated);
      return updated;
    }
    const created = await createTrackedCelebration(payload);
    setTracked(created);
    return created;
  };

  const handleSavePlan = async () => {
    setSaving(true);
    try {
      const saved = await persistCelebrationPlan();
      if (saved) {
        setNotice(t.planner.saveSuccess);
      }
    } catch (err) {
      setErrorMessage(
        extractReadableError(err, t.common.error, t.common.networkError),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddPackageToCart = async () => {
    if (!activePackage || activePackage.items.length === 0) {
      setErrorMessage(t.planner.noItemsError);
      return;
    }
    setOrdering(true);
    try {
      const saved = await persistCelebrationPlan();
      if (!saved) {
        return;
      }
      const cartRes = await addTrackedPackageToCart(saved.id);
      if (cartRes.added_count > 0) {
        try {
          const refreshed = await fetchTrackedCelebrationDetail(saved.id);
          setTracked(refreshed);
        } catch {
          // Non-fatal if detail refresh fails
        }
      }
      const countDisplay =
        language === 'ne'
          ? toNepaliDigits(cartRes.added_count)
          : String(cartRes.added_count);
      const msgLines = [
        t.planner.addedCartMessage.replace('{count}', countDisplay),
      ];
      if (cartRes.skipped_items.length > 0) {
        const skippedNames = cartRes.skipped_items.map((s) => s.name).join(', ');
        msgLines.push(t.planner.skippedItemsNote.replace('{items}', skippedNames));
      }

      Alert.alert(t.planner.addedCartTitle, msgLines.join('\n\n'), [
        {
          text: t.cart.viewCart,
          onPress: () => navigation.navigate('Cart'),
        },
        { text: t.common.ok, style: 'cancel' },
      ]);
    } catch (err) {
      setErrorMessage(
        extractReadableError(err, t.common.error, t.common.networkError),
      );
    } finally {
      setOrdering(false);
    }
  };

  const handleToggleMilestoneField = async (
    field: 'priest_arranged' | 'final_check_done',
    nextVal: boolean,
  ) => {
    setTogglingMilestoneKey(field);
    setErrorMessage('');
    try {
      let targetTracked = tracked;
      if (!targetTracked) {
        targetTracked = await persistCelebrationPlan();
      }
      if (!targetTracked) return;
      const updated = await updateTrackedCelebration(targetTracked.id, {
        [field]: nextVal,
      });
      setTracked(updated);
    } catch (err) {
      setErrorMessage(
        extractReadableError(err, t.common.error, t.common.networkError),
      );
    } finally {
      setTogglingMilestoneKey(null);
    }
  };

  const scrollToY = (y: number) => {
    scrollViewRef.current?.scrollTo({ y: Math.max(0, y - SPACING.sm), animated: true });
  };

  const handleConfirmUntrack = () => {
    if (!tracked) return;
    Alert.alert(t.planner.untrackTitle, t.planner.untrackConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.planner.untrackButton,
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          setErrorMessage('');
          try {
            await deleteTrackedCelebration(tracked.id);
            setTracked(null);
            setNotice(t.planner.untrackedSuccess);
          } catch (err) {
            setErrorMessage(
              extractReadableError(err, t.common.error, t.common.networkError),
            );
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  };

  // Display event & countdown calculations
  const eventTitle = useMemo(() => {
    if (tracked) {
      return language === 'ne' ? tracked.title_ne : tracked.title_en;
    }
    if (packageData?.event) {
      return language === 'ne'
        ? packageData.event.name_ne
        : packageData.event.name_en;
    }
    return t.planner.screenTitle;
  }, [language, packageData?.event, t.planner.screenTitle, tracked]);

  const previewDaysRemaining = computeDaysRemainingFromIso(targetDateAd, today);

  const countdownBadgeText = previewDaysRemaining == null ? null : formatCountdownBadgeLabel(
    previewDaysRemaining,
    t.planner,
    language,
  );

  const bsDateDisplay = useMemo(() => {
    if (tracked && (tracked.target_date_ad !== targetDateAd ||
        (effectiveFestivalId && targetDateAd !== festivalTarget(undefined, packageData?.event?.date_ad)))) {
      return '';
    }
    if (tracked?.target_date_bs) {
      return tracked.target_date_bs;
    }
    if (effectiveFestivalId && targetDateAd && packageData?.event?.date_bs) {
      return language === 'ne'
        ? packageData.event.date_bs.ne
        : packageData.event.date_bs.en;
    }
    return '';
  }, [effectiveFestivalId, language, packageData?.event, targetDateAd, tracked]);

  const readinessPercent = tracked?.readiness_percent ?? (activePackage ? 40 : 15);
  const readinessDisplay =
    language === 'ne'
      ? `${toNepaliDigits(readinessPercent)}%`
      : `${readinessPercent}%`;

  const milestonesToShow = tracked?.milestones || [];

  const getMilestoneBadgeStyle = (mStatus: MilestoneStatus) => {
    if (mStatus === 'completed') {
      return {
        label: t.planner.milestoneDone,
        bg: colors.successLight,
        fg: colors.success,
      };
    }
    if (mStatus === 'due_now') {
      return {
        label: t.planner.milestoneDueNow,
        bg: colors.warningLight,
        fg: colors.warning,
      };
    }
    if (mStatus === 'overdue') {
      return {
        label: t.planner.milestoneOverdue,
        bg: colors.errorLight,
        fg: colors.errorDark,
      };
    }
    return {
      label: t.planner.milestoneUpcoming,
      bg: colors.surfaceElevated,
      fg: colors.textSecondary,
    };
  };

  const getScalingPillColors = (scalingType: SmartPackageItem['scaling_type']) => {
    if (scalingType === 'consumable_food') {
      return { bg: colors.successLight, fg: colors.success };
    }
    if (scalingType === 'decor_lighting') {
      return { bg: colors.warningLight, fg: colors.warning };
    }
    return { bg: colors.primaryLight, fg: activeOnLightTint };
  };

  if (hydrating) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const cityChoices = ['', ...APP_CONFIG.SUPPORTED_CITIES];

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 132 + Math.max(insets.bottom, SPACING.md) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FeedbackBanner message={errorMessage} variant="error" />
        <FeedbackBanner message={notice} variant="success" />

        {/* 1. Live Countdown & Milestones Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <View style={styles.countdownHeaderRow}>
            <View style={styles.eventTitleWrap}>
              <Text accessibilityRole="header" style={styles.eventTitle}>
                {eventTitle}
              </Text>
              {bsDateDisplay ? (
                <Text style={styles.dateSubtitle}>
                  {t.festivals.bsDateLabel}: {bsDateDisplay} ·{' '}
                  {t.festivals.adDateLabel}: {targetDateAd}
                </Text>
              ) : (
                <Text style={styles.dateSubtitle}>
                  {t.festivals.adDateLabel}: {targetDateAd}
                </Text>
              )}
            </View>

            {previewDaysRemaining != null && (
              <View
                style={[
                  styles.countdownBadge,
                  previewDaysRemaining === 0
                    ? styles.countdownToday
                    : previewDaysRemaining < 0
                      ? styles.countdownPast
                      : styles.countdownUpcoming,
                ]}
              >
                <AppIcon
                  name="clock"
                  size={ICON_SIZES.xs}
                  color={
                    previewDaysRemaining === 0
                      ? colors.textOnPrimary
                      : colors.statusUpcomingText
                  }
                />
                <Text
                  style={[
                    styles.countdownBadgeText,
                    previewDaysRemaining === 0 && styles.countdownBadgeTextToday,
                    previewDaysRemaining < 0 && styles.countdownBadgeTextPast,
                  ]}
                >
                  {countdownBadgeText}
                </Text>
              </View>
            )}
          </View>

          {!effectiveFestivalId ? (
            <View style={styles.dateEditorWrap}>
              {!effectiveRitualId ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.inputLabel}>{t.planner.customTitleLabel}</Text>
                  <RNTextInput
                    value={customTitle}
                    onChangeText={setCustomTitle}
                    placeholder={t.planner.customTitlePlaceholder}
                    placeholderTextColor={colors.textMuted}
                    style={styles.textInput}
                  />
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <Text style={styles.inputLabel}>{t.planner.targetDateLabel}</Text>
                <RNTextInput
                  value={targetDateAd}
                  onChangeText={setTargetDateAd}
                  placeholder={t.planner.targetDatePlaceholder}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numbers-and-punctuation"
                  autoCapitalize="none"
                  style={styles.textInput}
                />
              </View>
            </View>
          ) : null}

          {/* Readiness Progress Bar */}
          <View style={styles.readinessBlock}>
            <View style={styles.readinessLabelRow}>
              <Text style={styles.readinessLabel}>{t.planner.readinessLabel}</Text>
              <Text style={styles.readinessValue}>{readinessDisplay}</Text>
            </View>
            <View style={styles.readinessTrack}>
              <View
                style={[styles.readinessFill, { width: `${readinessPercent}%` }]}
              />
            </View>
          </View>

          {/* Milestones Checklist */}
          {milestonesToShow.length > 0 ? (
            <View style={styles.milestonesWrap}>
              <Text style={styles.subHeading}>{t.planner.milestonesTitle}</Text>
              {milestonesToShow.map((milestone) => {
                const badge = getMilestoneBadgeStyle(milestone.status);
                const mTitle =
                  language === 'ne' ? milestone.title_ne : milestone.title_en;
                const mDesc =
                  language === 'ne'
                    ? milestone.description_ne
                    : milestone.description_en;
                const isPriestBusy = togglingMilestoneKey === 'priest_arranged';
                const isFinalBusy = togglingMilestoneKey === 'final_check_done';

                const handlePrimaryMilestoneTap = () => {
                  if (milestone.key === 'plan_scale') {
                    scrollToY(configSectionY.current);
                    return;
                  }
                  if (milestone.key === 'book_pandit') {
                    if (tracked?.pandit_booking_id) {
                      navigation.navigate('PanditBookingDetail', {
                        bookingId: tracked.pandit_booking_id,
                      });
                    } else {
                      navigation.navigate('Pandits');
                    }
                    return;
                  }
                  if (milestone.key === 'order_package') {
                    if (tracked?.is_package_ordered) {
                      navigation.navigate('Cart');
                    } else {
                      scrollToY(packageSectionY.current);
                    }
                    return;
                  }
                  if (milestone.key === 'final_fresh_check') {
                    handleToggleMilestoneField(
                      'final_check_done',
                      !Boolean(tracked?.final_check_done),
                    );
                  }
                };

                return (
                  <View
                    key={milestone.key}
                    style={[
                      styles.milestoneCard,
                      milestone.completed && styles.milestoneCardDone,
                    ]}
                  >
                    <Pressable
                      onPress={handlePrimaryMilestoneTap}
                      accessibilityRole="button"
                      accessibilityLabel={`${mTitle}. ${mDesc}`}
                      style={({ pressed }) => [
                        styles.milestoneMainRow,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <AppIcon
                        name={milestone.completed ? 'check-circle' : 'clock'}
                        size={ICON_SIZES.md}
                        color={
                          milestone.completed ? colors.success : colors.secondary
                        }
                        style={styles.milestoneIcon}
                      />
                      <View style={styles.milestoneTextCol}>
                        <Text style={styles.milestoneTitle}>{mTitle}</Text>
                        <Text style={styles.milestoneDesc}>{mDesc}</Text>
                      </View>
                      <View
                        style={[
                          styles.milestoneStatusPill,
                          { backgroundColor: badge.bg },
                        ]}
                      >
                        <Text
                          style={[styles.milestoneStatusText, { color: badge.fg }]}
                        >
                          {badge.label}
                        </Text>
                      </View>
                      <AppIcon
                        name="chevron-right"
                        size={ICON_SIZES.sm}
                        color={colors.textSecondary}
                      />
                    </Pressable>

                    {/* Contextual Interactive Action Pills */}
                    <View style={styles.milestoneActionsRow}>
                      {milestone.key === 'plan_scale' ? (
                        <Pressable
                          onPress={() => scrollToY(configSectionY.current)}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.milestoneActionPill,
                            pressed && styles.pressedFade,
                          ]}
                        >
                          <Text style={styles.milestoneActionText}>
                            {t.planner.editConfigAction}
                          </Text>
                          <AppIcon
                            name="chevron-right"
                            size={ICON_SIZES.xs}
                            color={activeOnLightTint}
                          />
                        </Pressable>
                      ) : null}

                      {milestone.key === 'book_pandit' ? (
                        <>
                          <Pressable
                            onPress={() => {
                              if (tracked?.pandit_booking_id) {
                                navigation.navigate('PanditBookingDetail', {
                                  bookingId: tracked.pandit_booking_id,
                                });
                              } else {
                                navigation.navigate('Pandits');
                              }
                            }}
                            accessibilityRole="button"
                            style={({ pressed }) => [
                              styles.milestoneActionPill,
                              pressed && styles.pressedFade,
                            ]}
                          >
                            <Text style={styles.milestoneActionText}>
                              {tracked?.pandit_booking_id
                                ? t.planner.viewBookingAction
                                : t.planner.bookPanditAction}
                            </Text>
                            <AppIcon
                              name="chevron-right"
                              size={ICON_SIZES.xs}
                              color={activeOnLightTint}
                            />
                          </Pressable>

                          <Pressable
                            onPress={() =>
                              handleToggleMilestoneField(
                                'priest_arranged',
                                !Boolean(tracked?.priest_arranged),
                              )
                            }
                            disabled={isPriestBusy}
                            accessibilityRole="button"
                            style={({ pressed }) => [
                              styles.milestoneTogglePill,
                              tracked?.priest_arranged &&
                                styles.milestoneTogglePillActive,
                              pressed && styles.pressedFade,
                            ]}
                          >
                            <AppIcon
                              name={tracked?.priest_arranged ? 'check' : 'plus'}
                              size={ICON_SIZES.xs}
                              color={
                                tracked?.priest_arranged
                                  ? colors.textOnPrimary
                                  : colors.textPrimary
                              }
                            />
                            <Text
                              style={[
                                styles.milestoneToggleText,
                                tracked?.priest_arranged &&
                                  styles.milestoneToggleTextActive,
                              ]}
                            >
                              {tracked?.priest_arranged
                                ? t.planner.arrangedAction
                                : t.planner.markArrangedAction}
                            </Text>
                          </Pressable>
                        </>
                      ) : null}

                      {milestone.key === 'order_package' ? (
                        <Pressable
                          onPress={() => {
                            if (tracked?.is_package_ordered) {
                              navigation.navigate('Cart');
                            } else {
                              scrollToY(packageSectionY.current);
                            }
                          }}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.milestoneActionPill,
                            pressed && styles.pressedFade,
                          ]}
                        >
                          <Text style={styles.milestoneActionText}>
                            {tracked?.is_package_ordered
                              ? t.planner.viewCartAction
                              : t.planner.orderPackageAction}
                          </Text>
                          <AppIcon
                            name="chevron-right"
                            size={ICON_SIZES.xs}
                            color={activeOnLightTint}
                          />
                        </Pressable>
                      ) : null}

                      {milestone.key === 'final_fresh_check' ? (
                        <>
                          <Pressable
                            onPress={() =>
                              handleToggleMilestoneField(
                                'final_check_done',
                                !Boolean(tracked?.final_check_done),
                              )
                            }
                            disabled={isFinalBusy}
                            accessibilityRole="button"
                            style={({ pressed }) => [
                              styles.milestoneTogglePill,
                              tracked?.final_check_done &&
                                styles.milestoneTogglePillActive,
                              pressed && styles.pressedFade,
                            ]}
                          >
                            <AppIcon
                              name={tracked?.final_check_done ? 'check' : 'plus'}
                              size={ICON_SIZES.xs}
                              color={
                                tracked?.final_check_done
                                  ? colors.textOnPrimary
                                  : colors.textPrimary
                              }
                            />
                            <Text
                              style={[
                                styles.milestoneToggleText,
                                tracked?.final_check_done &&
                                  styles.milestoneToggleTextActive,
                              ]}
                            >
                              {tracked?.final_check_done
                                ? t.planner.doneAction
                                : t.planner.markDoneAction}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() =>
                              navigation.navigate('MainTabs', {
                                screen: 'MarketplaceTab',
                              })
                            }
                            accessibilityRole="button"
                            style={({ pressed }) => [
                              styles.milestoneActionPill,
                              pressed && styles.pressedFade,
                            ]}
                          >
                            <Text style={styles.milestoneActionText}>
                              {t.planner.browseShopAction}
                            </Text>
                            <AppIcon
                              name="chevron-right"
                              size={ICON_SIZES.xs}
                              color={activeOnLightTint}
                            />
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {tracked ? (
            <View style={styles.untrackRow}>
              <Button
                title={t.planner.untrackButton}
                variant="destructiveOutline"
                onPress={handleConfirmUntrack}
                loading={deleting}
                icon={
                  <AppIcon
                    name="trash"
                    size={ICON_SIZES.xs}
                    color={colors.errorDark}
                  />
                }
              />
            </View>
          ) : null}
        </Card>

        {/* 2. Smart Questions Configurator Card */}
        <View
          onLayout={(event) => {
            configSectionY.current = event.nativeEvent.layout.y;
          }}
        >
          <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.planner.configTitle}
            icon={
              <AppIcon name="auto-fix" size={ICON_SIZES.md} color={colors.primary} />
            }
          />

          {/* Guest Count Presets + Stepper */}
          <Text style={styles.inputLabel}>{t.planner.guestsQuestion}</Text>
          <View style={styles.presetRow}>
            {GUEST_PRESETS.map((preset) => {
              const active = guestCount === preset;
              const label =
                language === 'ne' ? toNepaliDigits(preset) : String(preset);
              return (
                <Pressable
                  key={preset}
                  onPress={() => updateGuestCount(preset)}
                  accessibilityRole="button"
                  style={[
                    styles.choicePill,
                    active && styles.choicePillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.choicePillText,
                      active && styles.choicePillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.guestStepperRow}>
            <Pressable
              onPress={() => updateGuestCount(guestCount - 1)}
              accessibilityRole="button"
              accessibilityLabel={t.planner.decreaseQty}
              style={({ pressed }) => [
                styles.stepperBtn,
                pressed && styles.pressedFade,
              ]}
            >
              <AppIcon name="minus" size={ICON_SIZES.sm} color={colors.primary} />
            </Pressable>

            <View style={styles.guestInputWrap}>
              <RNTextInput
                value={guestText}
                onChangeText={handleGuestTextChange}
                keyboardType="number-pad"
                style={styles.guestInput}
                accessibilityLabel={t.planner.guestsQuestion}
              />
              <Text style={styles.guestsUnitLabel}>
                {t.planner.guestsUnit.replace(
                  '{count}',
                  language === 'ne'
                    ? toNepaliDigits(guestCount)
                    : String(guestCount),
                )}
              </Text>
            </View>

            <Pressable
              onPress={() => updateGuestCount(guestCount + 1)}
              accessibilityRole="button"
              accessibilityLabel={t.planner.increaseQty}
              style={({ pressed }) => [
                styles.stepperBtn,
                pressed && styles.pressedFade,
              ]}
            >
              <AppIcon name="plus" size={ICON_SIZES.sm} color={colors.primary} />
            </Pressable>
          </View>

          {/* Space Size Selector */}
          <Text style={styles.inputLabel}>{t.planner.spaceSizeLabel}</Text>
          <View style={styles.spaceRow}>
            {SPACE_OPTIONS.map((sp) => {
              const active = spaceSize === sp;
              const label =
                sp === 'puja_room'
                  ? t.planner.spacePujaRoom
                  : sp === 'courtyard'
                    ? t.planner.spaceCourtyard
                    : t.planner.spaceFullHome;
              return (
                <Pressable
                  key={sp}
                  onPress={() => setSpaceSize(sp)}
                  accessibilityRole="button"
                  style={[
                    styles.spacePill,
                    active && styles.choicePillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.choicePillText,
                      active && styles.choicePillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* City Filter Chips */}
          <Text style={styles.inputLabel}>{t.planner.cityLabel}</Text>
          <View style={styles.cityRow}>
            {cityChoices.map((cityItem) => {
              const active =
                selectedCity.trim().toLowerCase() === cityItem.toLowerCase();
              const label = cityItem
                ? localizeCity(cityItem, language)
                : t.planner.allCities;
              return (
                <Pressable
                  key={cityItem || 'all'}
                  onPress={() => setSelectedCity(cityItem)}
                  accessibilityRole="button"
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text
                    style={[
                      styles.choicePillText,
                      active && styles.choicePillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Optional Max Budget */}
          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>{t.planner.budgetLabel}</Text>
            <RNTextInput
              value={budgetText}
              onChangeText={(raw) => setBudgetText(raw.replace(/[^0-9]/g, ''))}
              placeholder={t.planner.budgetPlaceholder}
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              style={styles.textInput}
            />
          </View>

          <Button
            title={t.planner.calculateCta}
            onPress={() => runCalculate()}
            loading={calculating}
            fullWidth
            icon={
              <AppIcon
                name="sparkle"
                size={ICON_SIZES.sm}
                color={colors.textOnPrimary}
              />
            }
          />
          </Card>
        </View>

        {/* 3. Saathi AI Tailored Advice Card */}
        {packageData?.ai_advice ? (
          <Card variant="default" padding="lg" style={styles.adviceCard}>
            <View style={styles.adviceHeader}>
              <View style={styles.adviceIconPill}>
                <AppIcon name="sparkle" size={ICON_SIZES.sm} color={colors.primary} />
              </View>
              <Text style={styles.adviceTitle}>{t.planner.aiAdviceTitle}</Text>
            </View>
            <Text style={styles.adviceBody}>
              {language === 'ne'
                ? packageData.ai_advice.ne
                : packageData.ai_advice.en}
            </Text>
          </Card>
        ) : null}

        {/* 4. 3-Tier Package Selector */}
        {tierPackages.length > 0 ? (
          <View style={styles.sectionBlock}>
            <SectionHeader
              title={t.planner.tiersTitle}
              icon={
                <AppIcon
                  name="package"
                  size={ICON_SIZES.md}
                  color={colors.secondary}
                />
              }
            />
            <View style={styles.tiersCol}>
              {tierPackages.map((pkg) => {
                const isSelected = pkg.tier === selectedTier;
                const pkgTitle = language === 'ne' ? pkg.title_ne : pkg.title_en;
                const pkgSummary =
                  language === 'ne' ? pkg.summary_ne : pkg.summary_en;
                const formattedTotal = formatCurrencyNPR(
                  pkg.total_amount,
                  t.marketplace.currencyPrefix,
                  language,
                );
                const countDisplay =
                  language === 'ne'
                    ? toNepaliDigits(pkg.item_count)
                    : String(pkg.item_count);
                const unitsDisplay =
                  language === 'ne'
                    ? toNepaliDigits(pkg.total_units)
                    : String(pkg.total_units);

                return (
                  <Pressable
                    key={pkg.tier}
                    onPress={() => setSelectedTier(pkg.tier)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.tierCard,
                      isSelected && styles.tierCardSelected,
                      pressed && styles.pressedFade,
                    ]}
                  >
                    <View style={styles.tierTopRow}>
                      <View style={styles.tierTitleWrap}>
                        <Text style={styles.tierTitle}>{pkgTitle}</Text>
                        <Text style={styles.tierMeta}>
                          {t.planner.tierItemsCount
                            .replace('{count}', countDisplay)
                            .replace('{units}', unitsDisplay)}
                        </Text>
                      </View>
                      <Text style={styles.tierPrice}>{formattedTotal}</Text>
                    </View>

                    <Text style={styles.tierSummary}>{pkgSummary}</Text>

                    <View style={styles.tierBadgesRow}>
                      {pkg.recommended ? (
                        <View style={styles.recommendedPill}>
                          <AppIcon
                            name="star-filled"
                            size={ICON_SIZES.xs}
                            color={colors.textOnSecondary}
                          />
                          <Text style={styles.recommendedPillText}>
                            {t.planner.recommendedBadge}
                          </Text>
                        </View>
                      ) : null}

                      {pkg.within_budget !== null ? (
                        <View
                          style={[
                            styles.budgetBadge,
                            pkg.within_budget
                              ? styles.budgetWithinBg
                              : styles.budgetOverBg,
                          ]}
                        >
                          <Text
                            style={[
                              styles.budgetBadgeText,
                              {
                                color: pkg.within_budget
                                  ? colors.success
                                  : colors.errorDark,
                              },
                            ]}
                          >
                            {pkg.within_budget
                              ? t.planner.withinBudget
                              : t.planner.overBudget}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 5. Itemized Smart Quantity Breakdown */}
        <View
          onLayout={(event) => {
            packageSectionY.current = event.nativeEvent.layout.y;
          }}
        >
          <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.planner.itemsTitle}
            icon={
              <AppIcon name="orders" size={ICON_SIZES.md} color={colors.primary} />
            }
          />

          {!activePackage || activePackage.items.length === 0 ? (
            <Text style={styles.emptyItemsHint}>{t.planner.emptyItemsHint}</Text>
          ) : (
            <View style={styles.itemsList}>
              {activePackage.items.map((item, idx) => {
                const itemName =
                  language === 'ne' ? item.name_ne || item.name : item.name;
                const reasonText =
                  language === 'ne' ? item.reason_ne : item.reason_en;
                const pillLabel = getScalingPillLabel(item.scaling_type, t.planner);
                const pillColors = getScalingPillColors(item.scaling_type);
                const unitPriceStr = formatCurrencyNPR(
                  item.unit_price,
                  t.marketplace.currencyPrefix,
                  language,
                );
                const lineTotalStr = formatCurrencyNPR(
                  item.line_total,
                  t.marketplace.currencyPrefix,
                  language,
                );
                const qtyStr =
                  language === 'ne'
                    ? toNepaliDigits(item.quantity)
                    : String(item.quantity);
                const shopMeta = [
                  item.shop_name,
                  item.shop_city ? localizeCity(item.shop_city, language) : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <View
                    key={`${item.product_id}-${idx}`}
                    style={[
                      styles.itemRow,
                      idx === activePackage.items.length - 1 && styles.itemRowLast,
                    ]}
                  >
                    <MarketplaceImage
                      uri={item.image_url}
                      categoryName={item.name}
                      style={styles.itemThumb}
                      iconSize={ICON_SIZES.md}
                    />

                    <View style={styles.itemBody}>
                      <Text numberOfLines={2} style={styles.itemName}>
                        {itemName}
                      </Text>

                      {shopMeta ? (
                        <Text numberOfLines={1} style={styles.itemShop}>
                          {shopMeta}
                        </Text>
                      ) : null}

                      <View
                        style={[
                          styles.scalingPill,
                          { backgroundColor: pillColors.bg },
                        ]}
                      >
                        <Text style={[styles.scalingPillText, { color: pillColors.fg }]}>
                          {pillLabel}
                        </Text>
                      </View>

                      <Text style={styles.reasonText}>
                        {t.planner.whyThisQuantity}: {reasonText}
                      </Text>

                      <View style={styles.itemBottomRow}>
                        <View>
                          <Text style={styles.unitCalcText}>
                            {t.planner.unitPriceTimesQty
                              .replace('{price}', unitPriceStr)
                              .replace('{qty}', qtyStr)}
                          </Text>
                          <Text style={styles.lineTotalText}>{lineTotalStr}</Text>
                        </View>

                        <View style={styles.qtyControl}>
                          <Pressable
                            onPress={() =>
                              handleAdjustItemQuantity(item.product_id, -1)
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`${t.planner.decreaseQty}: ${itemName}`}
                            style={({ pressed }) => [
                              styles.qtyBtn,
                              pressed && styles.pressedFade,
                            ]}
                          >
                            <AppIcon
                              name="minus"
                              size={ICON_SIZES.xs}
                              color={colors.primary}
                            />
                          </Pressable>

                          <Text style={styles.qtyValue}>{qtyStr}</Text>

                          <Pressable
                            onPress={() =>
                              handleAdjustItemQuantity(item.product_id, 1)
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`${t.planner.increaseQty}: ${itemName}`}
                            style={({ pressed }) => [
                              styles.qtyBtn,
                              pressed && styles.pressedFade,
                            ]}
                          >
                            <AppIcon
                              name="plus"
                              size={ICON_SIZES.xs}
                              color={colors.primary}
                            />
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          </Card>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <View
        style={[
          styles.stickyBar,
          { paddingBottom: Math.max(insets.bottom, SPACING.sm) },
        ]}
      >
        <View style={styles.stickySummaryRow}>
          <Text style={styles.stickySummaryTier}>
            {getLocalizedTierShortLabel(selectedTier, language)}
          </Text>
          <Text style={styles.stickySummaryTotal}>
            {activePackage
              ? formatCurrencyNPR(
                  activePackage.total_amount,
                  t.marketplace.currencyPrefix,
                  language,
                )
              : formatCurrencyNPR(0, t.marketplace.currencyPrefix, language)}
          </Text>
        </View>

        <View style={styles.stickyButtonsRow}>
          <View style={styles.stickyBtnSaveWrap}>
            <Button
              title={t.planner.savePlanCta}
              variant="secondary"
              onPress={handleSavePlan}
              loading={saving}
              disabled={ordering}
              fullWidth
              style={styles.stickyBtn}
              textStyle={styles.stickyBtnText}
            />
          </View>
          <View style={styles.stickyBtnCartWrap}>
            <Button
              title={t.planner.addToCartShortCta}
              variant="primary"
              onPress={handleAddPackageToCart}
              loading={ordering}
              disabled={saving || !activePackage || activePackage.items.length === 0}
              fullWidth
              style={styles.stickyBtn}
              textStyle={styles.stickyBtnText}
              icon={
                <AppIcon
                  name="cart"
                  size={ICON_SIZES.xs}
                  color={colors.textOnPrimary}
                />
              }
            />
          </View>
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: SPACING.md,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },
    sectionCard: {
      marginBottom: SPACING.md,
    },
    sectionBlock: {
      marginBottom: SPACING.md,
    },
    countdownHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    eventTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    eventTitle: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    dateSubtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
    countdownBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderRadius: BORDER_RADIUS.full,
      flexShrink: 0,
    },
    countdownUpcoming: {
      backgroundColor: colors.statusUpcomingBg,
    },
    countdownToday: {
      backgroundColor: colors.statusTodayBg,
    },
    countdownPast: {
      backgroundColor: colors.statusEndedBg,
    },
    countdownBadgeText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.statusUpcomingText,
    },
    countdownBadgeTextToday: {
      color: colors.statusTodayText,
    },
    countdownBadgeTextPast: {
      color: colors.statusEndedText,
    },
    dateEditorWrap: {
      marginBottom: SPACING.sm,
    },
    fieldGroup: {
      marginBottom: SPACING.md,
    },
    inputLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textSecondary,
      marginBottom: SPACING.xs,
    },
    textInput: {
      minHeight: TOUCH_TARGET.min,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
    },
    readinessBlock: {
      marginBottom: SPACING.md,
    },
    readinessLabelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.xs,
    },
    readinessLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    readinessValue: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    readinessTrack: {
      height: 8,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      overflow: 'hidden',
    },
    readinessFill: {
      height: '100%',
      backgroundColor: colors.success,
      borderRadius: BORDER_RADIUS.full,
    },
    milestonesWrap: {
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
      paddingTop: SPACING.md,
      gap: SPACING.sm,
    },
    subHeading: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    milestoneCard: {
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.sm,
      gap: SPACING.xs,
    },
    milestoneCardDone: {
      borderColor: colors.success,
    },
    milestoneMainRow: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    milestoneIcon: {
      flexShrink: 0,
    },
    milestoneTextCol: {
      flex: 1,
      minWidth: 0,
    },
    milestoneTitle: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    milestoneDesc: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    milestoneStatusPill: {
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderRadius: BORDER_RADIUS.full,
      flexShrink: 0,
    },
    milestoneStatusText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
    },
    milestoneActionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      paddingLeft: ICON_SIZES.md + SPACING.sm,
    },
    milestoneActionPill: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
    },
    milestoneActionText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    milestoneTogglePill: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    milestoneTogglePillActive: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    milestoneToggleText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    milestoneToggleTextActive: {
      color: colors.textOnPrimary,
    },
    untrackRow: {
      marginTop: SPACING.md,
      alignItems: 'flex-start',
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.sm,
    },
    choicePill: {
      minHeight: 40,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    choicePillActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    choicePillText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    choicePillTextActive: {
      color: colors.textOnPrimary,
    },
    guestStepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    stepperBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
    },
    guestInputWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: TOUCH_TARGET.min,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      justifyContent: 'space-between',
    },
    guestInput: {
      minWidth: 52,
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    guestsUnitLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    spaceRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    spacePill: {
      minHeight: 42,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    cityRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    adviceCard: {
      marginBottom: SPACING.md,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.medallionRing,
      backgroundColor: colors.surface,
    },
    adviceHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.xs,
    },
    adviceIconPill: {
      width: 32,
      height: 32,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    adviceTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    adviceBody: {
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      lineHeight: 22,
    },
    tiersCol: {
      gap: SPACING.sm,
    },
    tierCard: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.md,
      ...SHADOWS.sm,
    },
    tierCardSelected: {
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceElevated : colors.primaryLight,
    },
    tierTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    tierTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    tierTitle: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    tierMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    tierPrice: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    tierSummary: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
    tierBadgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginTop: SPACING.sm,
    },
    recommendedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.secondary,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderRadius: BORDER_RADIUS.full,
    },
    recommendedPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnSecondary,
    },
    budgetBadge: {
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderRadius: BORDER_RADIUS.full,
    },
    budgetWithinBg: {
      backgroundColor: colors.successLight,
    },
    budgetOverBg: {
      backgroundColor: colors.errorLight,
    },
    budgetBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
    },
    emptyItemsHint: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    itemsList: {
      gap: SPACING.md,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.md,
      paddingBottom: SPACING.md,
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
    },
    itemRowLast: {
      paddingBottom: 0,
      borderBottomWidth: 0,
    },
    itemThumb: {
      width: 64,
      height: 64,
      borderRadius: BORDER_RADIUS.md,
      flexShrink: 0,
    },
    itemBody: {
      flex: 1,
      minWidth: 0,
    },
    itemName: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    itemShop: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    scalingPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderRadius: BORDER_RADIUS.full,
      marginTop: SPACING.xs,
    },
    scalingPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
    },
    reasonText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
    itemBottomRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: SPACING.sm,
      gap: SPACING.sm,
    },
    unitCalcText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    lineTotalText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    qtyControl: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    qtyBtn: {
      width: 40,
      height: 40,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qtyValue: {
      minWidth: 26,
      textAlign: 'center',
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    stickyBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.border,
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm,
      ...SHADOWS.lg,
    },
    stickySummaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.xs,
    },
    stickySummaryTier: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textSecondary,
    },
    stickySummaryTotal: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    stickyButtonsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    stickyBtnSaveWrap: {
      flex: 0.9,
    },
    stickyBtnCartWrap: {
      flex: 1.35,
    },
    stickyBtn: {
      height: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 0,
    },
    stickyBtnText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
