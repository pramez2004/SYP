import React, { ComponentRef, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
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
import { extractLoginError } from '../utils/errorMessages';

export default function LoginScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language, toggleLanguage } = useLanguage();
  const { login } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const passwordInputRef = useRef<ComponentRef<typeof RNTextInput>>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async () => {
    if (!username.trim() || !password.trim()) {
      setErrorMessage(t.common.required);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    try {
      await login(username.trim(), password);
    } catch (error) {
      setErrorMessage(
        extractLoginError(error, t.auth, t.common.networkError),
      );
    } finally {
      setLoading(false);
    }
  };

  const containerPaddingStyle = {
    paddingTop: getAuthTopPadding(insets.top),
    paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.md,
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, containerPaddingStyle]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          <AuthTopBar
            languageLabel={language === 'ne' ? t.profile.english : t.profile.nepali}
            languageAccessibilityLabel={t.profile.switchLanguage}
            onToggleLanguage={toggleLanguage}
          />

          <View style={styles.header}>
            <View style={styles.brandBadge}>
              <AppIcon
                name="flame"
                size={ICON_SIZES.brand}
                color={isDark ? colors.textPrimary : colors.primary}
              />
            </View>
            <Text style={styles.title}>{t.app.name}</Text>
            <Text style={styles.subtitle}>{t.app.tagline}</Text>
          </View>

          <Card padding="lg" style={styles.card}>
            <Text accessibilityRole="header" style={styles.cardTitle}>
              {t.auth.login}
            </Text>

            <FeedbackBanner message={errorMessage} variant="error" />

            <TextInput
              label={t.auth.usernameOrEmail}
              placeholder={t.auth.usernameOrEmailPlaceholder}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              editable={!loading}
            />

            <TextInput
              ref={passwordInputRef}
              label={t.auth.password}
              placeholder={t.auth.password}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={handleLogin}
              editable={!loading}
              containerStyle={styles.passwordContainer}
              rightAccessory={
                <PasswordToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((prev) => !prev)}
                  showLabel={t.auth.showPassword}
                  hideLabel={t.auth.hidePassword}
                />
              }
            />

            <View style={styles.forgotRow}>
              <Pressable
                onPress={() => navigation.navigate('ForgotPassword')}
                accessibilityRole="button"
                accessibilityLabel={t.auth.forgotPassword}
                style={({ pressed }) => [
                  styles.forgotLink,
                  pressed && styles.linkPressed,
                ]}
              >
                <Text style={styles.forgotLinkText}>{t.auth.forgotPassword}</Text>
              </Pressable>
            </View>

            <Button
              title={t.auth.signIn}
              onPress={handleLogin}
              variant="primary"
              fullWidth
              loading={loading}
              disabled={loading}
            />
          </Card>

          <View style={styles.footerAction}>
            <Button
              title={t.auth.dontHaveAccount}
              onPress={() => navigation.navigate('Register')}
              variant="ghost"
              disabled={loading}
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors) {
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
      marginBottom: SPACING.lg,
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
    title: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
      textAlign: 'center',
    },
    subtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
      textAlign: 'center',
    },
    card: {
      marginBottom: SPACING.md,
    },
    cardTitle: {
      ...TYPOGRAPHY.title,
      color: colors.textPrimary,
      marginBottom: SPACING.md,
    },
    passwordContainer: {
      marginBottom: SPACING.xs,
    },
    forgotRow: {
      alignItems: 'flex-end',
      marginBottom: SPACING.md,
    },
    forgotLink: {
      minHeight: TOUCH_TARGET.min,
      justifyContent: 'center',
      paddingHorizontal: SPACING.xs,
    },
    forgotLinkText: {
      ...TYPOGRAPHY.body,
      color: colors.primary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    linkPressed: {
      opacity: OPACITY.pressed,
    },
    footerAction: {
      alignItems: 'center',
    },
  });
}
