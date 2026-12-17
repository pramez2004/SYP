import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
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
  fetchPanditBookingDetail,
  formatKathmanduBookingDateTime,
  formatKathmanduBookingInterval,
  getPanditBookingDisplayState,
  performPanditBookingAction,
  sendBookingMessage,
  submitPanditReview,
} from '../services/panditService';
import { PanditBookingAction, PanditBookingDetail, PanditProposePayload } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import {
  getLocalizedPanditName,
  getPanditBookingStatusStyle,
} from '../utils/panditUtils';

export default function PanditBookingDetailScreen(props: any) {
  const { authSession } = useAuth();
  return <PanditBookingDetailContent key={`${authSession}:${props.route.params.bookingId}`} {...props} />;
}

function PanditBookingDetailContent({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { bookingId } = route.params;
  const { user, authSession } = useAuth();
  const isFocused = useIsFocused();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [booking, setBooking] = useState<PanditBookingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [mutating, setMutating] = useState(false);
  const mutationInFlight = useRef(false);
  const messageInFlight = useRef(false);
  const loadVersion = useRef(0);

  // Mediated chat state
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Propose modal (Pandit)
  const [proposeVisible, setProposeVisible] = useState(false);
  const [propSaitNote, setPropSaitNote] = useState('');
  const [propFee, setPropFee] = useState('');
  const [propMsg, setPropMsg] = useState('');

  // Review state (Customer)
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const loadBooking = useCallback(async () => {
    const version = ++loadVersion.current;
    const isCurrent = () => version === loadVersion.current && isAuthSessionCurrent(authSession);
    try {
      const data = await fetchPanditBookingDetail(bookingId, authSession);
      if (!isCurrent()) return;
      setErrorMessage('');
      setBooking(data);
    } catch (error) {
      if (!isCurrent()) return;
      setErrorMessage(extractReadableError(error, t.common.loadFailed, t.common.networkError));
    } finally {
      if (isCurrent()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [authSession, bookingId, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    if (!isFocused) return;
    void loadBooking();
    const stateListener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !mutationInFlight.current) void loadBooking();
    });
    return () => {
      loadVersion.current += 1;
      stateListener.remove();
    };
  }, [isFocused, loadBooking]);

  const refreshAt = booking?.review_required ? null
    : booking?.lifecycle_state === 'accepted' ? booking.hold_expires_at
    : booking?.lifecycle_state === 'confirmed' ? booking.scheduled_end_at
    : null;
  useEffect(() => {
    if (!isFocused || !refreshAt) return;
    const delay = Date.parse(refreshAt) - Date.now();
    if (!Number.isFinite(delay) || delay > 2_147_483_000) return;
    const timer = setTimeout(() => {
      if (!mutationInFlight.current) void loadBooking();
    }, Math.max(0, delay) + 100);
    return () => clearTimeout(timer);
  }, [isFocused, loadBooking, refreshAt]);

  const onRefresh = () => {
    if (mutationInFlight.current) return;
    setRefreshing(true);
    setActionError('');
    setActionSuccess('');
    loadBooking();
  };

  const handleCallPhone = async (phone: string) => {
    const cleaned = phone.replace(/[^\d+]/g, '');
    if (!cleaned) {
      Alert.alert(t.common.error, t.marketplace.callFailed);
      return;
    }
    const url = `tel:${cleaned}`;
    try {
      const ok = await Linking.canOpenURL(url);
      if (!ok) {
        Alert.alert(t.common.error, t.marketplace.callFailed);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert(t.common.error, t.marketplace.callFailed);
    }
  };

  const handleSendMessage = async () => {
    const message = msgText.trim();
    if (!booking || !message || messageInFlight.current || !isAuthSessionCurrent(authSession)) return;
    messageInFlight.current = true;
    setSendingMsg(true);
    setActionError('');
    try {
      await sendBookingMessage(booking.id, message, authSession);
      if (!isAuthSessionCurrent(authSession)) return;
      setMsgText('');
      if (!mutationInFlight.current) await loadBooking();
    } catch (error) {
      if (isAuthSessionCurrent(authSession)) {
        setActionError(extractReadableError(error, t.common.error, t.common.networkError));
      }
    } finally {
      messageInFlight.current = false;
      if (isAuthSessionCurrent(authSession)) setSendingMsg(false);
    }
  };

  const openProposeModal = () => {
    if (!booking?.allowed_actions?.includes('propose')) return;
    setPropSaitNote(booking.confirmed_sait_note || '');
    setPropFee(booking.quoted_fee || '');
    setPropMsg('');
    setActionError('');
    setProposeVisible(true);
  };

  const runBookingAction = async (action: PanditBookingAction, proposal?: PanditProposePayload) => {
    if (!booking?.allowed_actions?.includes(action) || mutationInFlight.current
        || !isAuthSessionCurrent(authSession)) return;
    mutationInFlight.current = true;
    loadVersion.current += 1;
    setRefreshing(false);
    setMutating(true);
    setActionError('');
    setActionSuccess('');
    try {
      const updated = await performPanditBookingAction(booking.id, action, authSession, proposal);
      if (!isAuthSessionCurrent(authSession)) return;
      loadVersion.current += 1;
      setBooking(updated);
      setErrorMessage('');
      if (action === 'propose') setProposeVisible(false);
    } catch (error) {
      if (!isAuthSessionCurrent(authSession)) return;
      setActionError(extractReadableError(error, t.common.error, t.common.networkError));
      await loadBooking();
    } finally {
      mutationInFlight.current = false;
      if (isAuthSessionCurrent(authSession)) setMutating(false);
    }
  };

  const handleSendProposal = () => {
    const fee = propFee.trim();
    if (fee && (!/^\d{1,8}(?:\.\d{1,2})?$/.test(fee) || !/[1-9]/.test(fee))) {
      setActionError(t.seller.invalidPrice);
      return;
    }
    void runBookingAction('propose', {
      quoted_fee: fee || undefined,
      confirmed_sait_note: propSaitNote.trim(),
      message: propMsg.trim() || undefined,
    });
  };

  const confirmAction = (
    action: PanditBookingAction,
    title: string,
    body: string,
    destructive = false,
  ) => {
    if (!booking?.allowed_actions?.includes(action)) return;
    Alert.alert(title, body.replace('{code}', booking.booking_code), [
      { text: t.common.back, style: 'cancel' },
      {
        text: title,
        style: destructive ? 'destructive' : 'default',
        onPress: () => { void runBookingAction(action); },
      },
    ]);
  };

  const handleSubmitReview = async () => {
    if (!booking || mutationInFlight.current || !isAuthSessionCurrent(authSession)) return;
    mutationInFlight.current = true;
    setMutating(true);
    setActionError('');
    setActionSuccess('');
    try {
      await submitPanditReview(booking.id, { rating, comment: reviewComment.trim() }, authSession);
      if (!isAuthSessionCurrent(authSession)) return;
      setActionSuccess(t.pandits.reviewSubmittedSuccess);
      await loadBooking();
    } catch (error) {
      if (isAuthSessionCurrent(authSession)) {
        setActionError(extractReadableError(error, t.common.error, t.common.networkError));
      }
    } finally {
      mutationInFlight.current = false;
      if (isAuthSessionCurrent(authSession)) setMutating(false);
    }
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

  if (errorMessage || !booking) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={errorMessage || t.common.loadFailed}
          retryLabel={t.common.retry}
          onRetry={loadBooking}
          retrying={refreshing}
        />
      </View>
    );
  }

  const isPanditUser = user?.role === 'pandit';
  const isCustomerOwner = user?.role === 'customer' && user.id === booking.customer;
  const displayState = getPanditBookingDisplayState(booking);
  const startRebooking = () => {
    if (!isCustomerOwner || displayState !== 'expired' || !isAuthSessionCurrent(authSession)) return;
    if (!booking.can_rebook) {
      navigation.navigate('Pandits');
      return;
    }
    navigation.push('PanditDetail', {
      panditId: booking.pandit_summary.id,
      preselectedRitualId: booking.life_ritual ?? undefined,
    });
  };
  const statusStyle = getPanditBookingStatusStyle(
    displayState === 'expired' ? 'declined' : displayState === 'review' ? 'requested' : booking.status,
    colors,
    isDark,
  );
  const ritualTitle = booking.life_ritual_summary
    ? language === 'ne'
      ? booking.life_ritual_summary.name_ne
      : booking.life_ritual_summary.name_en
    : booking.custom_ritual_name ||
      (booking.booking_type === 'consultation'
        ? t.pandits.bookingTypeConsultation
        : t.pandits.bookingTypeCeremony);
  const panditName = getLocalizedPanditName(booking.pandit_summary, language);
  const customerName =
    booking.customer_summary.full_name || booking.customer_summary.username;
  const callPhone = isPanditUser
    ? booking.customer_phone || booking.customer_summary.phone_number
    : booking.pandit_summary.phone;
  const callLabel = isPanditUser ? t.pandits.callCustomer : t.pandits.callPandit;

  const allowed = displayState === 'review' ? [] : booking.allowed_actions ?? [];
  const canReview = isCustomerOwner && displayState === 'completed' && !booking.review;
  const exactInterval = booking.scheduled_start_at && booking.scheduled_end_at
    ? formatKathmanduBookingInterval(booking.scheduled_start_at, booking.scheduled_end_at, language)
    : null;
  const shownFee = booking.agreed_service_fee ?? booking.quoted_fee;
  const money = (amount: string | null) => amount == null
    ? t.pandits.unavailableValue
    : formatCurrencyNPR(amount, t.marketplace.currencyPrefix, language);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        keyboardShouldPersistTaps="handled"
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
        <FeedbackBanner message={actionError} variant="error" />
        <FeedbackBanner message={actionSuccess} variant="success" />

        {/* Status Header Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <View style={styles.statusHeaderRow}>
            <Text style={styles.bookingCodeText}>{booking.booking_code}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
              <Text accessibilityLiveRegion="polite" style={[styles.statusBadgeText, { color: statusStyle.fg }]}>
                {t.pandits.statuses[displayState]}
              </Text>
            </View>
          </View>

          <Text accessibilityRole="header" style={styles.ritualHeaderTitle}>
            {ritualTitle}
          </Text>
          <Text style={styles.modeSubText}>
            {booking.booking_type === 'consultation'
              ? t.pandits.bookingTypeConsultation
              : t.pandits.bookingTypeCeremony}{' '}
            ·{' '}
            {booking.service_mode === 'home_visit'
              ? t.pandits.homeVisit
              : t.pandits.onlineMode}
          </Text>

          {/* Party Info & Call Action */}
          <View style={styles.partyBox}>
            <View style={styles.partyInfoCol}>
              <Text style={styles.partyName}>
                {isPanditUser ? customerName : panditName}
              </Text>
              <Text style={styles.partyMeta}>
                {localizeCity(booking.city, language)}
                {booking.address ? ` · ${booking.address}` : ''}
              </Text>
            </View>
            {callPhone ? (
              <Pressable
                onPress={() => handleCallPhone(callPhone)}
                accessibilityRole="button"
                accessibilityLabel={`${callLabel}: ${callPhone}`}
                style={({ pressed }) => [
                  styles.callBtn,
                  pressed && styles.pressedFade,
                ]}
              >
                <AppIcon name="phone" size={ICON_SIZES.xs} color={activeOnLightTint} />
                <Text numberOfLines={1} style={styles.callBtnText}>
                  {callLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Card>

        <Card variant="outlined" padding="lg" style={styles.saitCard}>
          <SectionHeader
            title={booking.customer_confirmed_at ? t.pandits.confirmedAppointment : t.pandits.requestedAppointment}
            icon={<AppIcon name="clock" size={ICON_SIZES.md} color={colors.secondary} />}
          />
          <Text style={styles.saitDateText}>
            {exactInterval
              ? `${exactInterval} · ${t.pandits.nepalTime}`
              : booking.confirmed_date_ad || booking.preferred_date_ad}
          </Text>
          {displayState === 'accepted' && booking.hold_expires_at ? (
            <Text style={styles.saitPendingText}>
              {t.pandits.confirmBy.replace('{deadline}',
                formatKathmanduBookingDateTime(booking.hold_expires_at, language))}
            </Text>
          ) : null}
          {displayState === 'expired' ? (
            <>
              <Text style={styles.saitPendingText}>
                {booking.status === 'requested' ? t.pandits.unansweredNote : t.pandits.expiredNote}
              </Text>
              {isCustomerOwner && (
                <Button
                  title={booking.can_rebook ? t.pandits.rebook : t.pandits.findAnother}
                  onPress={startRebooking}
                  fullWidth
                />
              )}
            </>
          ) : null}
          {displayState === 'review' ? (
            <Text style={styles.saitPendingText}>{t.pandits.reviewRequiredNote}</Text>
          ) : null}
          {booking.confirmed_sait_note?.trim() ? (
            <Text style={styles.saitNoteHighlight}>{booking.confirmed_sait_note.trim()}</Text>
          ) : null}
        </Card>

        {/* One-Tap Ritual Samagri Checklist Link */}
        {booking.life_ritual_summary ? (
          <View style={styles.checklistCtaWrap}>
            <Button
              title={t.pandits.prepareChecklistCta}
              onPress={() =>
                navigation.navigate('RitualDetail', {
                  slug: booking.life_ritual_summary!.slug,
                })
              }
              variant="secondary"
              fullWidth
              icon={<AppIcon name="flame" size={ICON_SIZES.sm} color={colors.secondary} />}
            />
          </View>
        ) : null}

        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.pandits.feeBreakdownTitle}
            icon={<AppIcon name="receipt" size={ICON_SIZES.md} color={colors.secondary} />}
          />
          {([
            [booking.agreed_service_fee != null ? t.pandits.agreedFee : t.pandits.quotedFeeLabel, shownFee],
            [t.pandits.estimatedCommission, booking.estimated_platform_commission],
            [t.pandits.estimatedEntitlement, booking.estimated_pandit_entitlement],
          ] as const).map(([label, amount]) => (
            <View style={styles.ledgerRow} key={label}>
              <Text style={styles.ledgerLabel}>{label}</Text>
              <Text style={styles.ledgerValue}>{money(amount)}</Text>
            </View>
          ))}
          <Text style={styles.saitPendingText}>
            {booking.financial_status === 'unverified_legacy'
              ? t.pandits.unverifiedLegacyPayment
              : t.pandits.bookingOnlyPaymentNote}
          </Text>
        </Card>

        {allowed.length ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <View style={styles.actionBtnsStack}>
              {allowed.includes('propose') ? (
                <Button title={t.pandits.proposeSaitCta} onPress={openProposeModal} fullWidth disabled={mutating} />
              ) : null}
              {allowed.includes('confirm') ? (
                <Button
                  title={t.pandits.confirmBooking}
                  onPress={() => { void runBookingAction('confirm'); }}
                  fullWidth loading={mutating} disabled={mutating}
                />
              ) : null}
              {allowed.includes('complete') ? (
                <Button
                  title={t.pandits.markCompleted}
                  onPress={() => confirmAction('complete', t.pandits.completeConfirmTitle, t.pandits.completeConfirmBody)}
                  fullWidth loading={mutating} disabled={mutating}
                />
              ) : null}
              {allowed.includes('acknowledge') ? (
                <Button
                  title={t.pandits.acknowledgeService}
                  onPress={() => confirmAction('acknowledge', t.pandits.acknowledgeService, t.pandits.acknowledgeBody)}
                  fullWidth loading={mutating} disabled={mutating}
                />
              ) : null}
              {allowed.includes('decline') ? (
                <Button
                  title={t.pandits.declineBooking}
                  onPress={() => confirmAction('decline', t.pandits.declineConfirmTitle, t.pandits.declineConfirmBody, true)}
                  variant="ghost" fullWidth disabled={mutating}
                />
              ) : null}
              {allowed.includes('cancel') ? (
                <Button
                  title={t.pandits.cancelBooking}
                  onPress={() => confirmAction('cancel', t.pandits.cancelConfirmTitle, t.pandits.cancelConfirmBody, true)}
                  variant="ghost" fullWidth disabled={mutating}
                />
              ) : null}
            </View>
          </Card>
        ) : null}

        {/* Mediated Consultation Thread */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.pandits.messagesTitle}
            icon={<AppIcon name="message" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          {booking.messages.length === 0 ? (
            <Text style={styles.emptyMessagesText}>{t.pandits.noMessages}</Text>
          ) : (
            <View style={styles.messagesList}>
              {booking.messages.map((msg) => {
                const isMine = msg.sender === user?.id;
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.msgBubble,
                      isMine ? styles.msgBubbleMine : styles.msgBubbleOther,
                    ]}
                  >
                    <Text style={styles.msgSenderLabel}>
                      {msg.sender_name} ·{' '}
                      {msg.sender_role === 'pandit' ? t.auth.pandit : t.auth.customer}
                    </Text>
                    <Text style={styles.msgBodyText}>{msg.message}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {(isCustomerOwner || isPanditUser) && booking.status !== 'cancelled' && booking.status !== 'declined' ? (
            <View style={styles.chatComposerRow}>
              <RNTextInput
                value={msgText}
                onChangeText={setMsgText}
                placeholder={t.pandits.messagePlaceholder}
                placeholderTextColor={colors.textMuted}
                multiline
                style={styles.chatInput}
                editable={!sendingMsg}
                accessibilityLabel={t.pandits.messagePlaceholder}
              />
              <Pressable
                onPress={handleSendMessage}
                disabled={sendingMsg || !msgText.trim()}
                accessibilityRole="button"
                accessibilityLabel={t.pandits.sendMessage}
                style={({ pressed }) => [
                  styles.sendBtn,
                  (!msgText.trim() || sendingMsg) && styles.sendBtnDisabled,
                  pressed && styles.pressedFade,
                ]}
              >
                <AppIcon name="send" size={ICON_SIZES.sm} color={colors.textOnPrimary} />
              </Pressable>
            </View>
          ) : null}
        </Card>

        {/* Rate & Review (Customer, completed) */}
        {canReview ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.pandits.rateReviewTitle}
              icon={<AppIcon name="star" size={ICON_SIZES.md} color={colors.accent} />}
            />
            <Text style={styles.fieldLabel}>{t.pandits.ratingLabel}</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((starVal) => (
                <Pressable
                  key={starVal}
                  onPress={() => setRating(starVal)}
                  accessibilityRole="button"
                  accessibilityLabel={`${starVal} stars`}
                  style={styles.starBtn}
                >
                  <AppIcon
                    name={starVal <= rating ? 'star-filled' : 'star'}
                    size={ICON_SIZES.lg}
                    color={starVal <= rating ? colors.accent : colors.textMuted}
                  />
                </Pressable>
              ))}
            </View>

            <TextInput
              label={t.pandits.yourReviewTitle}
              placeholder={t.pandits.reviewCommentPlaceholder}
              value={reviewComment}
              onChangeText={setReviewComment}
              multiline
              numberOfLines={2}
              editable={!mutating}
            />

            <Button
              title={t.pandits.submitReview}
              onPress={handleSubmitReview}
              variant="primary"
              fullWidth
              loading={mutating}
              disabled={mutating}
            />
          </Card>
        ) : null}

        {booking.review ? (
          <Card variant="outlined" padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.pandits.yourReviewTitle}
              icon={<AppIcon name="star-filled" size={ICON_SIZES.md} color={colors.accent} />}
            />
            <Text style={styles.reviewRatingSummary}>
              {language === 'ne'
                ? toNepaliDigits(booking.review.rating)
                : booking.review.rating}
              /5
            </Text>
            {booking.review.comment ? (
              <Text style={styles.reviewCommentText}>{booking.review.comment}</Text>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>

      {/* Propose Sait & Fee Modal (Pandit) */}
      <Modal
        visible={proposeVisible}
        animationType="slide"
        transparent
        onRequestClose={() => { if (!mutationInFlight.current) setProposeVisible(false); }}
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
              <Text style={styles.modalTitle}>{t.pandits.proposeModalTitle}</Text>
              <Pressable
                onPress={() => setProposeVisible(false)}
                disabled={mutating}
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                style={styles.modalCloseBtn}
              >
                <AppIcon name="close" size={ICON_SIZES.md} color={colors.textPrimary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <FeedbackBanner message={actionError} variant="error" />

              {exactInterval ? (
                <Text style={styles.saitDateText}>{exactInterval} · {t.pandits.nepalTime}</Text>
              ) : null}

              <TextInput
                label={t.pandits.saitNoteLabel}
                placeholder={t.pandits.saitNotePlaceholder}
                value={propSaitNote}
                onChangeText={setPropSaitNote}
                editable={!mutating}
              />

              <TextInput
                label={t.pandits.quotedFeeLabel}
                placeholder="2500.00"
                value={propFee}
                onChangeText={setPropFee}
                keyboardType="decimal-pad"
                editable={!mutating}
              />

              <TextInput
                label={t.pandits.proposalMessageLabel}
                placeholder={t.pandits.proposalMessagePlaceholder}
                value={propMsg}
                onChangeText={setPropMsg}
                multiline
                numberOfLines={2}
                editable={!mutating}
              />

              <Button
                title={t.pandits.sendProposal}
                onPress={handleSendProposal}
                variant="primary"
                fullWidth
                loading={mutating}
                disabled={mutating}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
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
    statusHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: SPACING.xs,
    },
    bookingCodeText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    statusBadge: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    statusBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
    },
    ritualHeaderTitle: {
      ...TYPOGRAPHY.heading,
      color: colors.textPrimary,
    },
    modeSubText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: 2,
    },
    partyBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      marginTop: SPACING.md,
    },
    partyInfoCol: {
      flex: 1,
      minWidth: 0,
    },
    partyName: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    partyMeta: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: 2,
    },
    callBtn: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      flexShrink: 0,
    },
    callBtnText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    saitCard: {
      marginBottom: SPACING.md,
      borderColor: colors.medallionRing,
      backgroundColor: colors.surface,
    },
    saitDateText: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    saitNoteHighlight: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
      marginTop: 4,
    },
    saitPendingText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: 4,
    },
    checklistCtaWrap: {
      marginBottom: SPACING.md,
    },
    ledgerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: SPACING.xs,
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
    },
    ledgerLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    ledgerValue: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    fieldLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    actionBtnsStack: {
      gap: SPACING.xs,
    },
    emptyMessagesText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginBottom: SPACING.md,
    },
    messagesList: {
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    msgBubble: {
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      borderWidth: BORDER_WIDTH.hairline,
    },
    msgBubbleMine: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      alignSelf: 'flex-end',
      maxWidth: '88%',
    },
    msgBubbleOther: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.border,
      alignSelf: 'flex-start',
      maxWidth: '88%',
    },
    msgSenderLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
      marginBottom: 2,
    },
    msgBodyText: {
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
    },
    chatComposerRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: SPACING.sm,
    },
    chatInput: {
      flex: 1,
      minHeight: TOUCH_TARGET.min,
      maxHeight: 110,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
    },
    sendBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendBtnDisabled: {
      opacity: OPACITY.disabled,
    },
    starsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    starBtn: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    reviewRatingSummary: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    reviewCommentText: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
      marginTop: 4,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'flex-end',
    },
    modalSheet: {
      maxHeight: '85%',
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
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
