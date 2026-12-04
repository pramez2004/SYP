import React, { useMemo, useState } from 'react';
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
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  confirmPasswordReset,
  requestPasswordReset,
} from '../services/authService';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';

export default function ForgotPasswordScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language, toggleLanguage } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primary;

  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showNewPassword2, setShowNewPassword2] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleRequestOtp = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage(t.common.required);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setMessage('');
    try {
      await requestPasswordReset(trimmedEmail);
      setEmail(trimmedEmail);
      setOtp('');
      setMessage(t.auth.verificationCodeSentTo.replace('{email}', trimmedEmail));
      setStep('confirm');
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setStep('request');
      setErrorMessage(t.common.required);
      return;
    }

    setResending(true);
    setErrorMessage('');
    setMessage('');
    try {
      await requestPasswordReset(trimmedEmail);
      setMessage(t.auth.verificationCodeSentTo.replace('{email}', trimmedEmail));
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setResending(false);
    }
  };

  const handleConfirmReset = async () => {
    const trimmedEmail = email.trim();
    const cleanedOtp = otp.replace(/[^0-9]/g, '').slice(0, 6);

    if (!trimmedEmail || !cleanedOtp || !newPassword.trim() || !newPassword2.trim()) {
      setErrorMessage(t.common.required);
      return;
    }

    if (!/^\d{6}$/.test(cleanedOtp)) {
      setErrorMessage(t.auth.invalidOtpFormat);
      return;
    }

    if (newPassword !== newPassword2) {
      setErrorMessage(t.auth.passwordsDoNotMatch);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setMessage('');
    try {
      await confirmPasswordReset({
        email: trimmedEmail,
        otp: cleanedOtp,
        new_password: newPassword,
        new_password2: newPassword2,
      });

      Alert.alert(t.common.success, t.auth.resetPasswordSuccess, [
        {
          text: t.common.confirm,
          onPress: () => navigation.navigate('Login'),
        },
      ]);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.auth.resetPasswordFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
    }
  };

  const switchStep = (target: 'request' | 'confirm') => {
    setStep(target);
    setErrorMessage('');
  };

  const busy = loading || resending;
  const isConfirmStep = step === 'confirm';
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
            onBack={() => navigation.navigate('Login')}
            backLabel={t.common.back}
            languageLabel={language === 'ne' ? t.profile.english : t.profile.nepali}
            languageAccessibilityLabel={t.profile.switchLanguage}
            onToggleLanguage={toggleLanguage}
          />

          <View style={styles.header}>
            <View style={styles.brandBadge}>
              <AppIcon
                name="lock-reset"
                size={ICON_SIZES.brand}
                color={activeOnLightTint}
              />
            </View>
            <Text style={styles.appTitle}>{t.app.name}</Text>
            <Text accessibilityRole="header" style={styles.subtitle}>
              {t.auth.resetPassword}
            </Text>
          </View>

          {/* Connected-circle step indicator */}
          <View style={styles.stepperWrap}>
            <Text style={styles.stepCounter}>{stepCounterText}</Text>

            <View style={styles.stepperRow}>
              <Pressable
                onPress={() => switchStep('request')}
                accessibilityRole="button"
                accessibilityLabel={t.auth.stepRequestLabel}
                accessibilityState={{ selected: !isConfirmStep }}
                disabled={busy}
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

              <Pressable
                onPress={() => switchStep('confirm')}
                accessibilityRole="button"
                accessibilityLabel={t.auth.stepConfirmLabel}
                accessibilityState={{ selected: isConfirmStep }}
                disabled={busy}
                style={({ pressed }) => [
                  styles.stepNode,
                  pressed && styles.nodePressed,
                ]}
              >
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
              </Pressable>
            </View>
          </View>

          <Card padding="lg" style={styles.card}>
            <FeedbackBanner message={errorMessage} variant="error" />
            <FeedbackBanner message={message} variant="success" />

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
                  onSubmitEditing={handleRequestOtp}
                  editable={!busy}
                />

                <Button
                  title={t.auth.sendVerificationCode}
                  onPress={handleRequestOtp}
                  variant="primary"
                  fullWidth
                  loading={loading}
                  disabled={busy}
                />

                <View style={styles.stepToggleWrap}>
                  <Button
                    title={t.auth.haveResetToken}
                    onPress={() => switchStep('confirm')}
                    variant="ghost"
                    disabled={busy}
                  />
                </View>
              </View>
            ) : (
              <View>
                <Text style={styles.instructionText}>
                  {t.auth.enterResetDetails}
                </Text>

                {!email.trim() ? (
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
                    editable={!busy}
                  />
                ) : null}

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
                  editable={!busy}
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
                  title={t.auth.resetPassword}
                  onPress={handleConfirmReset}
                  variant="primary"
                  fullWidth
                  loading={loading}
                  disabled={busy}
                />

                <View style={styles.secondaryActions}>
                  <Button
                    title={t.auth.resendCode}
                    onPress={handleResendOtp}
                    variant="secondary"
                    fullWidth
                    loading={resending}
                    disabled={busy}
                  />
                  <Button
                    title={t.auth.requestNewToken}
                    onPress={() => switchStep('request')}
                    variant="ghost"
                    disabled={busy}
                  />
                </View>
              </View>
            )}
          </Card>

          <View style={styles.footerAction}>
            <Button
              title={t.auth.backToLogin}
              onPress={() => navigation.navigate('Login')}
              variant="ghost"
              disabled={busy}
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
    header: {
      alignItems: 'center',
      marginBottom: SPACING.md,
    },
    brandBadge: {
      width: COMPONENT_SIZES.authBadgeSize,
      height: COMPONENT_SIZES.authBadgeSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.sm,
    },
    appTitle: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    subtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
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
    stepToggleWrap: {
      marginTop: SPACING.sm,
      alignItems: 'center',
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
