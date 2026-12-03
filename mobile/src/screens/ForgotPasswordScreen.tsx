import React, { useState } from 'react';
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
import { API_ENDPOINTS } from '../constants/config';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import apiClient from '../services/apiClient';
import { extractReadableError } from '../utils/errorMessages';

export default function ForgotPasswordScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language, toggleLanguage } = useLanguage();

  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState('');
  const [uid, setUid] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showNewPassword2, setShowNewPassword2] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleRequestReset = async () => {
    if (!email.trim()) {
      setErrorMessage(t.common.required);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setMessage('');
    try {
      await apiClient.post(API_ENDPOINTS.PASSWORD_RESET, {
        email: email.trim(),
      });
      setMessage(t.auth.resetLinkSent);
      setStep('confirm');
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!uid.trim() || !token.trim() || !newPassword.trim() || !newPassword2.trim()) {
      setErrorMessage(t.common.required);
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
      await apiClient.post(API_ENDPOINTS.PASSWORD_RESET_CONFIRM, {
        uid: uid.trim(),
        token: token.trim(),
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

  const isConfirmStep = step === 'confirm';
  const stepCounterText = t.auth.stepOf
    .replace('{current}', isConfirmStep ? '2' : '1')
    .replace('{total}', '2');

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
                color={COLORS.primary}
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
                disabled={loading}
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
                      color={COLORS.primary}
                    />
                  ) : (
                    <Text
                      maxFontSizeMultiplier={1.3}
                      style={styles.stepNumberActive}
                    >
                      1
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
                disabled={loading}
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
                    2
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
                  onSubmitEditing={handleRequestReset}
                  editable={!loading}
                />

                <Button
                  title={t.auth.sendResetLink}
                  onPress={handleRequestReset}
                  variant="primary"
                  fullWidth
                  loading={loading}
                  disabled={loading}
                />

                <View style={styles.stepToggleWrap}>
                  <Button
                    title={t.auth.haveResetToken}
                    onPress={() => switchStep('confirm')}
                    variant="ghost"
                    disabled={loading}
                  />
                </View>
              </View>
            ) : (
              <View>
                <Text style={styles.instructionText}>
                  {t.auth.enterResetDetails}
                </Text>

                <TextInput
                  label={t.auth.resetUid}
                  required
                  placeholder={t.auth.resetUid}
                  value={uid}
                  onChangeText={setUid}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                />

                <TextInput
                  label={t.auth.resetToken}
                  required
                  placeholder={t.auth.resetToken}
                  value={token}
                  onChangeText={setToken}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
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
                  editable={!loading}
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
                  editable={!loading}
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
                  disabled={loading}
                />

                <View style={styles.stepToggleWrap}>
                  <Button
                    title={t.auth.requestNewToken}
                    onPress={() => switchStep('request')}
                    variant="ghost"
                    disabled={loading}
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
              disabled={loading}
              icon={
                <AppIcon
                  name="arrow-left"
                  size={ICON_SIZES.sm}
                  color={COLORS.primary}
                />
              }
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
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
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  appTitle: {
    ...TYPOGRAPHY.title,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primary,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginTop: SPACING.xxs,
  },
  stepperWrap: {
    marginBottom: SPACING.md,
  },
  stepCounter: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  stepCircleDone: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  stepCircleIdle: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
  },
  stepNumberActive: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textOnPrimary,
  },
  stepNumberIdle: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.textSecondary,
  },
  stepLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  stepLabelActive: {
    color: COLORS.textPrimary,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  stepConnector: {
    flex: 1,
    maxWidth: SPACING.xl,
    height: COMPONENT_SIZES.stepLineThickness,
    backgroundColor: COLORS.border,
    borderRadius: BORDER_RADIUS.full,
  },
  stepConnectorActive: {
    backgroundColor: COLORS.primary,
  },
  card: {
    marginBottom: SPACING.md,
  },
  instructionText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  stepToggleWrap: {
    marginTop: SPACING.sm,
    alignItems: 'center',
  },
  footerAction: {
    alignItems: 'center',
  },
});
