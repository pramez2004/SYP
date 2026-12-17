import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { isAxiosError } from 'axios';
import { uuid } from 'expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  AppIcon,
  Button,
  Card,
  ErrorState,
  SectionHeader,
  SkeletonCard,
  TextInput,
} from '../components/ui';
import { API_ENDPOINTS, APP_CONFIG } from '../constants/config';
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
import PaginationFooter from '../components/ui/PaginationFooter';
import { usePagedCollection } from '../hooks/usePagedCollection';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { isAuthSessionCurrent } from '../services/apiClient';
import {
  checkPanditInterval,
  createPanditBooking,
  fetchPanditDetail,
  isValidKathmanduBookingInterval,
} from '../services/panditService';
import {
  LifeRitualSummary,
  PanditBookingType,
  PanditDetail,
  PanditServiceMode,
} from '../types/api';
import { getKathmanduTodayIso, toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import {
  getLocalizedPanditBio,
  getLocalizedPanditName,
  getPanditTraditionLabel,
} from '../utils/panditUtils';

export default function PanditDetailScreen(props: any) {
  const { authSession } = useAuth();
  return <PanditDetailContent key={`${authSession}:${props.route.params.panditId}`} {...props} />;
}

function PanditDetailContent({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { panditId, preselectedRitualId } = route.params;
  const { user, authSession } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [pandit, setPandit] = useState<PanditDetail | null>(null);
  const ritualList = usePagedCollection<LifeRitualSummary>(API_ENDPOINTS.RITUALS, {}, { resource: panditId });
  const rituals = ritualList.items;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Booking Request Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [bookingType, setBookingType] = useState<PanditBookingType>('ceremony');
  const [selectedRitualId, setSelectedRitualId] = useState<number | null>(
    preselectedRitualId ?? null,
  );
  const [customRitualName, setCustomRitualName] = useState('');
  const [serviceMode, setServiceMode] = useState<PanditServiceMode>('home_visit');
  const [preferredDateAd, setPreferredDateAd] = useState(getKathmanduTodayIso);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [city, setCity] = useState(user?.city || APP_CONFIG.SUPPORTED_CITIES[0]);
  const [address, setAddress] = useState(user?.address || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone_number || '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const requestRef = useRef<{ body: string; key: string } | null>(null);
  const submittingRef = useRef(false);

  const eligible = user?.role === 'customer' && pandit?.is_verified && pandit.is_available;
  const canRequest = (type: PanditBookingType) => Boolean(eligible && pandit &&
    Number(type === 'consultation' ? pandit.consultation_fee : pandit.ceremony_base_fee) > 0);
  const day = preferredDateAd.trim();
  const from = startTime.trim();
  const until = endTime.trim();
  const valid = isValidKathmanduBookingInterval(day, from, until);
  const [attempt, retry] = useState(0);
  const intervalKey = JSON.stringify([day, from, until, attempt, modalVisible]);
  const [check, setCheck] = useState<{
    key: string; result: 'open' | 'busy' | 'failed' | 'closed';
  }>();
  const availability = check?.key === intervalKey ? check.result : 'checking';

  useEffect(() => {
    setCheck(undefined);
    if (!eligible || !modalVisible || !valid) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await checkPanditInterval(panditId, {
          preferred_date_ad: day, start_time: from, end_time: until,
        }, authSession, controller.signal);
        if (!controller.signal.aborted && isAuthSessionCurrent(authSession)) {
          setCheck({ key: intervalKey, result });
        }
      } catch (error) {
        if (!controller.signal.aborted && isAuthSessionCurrent(authSession)) {
          setCheck({ key: intervalKey, result: isAxiosError(error) && error.response?.status === 404 ? 'closed' : 'failed' });
        }
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [authSession, day, eligible, from, intervalKey, modalVisible, panditId, until, valid]);

  const loadData = useCallback(async () => {
    setErrorMessage('');
    try {
      const detailData = await fetchPanditDetail(panditId, authSession);
      if (!isAuthSessionCurrent(authSession)) return;
      setPandit(detailData);
    } catch (error) {
      if (!isAuthSessionCurrent(authSession)) return;
      setErrorMessage(
        isAxiosError(error) && error.response?.status === 404
          ? t.pandits.closed
          : extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authSession, panditId, t.common.loadFailed, t.common.networkError, t.pandits.closed]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    void ritualList.refresh();
    loadData();
  };

  const openBookingModal = (type: PanditBookingType) => {
    if (!canRequest(type)) return;
    setBookingType(type);
    if (type === 'consultation') {
      setServiceMode('online');
    } else {
      setServiceMode('home_visit');
    }
    if (preselectedRitualId) {
      setSelectedRitualId(preselectedRitualId);
    }
    setFormError('');
    setModalVisible(true);
  };

  const handleSubmitBooking = async () => {
    if (!pandit || user?.role !== 'customer' || submittingRef.current || !isAuthSessionCurrent(authSession)) return;
    if (!canRequest(bookingType) || availability !== 'open') return;
    const cleanDate = preferredDateAd.trim();
    const start = startTime.trim();
    const end = endTime.trim();
    if (!isValidKathmanduBookingInterval(cleanDate, start, end) || cleanDate < getKathmanduTodayIso()) {
      setFormError(t.pandits.invalidInterval);
      return;
    }
    if (!city.trim()) {
      setFormError(t.common.required);
      return;
    }

    const payload = {
      pandit: pandit.id,
      life_ritual: selectedRitualId,
      custom_ritual_name: customRitualName.trim(),
      booking_type: bookingType,
      service_mode: serviceMode,
      preferred_date_ad: cleanDate,
      start_time: start,
      end_time: end,
      city: city.trim(),
      address: address.trim(),
      customer_phone: customerPhone.trim(),
      notes: notes.trim(),
    };
    submittingRef.current = true;
    setSubmitting(true);
    setFormError('');
    try {
      const body = JSON.stringify(payload);
      if (requestRef.current?.body !== body) {
        requestRef.current = { body, key: uuid.v4() };
      }
      const created = await createPanditBooking(payload, requestRef.current.key, authSession);
      if (!isAuthSessionCurrent(authSession) || !navigation.isFocused()) return;
      requestRef.current = null;
      setModalVisible(false);
      navigation.navigate('PanditBookingDetail', { bookingId: created.id });
    } catch (error) {
      if (!isAuthSessionCurrent(authSession)) return;
      setFormError(extractReadableError(error, t.common.error, t.common.networkError));
    } finally {
      submittingRef.current = false;
      if (isAuthSessionCurrent(authSession)) setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View
          style={styles.skeletonWrap}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t.common.loading}
          accessibilityState={{ busy: true }}
        >
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  if (errorMessage || !pandit) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={loadData}
          retrying={refreshing}
        />
        <Button title={t.pandits.findAnother} onPress={() => navigation.navigate('Pandits')} />
      </View>
    );
  }

  const displayName = getLocalizedPanditName(pandit, language);
  const bio = getLocalizedPanditBio(pandit, language);
  const traditionLabel = getPanditTraditionLabel(
    pandit.tradition,
    t.pandits.traditions,
  );
  const cityLabel = localizeCity(pandit.city, language);
  const expText = t.pandits.yearsExp.replace(
    '{years}',
    language === 'ne'
      ? toNepaliDigits(pandit.years_experience)
      : String(pandit.years_experience),
  );
  const ratingText =
    language === 'ne'
      ? toNepaliDigits(pandit.average_rating)
      : pandit.average_rating;
  const reviewCountText =
    language === 'ne'
      ? toNepaliDigits(pandit.total_reviews)
      : String(pandit.total_reviews);

  const estimatedFee = bookingType === 'consultation'
    ? pandit.consultation_fee
    : pandit.ceremony_base_fee;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + 110 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Header Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroMedallion}>
              <AppIcon name="hands-pray" size={ICON_SIZES.xl} color={colors.secondary} />
            </View>
            <View style={styles.heroInfoCol}>
              <Text accessibilityRole="header" style={styles.panditName}>
                {displayName}
              </Text>
              {pandit.qualification ? (
                <Text style={styles.qualificationText}>{pandit.qualification}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.badgesRow}>
            {pandit.is_verified ? (
              <View style={styles.verifiedBadge}>
                <AppIcon name="verified" size={ICON_SIZES.xs} color={colors.success} />
                <Text style={styles.verifiedBadgeText}>{t.pandits.verifiedPandit}</Text>
              </View>
            ) : null}
            <View style={styles.traditionPill}>
              <Text style={styles.traditionPillText}>{traditionLabel}</Text>
            </View>
            <View style={styles.ratingPill}>
              <AppIcon name="star-filled" size={ICON_SIZES.xs} color={colors.accent} />
              <Text style={styles.ratingPillText}>
                {ratingText} ({reviewCountText})
              </Text>
            </View>
            <View style={styles.metaPill}>
              <AppIcon name="clock" size={ICON_SIZES.xs} color={colors.textSecondary} />
              <Text style={styles.metaPillText}>{expText}</Text>
            </View>
          </View>

          <View style={styles.metaRows}>
            <View style={styles.metaRow}>
              <AppIcon name="pin" size={ICON_SIZES.sm} color={colors.secondary} />
              <Text style={styles.metaRowText}>
                {cityLabel}
                {pandit.address ? ` · ${pandit.address}` : ''}
              </Text>
            </View>
            {pandit.languages.length > 0 ? (
              <View style={styles.metaRow}>
                <AppIcon name="globe" size={ICON_SIZES.sm} color={colors.textSecondary} />
                <Text style={styles.metaRowText}>
                  {t.pandits.languages}: {pandit.languages.join(', ')}
                </Text>
              </View>
            ) : null}
            {pandit.service_areas.length > 0 ? (
              <View style={styles.metaRow}>
                <AppIcon
                  name="map-marker-path"
                  size={ICON_SIZES.sm}
                  color={colors.textSecondary}
                />
                <Text style={styles.metaRowText}>
                  {t.pandits.serviceAreas}:{' '}
                  {pandit.service_areas
                    .map((area) => localizeCity(area, language))
                    .join(', ')}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        {/* Transparent Fees & Mediation Card */}
        <Card variant="outlined" padding="lg" style={styles.mediationCard}>
          <SectionHeader
            title={t.pandits.mediationNoticeTitle}
            icon={<AppIcon name="shield-check" size={ICON_SIZES.md} color={colors.primary} />}
          />

          <View style={styles.feesGrid}>
            <View style={styles.feeMetricCard}>
              <Text style={styles.feeMetricLabel}>{t.pandits.consultationFee}</Text>
              <Text style={styles.feeMetricValue}>
                {formatCurrencyNPR(
                  pandit.consultation_fee,
                  t.marketplace.currencyPrefix,
                  language,
                )}
              </Text>
            </View>

            <View style={styles.feeMetricCard}>
              <Text style={styles.feeMetricLabel}>{t.pandits.ceremonyFee}</Text>
              <Text style={styles.feeMetricValue}>
                {formatCurrencyNPR(
                  pandit.ceremony_base_fee,
                  t.marketplace.currencyPrefix,
                  language,
                )}
              </Text>
            </View>
          </View>

          <Text style={styles.mediationNote}>{t.pandits.mediationNoticeBody}</Text>
        </Card>

        {/* Specialties Card */}
        {pandit.specialties.length > 0 ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.pandits.specialties}
              icon={<AppIcon name="flame" size={ICON_SIZES.md} color={colors.secondary} />}
            />
            <View style={styles.specialtyChipsWrap}>
              {pandit.specialties.map((sp) => (
                <Pressable
                  key={sp.id}
                  onPress={() => navigation.navigate('RitualDetail', { slug: sp.slug })}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.specialtyChip,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <Text style={styles.specialtyChipText}>
                    {language === 'ne' ? sp.name_ne : sp.name_en}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        {/* Bio Card */}
        {bio ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.pandits.aboutPandit}
              icon={<AppIcon name="book" size={ICON_SIZES.md} color={colors.secondary} />}
            />
            <Text style={styles.bioText}>{bio}</Text>
          </Card>
        ) : null}

        {/* Customer Reviews */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.pandits.reviewsTitle}
            icon={<AppIcon name="star" size={ICON_SIZES.md} color={colors.secondary} />}
          />
          {pandit.reviews.length === 0 ? (
            <Text style={styles.noReviewsText}>{t.pandits.noReviews}</Text>
          ) : (
            <View style={styles.reviewsList}>
              {pandit.reviews.map((rev) => (
                <View key={rev.id} style={styles.reviewItem}>
                  <View style={styles.reviewTopRow}>
                    <Text style={styles.reviewerName}>{rev.customer_name}</Text>
                    <View style={styles.reviewStars}>
                      <AppIcon
                        name="star-filled"
                        size={ICON_SIZES.xs}
                        color={colors.accent}
                      />
                      <Text style={styles.reviewRatingVal}>
                        {language === 'ne'
                          ? toNepaliDigits(rev.rating)
                          : rev.rating}
                        /5
                      </Text>
                    </View>
                  </View>
                  {rev.comment ? (
                    <Text style={styles.reviewComment}>{rev.comment}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Sticky Bottom Actions */}
      <View
        style={[
          styles.stickyFooter,
          { paddingBottom: Math.max(insets.bottom, SPACING.sm) },
        ]}
      >
        {!eligible ? (
          <Text style={styles.fieldLabel}>
            {user?.role === 'customer' ? t.pandits.closed : t.pandits.customerOnly}
          </Text>
        ) : (
          <>
            <View style={styles.footerBtnHalf}>
              <Button
                title={t.pandits.requestConsultation}
                disabled={!canRequest('consultation')}
                onPress={() => openBookingModal('consultation')}
                variant="secondary"
                fullWidth
              />
            </View>
            <View style={styles.footerBtnHalf}>
              <Button
                title={t.pandits.bookCeremony}
                disabled={!canRequest('ceremony')}
                onPress={() => openBookingModal('ceremony')}
                variant="primary"
                fullWidth
              />
            </View>
          </>
        )}
      </View>

      {/* Booking Request Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => { if (!submittingRef.current) setModalVisible(false); }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, SPACING.lg) },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>{t.pandits.bookingModalTitle}</Text>
              <Pressable
                onPress={() => setModalVisible(false)}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                style={({ pressed }) => [
                  styles.modalCloseBtn,
                  pressed && styles.pressedFade,
                ]}
              >
                <AppIcon name="close" size={ICON_SIZES.md} color={colors.textPrimary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <FeedbackBanner message={formError} variant="error" />

              {/* Booking Type */}
              <Text style={styles.fieldLabel}>{t.pandits.bookingTypeLabel}</Text>
              <View style={styles.optionsRow}>
                {(['consultation', 'ceremony'] as PanditBookingType[]).map((type) => {
                  const active = bookingType === type;
                  return (
                    <Pressable
                      key={type}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active, disabled: submitting || !canRequest(type) }}
                      disabled={submitting || !canRequest(type)}
                      onPress={() => setBookingType(type)}
                      style={[styles.optionPill, active && styles.optionPillActive]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.optionPillText,
                          active && styles.optionPillTextActive,
                        ]}
                      >
                        {type === 'consultation'
                          ? t.pandits.bookingTypeConsultation
                          : t.pandits.bookingTypeCeremony}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Service Mode */}
              <Text style={styles.fieldLabel}>{t.pandits.serviceMode}</Text>
              <View style={styles.optionsRow}>
                {(['home_visit', 'online'] as PanditServiceMode[]).map((mode) => {
                  const active = serviceMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setServiceMode(mode)}
                      style={[styles.optionPill, active && styles.optionPillActive]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.optionPillText,
                          active && styles.optionPillTextActive,
                        ]}
                      >
                        {mode === 'home_visit'
                          ? t.pandits.homeVisit
                          : t.pandits.onlineMode}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Select Life Ritual */}
              {(rituals.length > 0 || ritualList.loading
                || ritualList.refreshing || ritualList.initialError || ritualList.refreshError) ? (
                <View style={styles.fieldBlock}>
                  <Text style={styles.fieldLabel}>{t.pandits.selectRitual}</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalChoices}
                  >
                    <Pressable
                      onPress={() => setSelectedRitualId(null)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedRitualId === null }}
                      style={[
                        styles.chipChoice,
                        selectedRitualId === null && styles.optionPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionPillText,
                          selectedRitualId === null && styles.optionPillTextActive,
                        ]}
                      >
                        {t.pandits.noneRitualOption}
                      </Text>
                    </Pressable>
                    {rituals.map((r) => {
                      const active = selectedRitualId === r.id;
                      return (
                        <Pressable
                          key={r.id}
                          onPress={() => setSelectedRitualId(r.id)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          style={[styles.chipChoice, active && styles.optionPillActive]}
                        >
                          <Text
                            style={[
                              styles.optionPillText,
                              active && styles.optionPillTextActive,
                            ]}
                          >
                            {language === 'ne' ? r.name_ne : r.name_en}
                          </Text>
                        </Pressable>
                      );
                    })}
                    <PaginationFooter list={ritualList} section={t.pandits.selectRitual} compact />
                  </ScrollView>
                </View>
              ) : null}

              <TextInput
                label={t.pandits.customRitualOptional}
                placeholder={t.pandits.customRitualPlaceholder}
                value={customRitualName}
                onChangeText={setCustomRitualName}
                editable={!submitting}
              />

              <TextInput
                label={t.pandits.preferredDate}
                placeholder={t.pandits.datePlaceholder}
                value={preferredDateAd}
                onChangeText={setPreferredDateAd}
                required
                editable={!submitting}
              />

              <TextInput
                label={t.pandits.appointmentStart}
                placeholder={t.pandits.timePlaceholder}
                value={startTime}
                onChangeText={setStartTime}
                required
                editable={!submitting}
              />
              <TextInput
                label={t.pandits.appointmentEnd}
                placeholder={t.pandits.timePlaceholder}
                value={endTime}
                onChangeText={setEndTime}
                required
                editable={!submitting}
              />

              <Text style={styles.fieldLabel} accessibilityLiveRegion="polite">
                {!valid ? t.pandits.invalidInterval : t.pandits.interval[availability]}
              </Text>
              {valid && availability !== 'checking' && availability !== 'open' && (
                <Button title={t.common.retry} variant="secondary" onPress={() => retry(n => n + 1)} />
              )}

              {/* City */}
              <Text style={styles.fieldLabel}>{t.pandits.cityLabel}</Text>
              <View style={styles.optionsRow}>
                {APP_CONFIG.SUPPORTED_CITIES.map((c) => {
                  const active = city.toLowerCase() === c.toLowerCase();
                  return (
                    <Pressable
                      key={c}
                      onPress={() => setCity(c)}
                      style={[styles.optionPill, active && styles.optionPillActive]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.optionPillText,
                          active && styles.optionPillTextActive,
                        ]}
                      >
                        {localizeCity(c, language)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                label={t.pandits.addressLabel}
                placeholder={t.pandits.addressPlaceholder}
                value={address}
                onChangeText={setAddress}
                editable={!submitting}
              />

              <TextInput
                label={t.pandits.phoneLabel}
                placeholder={t.pandits.phonePlaceholder}
                value={customerPhone}
                onChangeText={setCustomerPhone}
                keyboardType="phone-pad"
                editable={!submitting}
              />

              <TextInput
                label={t.pandits.notesLabel}
                placeholder={t.pandits.notesPlaceholder}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={2}
                editable={!submitting}
              />

              <View style={styles.ledgerPreviewBox}>
                <View style={styles.ledgerRow}>
                  <Text style={styles.ledgerLabel}>{t.pandits.estimatedFee}</Text>
                  <Text style={styles.ledgerVal}>
                    {formatCurrencyNPR(estimatedFee, t.marketplace.currencyPrefix, language)}
                  </Text>
                </View>
                <Text style={styles.fieldLabel}>{t.pandits.requestTimingNote}</Text>
              </View>

              <Button
                title={t.pandits.submitBooking}
                onPress={handleSubmitBooking}
                variant="primary"
                fullWidth
                loading={submitting}
                disabled={submitting || !valid || availability !== 'open' || !canRequest(bookingType)}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    skeletonWrap: {
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    content: {
      padding: SPACING.md,
    },
    sectionCard: {
      marginBottom: SPACING.md,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
    },
    heroMedallion: {
      width: 60,
      height: 60,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    heroInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    panditName: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
    },
    qualificationText: {
      ...TYPOGRAPHY.body,
      color: colors.secondary,
      fontWeight: FONT_WEIGHTS.semibold,
      marginTop: 2,
    },
    badgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginTop: SPACING.md,
    },
    verifiedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.successLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    verifiedBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.success,
    },
    traditionPill: {
      backgroundColor: colors.medallionBg,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    traditionPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.accent : colors.secondary,
    },
    ratingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    ratingPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    metaPillText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    metaRows: {
      gap: SPACING.xs,
      marginTop: SPACING.md,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    metaRowText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    mediationCard: {
      marginBottom: SPACING.md,
      borderColor: colors.medallionRing,
      backgroundColor: colors.surface,
    },
    feesGrid: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    feeMetricCard: {
      flex: 1,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.sm,
    },
    feeMetricLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    feeMetricValue: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
      marginTop: 2,
    },
    mediationNote: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    specialtyChipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    specialtyChip: {
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    specialtyChipText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    bioText: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
    },
    noReviewsText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    reviewsList: {
      gap: SPACING.sm,
    },
    reviewItem: {
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
      paddingBottom: SPACING.sm,
    },
    reviewTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    reviewerName: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    reviewStars: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    reviewRatingVal: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    reviewComment: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: 4,
    },
    stickyFooter: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm,
      backgroundColor: colors.surface,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
      ...SHADOWS.lg,
    },
    footerBtnHalf: {
      flex: 1,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'flex-end',
    },
    modalSheet: {
      maxHeight: '90%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: BORDER_RADIUS.xl,
      borderTopRightRadius: BORDER_RADIUS.xl,
      padding: SPACING.lg,
    },
    modalHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: SPACING.md,
    },
    modalTitle: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      flex: 1,
    },
    modalCloseBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fieldLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    fieldBlock: {
      marginBottom: SPACING.md,
    },
    horizontalChoices: {
      flexDirection: 'row',
      gap: SPACING.xs,
    },
    optionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    optionPill: {
      minHeight: TOUCH_TARGET.min,
      flex: 1,
      minWidth: 96,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.sm,
    },
    chipChoice: {
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
    },
    optionPillActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    optionPillText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    optionPillTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    ledgerPreviewBox: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.md,
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    ledgerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    ledgerLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    ledgerVal: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
