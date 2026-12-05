import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
import {
  cancelPanditBooking,
  completePanditBooking,
  confirmPanditBooking,
  declinePanditBooking,
  fetchPanditBookingDetail,
  proposePanditBooking,
  sendBookingMessage,
  submitPanditReview,
} from '../services/panditService';
import { PanditBookingDetail, PaymentMethod } from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import { formatCurrencyNPR, localizeCity } from '../utils/marketplaceUtils';
import {
  getLocalizedPanditName,
  getPanditBookingStatusStyle,
} from '../utils/panditUtils';

export default function PanditBookingDetailScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { bookingId } = route.params;
  const { user } = useAuth();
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

  // Mediated chat state
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Confirm payment choice
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');

  // Propose modal (Pandit)
  const [proposeVisible, setProposeVisible] = useState(false);
  const [propDate, setPropDate] = useState('');
  const [propSaitNote, setPropSaitNote] = useState('');
  const [propFee, setPropFee] = useState('');
  const [propMsg, setPropMsg] = useState('');

  // Review state (Customer)
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const loadBooking = useCallback(async () => {
    setErrorMessage('');
    try {
      const data = await fetchPanditBookingDetail(bookingId);
      setBooking(data);
      setPaymentMethod(data.payment_method || 'cod');
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [bookingId, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadBooking();
  }, [loadBooking]);

  const onRefresh = () => {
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
    if (!booking || !msgText.trim() || sendingMsg) {
      return;
    }
    setSendingMsg(true);
    setActionError('');
    try {
      await sendBookingMessage(booking.id, msgText.trim());
      setMsgText('');
      await loadBooking();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setSendingMsg(false);
    }
  };

  const openProposeModal = () => {
    if (!booking) return;
    setPropDate(booking.confirmed_date_ad || booking.preferred_date_ad);
    setPropSaitNote(booking.confirmed_sait_note || '');
    setPropFee(booking.quoted_fee || '');
    setPropMsg('');
    setActionError('');
    setProposeVisible(true);
  };

  const handleSendProposal = async () => {
    if (!booking) return;
    const feeNum = Number(propFee);
    if (!Number.isFinite(feeNum) || feeNum <= 0) {
      setActionError(t.seller.invalidPrice);
      return;
    }
    setMutating(true);
    setActionError('');
    try {
      const updated = await proposePanditBooking(booking.id, {
        confirmed_date_ad: propDate.trim() || undefined,
        confirmed_sait_note: propSaitNote.trim(),
        quoted_fee: feeNum.toFixed(2),
        message: propMsg.trim() || undefined,
      });
      setBooking(updated);
      setProposeVisible(false);
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutating(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!booking || mutating) return;
    setMutating(true);
    setActionError('');
    setActionSuccess('');
    try {
      const updated = await confirmPanditBooking(booking.id, paymentMethod);
      setBooking(updated);
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutating(false);
    }
  };

  const confirmCancel = () => {
    if (!booking) return;
    Alert.alert(
      t.pandits.cancelConfirmTitle,
      t.pandits.cancelConfirmBody.replace('{code}', booking.booking_code),
      [
        { text: t.common.back, style: 'cancel' },
        {
          text: t.pandits.cancelBooking,
          style: 'destructive',
          onPress: async () => {
            setMutating(true);
            setActionError('');
            try {
              const updated = await cancelPanditBooking(booking.id);
              setBooking(updated);
            } catch (error) {
              setActionError(
                extractReadableError(error, t.common.error, t.common.networkError),
              );
            } finally {
              setMutating(false);
            }
          },
        },
      ],
    );
  };

  const confirmDecline = () => {
    if (!booking) return;
    Alert.alert(
      t.pandits.declineConfirmTitle,
      t.pandits.declineConfirmBody.replace('{code}', booking.booking_code),
      [
        { text: t.common.back, style: 'cancel' },
        {
          text: t.pandits.declineBooking,
          style: 'destructive',
          onPress: async () => {
            setMutating(true);
            setActionError('');
            try {
              const updated = await declinePanditBooking(booking.id);
              setBooking(updated);
            } catch (error) {
              setActionError(
                extractReadableError(error, t.common.error, t.common.networkError),
              );
            } finally {
              setMutating(false);
            }
          },
        },
      ],
    );
  };

  const confirmComplete = () => {
    if (!booking) return;
    Alert.alert(
      t.pandits.completeConfirmTitle,
      t.pandits.completeConfirmBody.replace('{code}', booking.booking_code),
      [
        { text: t.common.back, style: 'cancel' },
        {
          text: t.pandits.markCompleted,
          onPress: async () => {
            setMutating(true);
            setActionError('');
            try {
              const updated = await completePanditBooking(booking.id);
              setBooking(updated);
            } catch (error) {
              setActionError(
                extractReadableError(error, t.common.error, t.common.networkError),
              );
            } finally {
              setMutating(false);
            }
          },
        },
      ],
    );
  };

  const handleSubmitReview = async () => {
    if (!booking || mutating) return;
    setMutating(true);
    setActionError('');
    setActionSuccess('');
    try {
      await submitPanditReview(booking.id, {
        rating,
        comment: reviewComment.trim(),
      });
      setActionSuccess(t.pandits.reviewSubmittedSuccess);
      await loadBooking();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutating(false);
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
  const isCustomerOwner = user?.id === booking.customer;
  const statusStyle = getPanditBookingStatusStyle(booking.status, colors, isDark);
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

  const canConsultOrConfirm =
    booking.status === 'requested' || booking.status === 'consulted';
  const canComplete = booking.status === 'confirmed';
  const canReview =
    isCustomerOwner && booking.status === 'completed' && !booking.review;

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
              <Text style={[styles.statusBadgeText, { color: statusStyle.fg }]}>
                {t.pandits.statuses[booking.status]}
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

        {/* Confirmed Sait & Date Highlight */}
        <Card variant="outlined" padding="lg" style={styles.saitCard}>
          <SectionHeader
            title={t.pandits.confirmedSaitTitle}
            icon={<AppIcon name="clock" size={ICON_SIZES.md} color={colors.secondary} />}
          />
          <Text style={styles.saitDateText}>
            {booking.confirmed_date_ad || booking.preferred_date_ad} ·{' '}
            {t.pandits[booking.time_slot]}
          </Text>
          {booking.confirmed_sait_note?.trim() ? (
            <Text style={styles.saitNoteHighlight}>
              {booking.confirmed_sait_note.trim()}
            </Text>
          ) : (
            <Text style={styles.saitPendingText}>{t.pandits.saitPendingNote}</Text>
          )}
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

        {/* Transparent Fee & Mediation Ledger */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.pandits.feeBreakdownTitle}
            icon={<AppIcon name="receipt" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <View style={styles.ledgerRow}>
            <Text style={styles.ledgerLabel}>{t.pandits.agreedFee}</Text>
            <Text style={styles.ledgerBoldValue}>
              {formatCurrencyNPR(
                booking.quoted_fee,
                t.marketplace.currencyPrefix,
                language,
              )}
            </Text>
          </View>

          <View style={styles.ledgerRow}>
            <Text style={styles.ledgerLabel}>{t.pandits.advance20}</Text>
            <Text style={styles.ledgerValue}>
              {formatCurrencyNPR(
                booking.advance_amount,
                t.marketplace.currencyPrefix,
                language,
              )}
            </Text>
          </View>

          <View style={styles.ledgerRow}>
            <Text style={styles.ledgerLabel}>{t.pandits.platformFee10}</Text>
            <Text style={styles.ledgerValue}>
              {formatCurrencyNPR(
                booking.platform_commission_amount,
                t.marketplace.currencyPrefix,
                language,
              )}
            </Text>
          </View>

          <View style={[styles.ledgerRow, styles.ledgerLastRow]}>
            <Text style={styles.ledgerLabel}>{t.pandits.panditPayout90}</Text>
            <Text style={styles.ledgerPayoutValue}>
              {formatCurrencyNPR(
                booking.pandit_payout_amount,
                t.marketplace.currencyPrefix,
                language,
              )}
            </Text>
          </View>

          <View
            style={[
              styles.paidPill,
              {
                backgroundColor: booking.is_paid
                  ? colors.successLight
                  : colors.warningLight,
              },
            ]}
          >
            <Text
              style={[
                styles.paidPillText,
                { color: booking.is_paid ? colors.success : colors.warning },
              ]}
            >
              {booking.is_paid ? t.pandits.paidBadge : t.pandits.unpaidBadge} ·{' '}
              {booking.payment_method.toUpperCase()}
            </Text>
          </View>
        </Card>

        {/* Contextual Workflow Actions */}
        {isCustomerOwner && canConsultOrConfirm ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>{t.pandits.choosePayment}</Text>
            <View style={styles.paymentRow}>
              {(['cod', 'esewa', 'khalti'] as PaymentMethod[]).map((method) => {
                const active = paymentMethod === method;
                const label =
                  method === 'cod'
                    ? t.pandits.payCod
                    : method === 'esewa'
                      ? t.pandits.payEsewa
                      : t.pandits.payKhalti;
                return (
                  <Pressable
                    key={method}
                    onPress={() => setPaymentMethod(method)}
                    style={[styles.payPill, active && styles.payPillActive]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.payPillText,
                        active && styles.payPillTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.actionBtnsStack}>
              <Button
                title={t.pandits.confirmBooking}
                onPress={handleConfirmBooking}
                variant="primary"
                fullWidth
                loading={mutating}
                disabled={mutating}
              />
              <Button
                title={t.pandits.cancelBooking}
                onPress={confirmCancel}
                variant="ghost"
                fullWidth
                disabled={mutating}
              />
            </View>
          </Card>
        ) : null}

        {isPanditUser && canConsultOrConfirm ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <View style={styles.actionBtnsStack}>
              <Button
                title={t.pandits.proposeSaitCta}
                onPress={openProposeModal}
                variant="primary"
                fullWidth
                disabled={mutating}
              />
              <Button
                title={t.pandits.declineBooking}
                onPress={confirmDecline}
                variant="ghost"
                fullWidth
                disabled={mutating}
              />
            </View>
          </Card>
        ) : null}

        {canComplete ? (
          <View style={styles.checklistCtaWrap}>
            <Button
              title={t.pandits.markCompleted}
              onPress={confirmComplete}
              variant="primary"
              fullWidth
              loading={mutating}
              disabled={mutating}
              icon={
                <AppIcon
                  name="check-circle"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              }
            />
          </View>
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

          {booking.status !== 'cancelled' && booking.status !== 'declined' ? (
            <View style={styles.chatComposerRow}>
              <RNTextInput
                value={msgText}
                onChangeText={setMsgText}
                placeholder={t.pandits.messagePlaceholder}
                placeholderTextColor={colors.textMuted}
                multiline
                style={styles.chatInput}
                editable={!sendingMsg}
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
        onRequestClose={() => setProposeVisible(false)}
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

              <TextInput
                label={t.pandits.confirmedDateLabel}
                placeholder={t.pandits.datePlaceholder}
                value={propDate}
                onChangeText={setPropDate}
                editable={!mutating}
              />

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
    ledgerLastRow: {
      borderBottomWidth: 0,
      marginBottom: SPACING.sm,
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
    ledgerBoldValue: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    ledgerPayoutValue: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.success,
    },
    paidPill: {
      alignSelf: 'flex-start',
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    paidPillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
    },
    fieldLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    paymentRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    payPill: {
      flex: 1,
      minWidth: 96,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.sm,
    },
    payPillActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.medium,
    },
    payPillText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    payPillTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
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
