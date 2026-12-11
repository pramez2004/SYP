import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AuthTopBar,
  ChaadBaadBrandHero,
  FeedbackBanner,
  getAuthTopPadding,
  PasswordToggle,
} from '../components/auth/AuthChrome';
import { AppIcon, Button, Card, TextInput } from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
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
  authFailure,
  confirmPasswordReset,
  requestPasswordReset,
} from '../services/authService';
import { isAuthSessionCurrent } from '../services/apiClient';
import { toNepaliDigits } from '../utils/bsCalendar';

export default function ForgotPasswordScreen({ navigation }: any) {
  const focused = useIsFocused();
  const { authSession } = useAuth();
  if (!focused || !isAuthSessionCurrent(authSession)) return null;
  return <ForgotPasswordForm key={authSession} navigation={navigation} authSession={authSession} />;
}

type Challenge = { email: string; id: string; expiresAt: number; resendAt: number };
type Action = 'issue' | 'resend' | 'confirm';

function ForgotPasswordForm({ navigation, authSession }: { navigation: any; authSession: number }) {
  const insets = useSafeAreaInsets();
  const { t, language, toggleLanguage } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primary;

  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showNewPassword2, setShowNewPassword2] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [sourceRetryAt, setSourceRetryAt] = useState({ issue: 0, confirm: 0 });
  const [now, setNow] = useState(Date.now);
  const [errorMessage, setErrorMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  const active = useRef(false);
  const didReset = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current?.abort();
      request.current = null;
    };
  }, []);

  const issueAt = Math.max(challenge?.resendAt ?? 0, sourceRetryAt.issue);
  const expiresAt = challenge?.expiresAt ?? 0;
  useEffect(() => {
    const deadline = Math.max(issueAt, sourceRetryAt.confirm, expiresAt);
    if (deadline <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= deadline) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, issueAt, sourceRetryAt.confirm]);

  const clearProof = () => {
    setOtp('');
    setNewPassword('');
    setNewPassword2('');
    setShowNewPassword(false);
    setShowNewPassword2(false);
  };

  const clearRequest = () => {
    request.current?.abort();
    request.current = null;
    setPending(null);
    setChallenge(null);
    setErrorMessage('');
    clearProof();
  };

  const goToLogin = () => {
    clearRequest();
    navigation.navigate('Login');
  };

  const begin = (action: Action) => {
    if (request.current || didReset.current || !active.current || !isAuthSessionCurrent(authSession)) return null;
    const controller = new AbortController();
    request.current = controller;
    setPending(action);
    setErrorMessage('');
    return controller;
  };

  const isCurrent = (controller: AbortController) => active.current
    && request.current === controller && !controller.signal.aborted && isAuthSessionCurrent(authSession);

  const finish = (controller: AbortController) => {
    if (!isCurrent(controller)) return;
    request.current = null;
    setPending(null);
  };

  const handleFailure = (error: unknown, operation: 'issue' | 'confirm') => {
    const { status, retryUntil } = authFailure(error);
    if (status === 429) {
      if (retryUntil) {
        setSourceRetryAt((previous) => ({ ...previous, [operation]: retryUntil }));
        setNow(Date.now());
      } else {
        setErrorMessage(t.auth.tryAgainLater);
      }
    } else if (status === 400) {
      setErrorMessage(operation === 'confirm' ? t.auth.resetPasswordFailed : t.auth.resetEmailInvalid);
    } else {
      setErrorMessage(t.common.networkError);
    }
  };

  const handleIssue = async (action: 'issue' | 'resend') => {
    if (request.current || issueAt > Date.now()) return;
    const address = (challenge?.email ?? email).trim().toLowerCase();
    if (!address) {
      setErrorMessage(t.common.required);
      return;
    }

    const controller = begin(action);
    if (!controller) return;
    try {
      const response = await requestPasswordReset(address, controller.signal);
      if (!isCurrent(controller)) return;
      const expiry = Date.parse(response?.expires_at);
      const resend = Date.parse(response?.resend_after);
      if (typeof response?.challenge_id !== 'string' || !response.challenge_id
        || !Number.isFinite(expiry) || !Number.isFinite(resend)) {
        setErrorMessage(t.common.error);
        return;
      }
      if (response.challenge_id !== challenge?.id) clearProof();
      setEmail(address);
      setChallenge({ email: address, id: response.challenge_id, expiresAt: expiry, resendAt: resend });
      setNow(Date.now());
    } catch (error) {
      if (isCurrent(controller)) handleFailure(error, 'issue');
    } finally {
      finish(controller);
    }
  };

  const handleConfirmReset = async () => {
    if (request.current || !challenge || challenge.expiresAt <= Date.now() || sourceRetryAt.confirm > Date.now()) return;
    if (!otp || !newPassword.trim() || !newPassword2.trim()) {
      setErrorMessage(t.common.required);
      return;
    }
    if (!/^[0-9]{6}$/.test(otp)) {
      setErrorMessage(t.auth.invalidOtpFormat);
      return;
    }
    if (newPassword !== newPassword2) {
      setErrorMessage(t.auth.passwordsDoNotMatch);
      return;
    }

    const controller = begin('confirm');
    if (!controller) return;
    try {
      await confirmPasswordReset({
        email: challenge.email,
        challenge_id: challenge.id,
        otp,
        new_password: newPassword,
        new_password2: newPassword2,
      }, controller.signal);
      if (!isCurrent(controller)) return;
      didReset.current = true;
      clearRequest();
      Alert.alert(t.common.success, t.auth.resetPasswordSuccess, [
        {
          text: t.common.confirm,
          onPress: () => {
            if (active.current && isAuthSessionCurrent(authSession)) goToLogin();
          },
        },
      ]);
    } catch (error) {
      if (isCurrent(controller)) handleFailure(error, 'confirm');
    } finally {
      finish(controller);
    }
  };

  const busy = pending !== null;
  const isConfirmStep = challenge !== null;
  const seconds = (deadline: number) => Math.max(0, Math.ceil((deadline - now) / 1000));
  const localSeconds = (value: number) => language === 'ne' ? toNepaliDigits(value) : String(value);
  const issueWait = seconds(issueAt);
  const confirmWait = seconds(sourceRetryAt.confirm);
  const remaining = seconds(expiresAt);
  const confirmDisabled = busy || remaining === 0 || confirmWait > 0;
  const retryLabel = (wait: number) => t.auth.retryAfterSeconds.replace('{seconds}', localSeconds(wait));
  const stepCurrent = isConfirmStep ? '2' : '1';
  const stepTotal = '2';
  const stepCounterText = t.auth.stepOf
    .replace('{current}', language === 'ne' ? toNepaliDigits(stepCurrent) : stepCurrent)
    .replace('{total}', language === 'ne' ? toNepaliDigits(stepTotal) : stepTotal);

  const containerPaddingStyle = {
    paddingTop: getAuthTopPadding(insets.top),
    paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.md,
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, containerPaddingStyle]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          <AuthTopBar
            onBack={goToLogin}
            backLabel={t.common.back}
            languageLabel={language === 'ne' ? t.profile.english : t.profile.nepali}
            languageAccessibilityLabel={t.profile.switchLanguage}
            onToggleLanguage={toggleLanguage}
          />

          <ChaadBaadBrandHero
            variant="compact"
            subtitle={t.auth.resetPassword}
          />

          {/* Connected-circle step indicator */}
          <View style={styles.stepperWrap}>
            <Text style={styles.stepCounter}>{stepCounterText}</Text>

            <View style={styles.stepperRow}>
              <Pressable
                onPress={clearRequest}
                accessibilityRole="button"
                accessibilityLabel={t.auth.stepRequestLabel}
                accessibilityState={{ selected: !isConfirmStep, disabled: !isConfirmStep }}
                disabled={!isConfirmStep}
                style={({ pressed }) => [
                  styles.stepNode,
                  pressed && styles.nodePressed,
                ]}
              >
                <View
                  style={[
                    styles.stepCircle,
                    !isConfirmStep
                      ? styles.stepCircleActive
                      : styles.stepCircleDone,
                  ]}
                >
                  {isConfirmStep ? (
                    <AppIcon
                      name="check"
                      size={ICON_SIZES.xs}
                      color={activeOnLightTint}
                    />
                  ) : (
                    <Text
                      maxFontSizeMultiplier={1.3}
                      style={styles.stepNumberActive}
                    >
                      {language === 'ne' ? toNepaliDigits('1') : '1'}
                    </Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.stepLabel,
                    !isConfirmStep && styles.stepLabelActive,
                  ]}
                >
                  {t.auth.stepRequestLabel}
                </Text>
              </Pressable>

              <View
                style={[
                  styles.stepConnector,
                  isConfirmStep && styles.stepConnectorActive,
                ]}
              />

              <View accessible accessibilityLabel={t.auth.stepConfirmLabel} style={styles.stepNode}>
                <View
                  style={[
                    styles.stepCircle,
                    isConfirmStep
                      ? styles.stepCircleActive
                      : styles.stepCircleIdle,
                  ]}
                >
                  <Text
                    maxFontSizeMultiplier={1.3}
                    style={
                      isConfirmStep
                        ? styles.stepNumberActive
                        : styles.stepNumberIdle
                    }
                  >
                    {language === 'ne' ? toNepaliDigits('2') : '2'}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.stepLabel,
                    isConfirmStep && styles.stepLabelActive,
                  ]}
                >
                  {t.auth.stepConfirmLabel}
                </Text>
              </View>
            </View>
          </View>

          <Card padding="lg" style={styles.card}>
            <FeedbackBanner message={errorMessage} variant="error" />
            <FeedbackBanner message={isConfirmStep ? t.auth.resetAcknowledgement : ''} variant="success" />

            {!isConfirmStep ? (
              <View>
                <Text style={styles.instructionText}>
                  {t.auth.requestResetInstruction}
                </Text>

                <TextInput
                  label={t.auth.email}
                  required
                  placeholder={t.auth.emailPlaceholder}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="done"
                  onSubmitEditing={() => handleIssue('issue')}
                  editable={!busy}
                />

                <Button
                  title={issueWait ? retryLabel(issueWait) : t.auth.sendVerificationCode}
                  onPress={() => handleIssue('issue')}
                  variant="primary"
                  fullWidth
                  loading={pending === 'issue'}
                  disabled={busy || issueWait > 0 || didReset.current}
                />
              </View>
            ) : (
              <View>
                <Text style={styles.instructionText}>
                  {t.auth.enterResetDetails}
                </Text>

                <Text style={styles.instructionText}>
                  {challenge?.email}
                </Text>
                <Text style={styles.instructionText}>
                  {remaining ? t.auth.resetExpiresInSeconds.replace('{seconds}', localSeconds(remaining)) : t.auth.resetCodeExpired}
                </Text>

                <TextInput
                  label={t.auth.verificationCode}
                  required
                  placeholder={t.auth.verificationCodePlaceholder}
                  value={otp}
                  onChangeText={(value) => setOtp(value.replace(/[^0-9]/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  autoCorrect={false}
                  autoCapitalize="none"
                  editable={!busy && remaining > 0}
                  inputStyle={styles.otpInput}
                />

                <TextInput
                  label={t.auth.newPassword}
                  required
                  placeholder={t.auth.newPassword}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showNewPassword}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  editable={!busy}
                  rightAccessory={
                    <PasswordToggle
                      visible={showNewPassword}
                      onToggle={() => setShowNewPassword((prev) => !prev)}
                      showLabel={t.auth.showPassword}
                      hideLabel={t.auth.hidePassword}
                    />
                  }
                />

                <TextInput
                  label={t.auth.confirmPassword}
                  required
                  placeholder={t.auth.confirmPassword}
                  value={newPassword2}
                  onChangeText={setNewPassword2}
                  secureTextEntry={!showNewPassword2}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="done"
                  onSubmitEditing={handleConfirmReset}
                  editable={!busy}
                  rightAccessory={
                    <PasswordToggle
                      visible={showNewPassword2}
                      onToggle={() => setShowNewPassword2((prev) => !prev)}
                      showLabel={t.auth.showPassword}
                      hideLabel={t.auth.hidePassword}
                    />
                  }
                />

                <Button
                  title={confirmWait ? retryLabel(confirmWait) : t.auth.resetPassword}
                  onPress={handleConfirmReset}
                  variant="primary"
                  fullWidth
                  loading={pending === 'confirm'}
                  disabled={confirmDisabled}
                />

                <View style={styles.secondaryActions}>
                  <Button
                    title={issueWait ? retryLabel(issueWait) : t.auth.resendCode}
                    onPress={() => handleIssue('resend')}
                    variant="secondary"
                    fullWidth
                    loading={pending === 'resend'}
                    disabled={busy || issueWait > 0}
                  />
                  <Button
                    title={t.auth.requestNewToken}
                    onPress={clearRequest}
                    variant="ghost"
                  />
                </View>
              </View>
            )}
          </Card>

          <View style={styles.footerAction}>
            <Button
              title={t.auth.backToLogin}
              onPress={goToLogin}
              variant="ghost"
              icon={
                <AppIcon
                  name="arrow-left"
                  size={ICON_SIZES.sm}
                  color={colors.primary}
                />
              }
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const solidPrimaryBg = isDark ? colors.primaryDark : colors.primary;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: SPACING.lg,
      justifyContent: 'center',
    },
    innerWrap: {
      width: '100%',
      maxWidth: COMPONENT_SIZES.authCardMaxWidth,
      alignSelf: 'center',
    },
    stepperWrap: {
      marginBottom: SPACING.md,
    },
    stepCounter: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: SPACING.xs,
    },
    stepperRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    stepNode: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
      borderRadius: BORDER_RADIUS.full,
      flexShrink: 1,
    },
    nodePressed: {
      opacity: OPACITY.pressed,
    },
    stepCircle: {
      width: COMPONENT_SIZES.stepCircleSize,
      height: COMPONENT_SIZES.stepCircleSize,
      borderRadius: BORDER_RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: BORDER_WIDTH.medium,
      flexShrink: 0,
    },
    stepCircleActive: {
      backgroundColor: solidPrimaryBg,
      borderColor: solidPrimaryBg,
    },
    stepCircleDone: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    stepCircleIdle: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    stepNumberActive: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textOnPrimary,
    },
    stepNumberIdle: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textSecondary,
    },
    stepLabel: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      flexShrink: 1,
    },
    stepLabelActive: {
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    stepConnector: {
      flex: 1,
      maxWidth: SPACING.xl,
      height: COMPONENT_SIZES.stepLineThickness,
      backgroundColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
    },
    stepConnectorActive: {
      backgroundColor: colors.primary,
    },
    card: {
      marginBottom: SPACING.md,
    },
    instructionText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginBottom: SPACING.md,
    },
    otpInput: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      letterSpacing: SPACING.xs,
    },
    secondaryActions: {
      marginTop: SPACING.sm,
      gap: SPACING.xs,
      alignItems: 'center',
    },
    footerAction: {
      alignItems: 'center',
    },
  });
}
