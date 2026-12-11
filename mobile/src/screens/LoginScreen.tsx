import React, { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
  ChaadBaadBrandHero,
  FeedbackBanner,
  getAuthTopPadding,
  PasswordToggle,
} from '../components/auth/AuthChrome';
import { Button, Card, TextInput } from '../components/ui';
import { useReducedMotion } from '../components/ui/useReducedMotion';
import {
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  OPACITY,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { authFailure } from '../services/authService';
import { toNepaliDigits } from '../utils/bsCalendar';

export default function LoginScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language, toggleLanguage } = useLanguage();
  const { login } = useAuth();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const passwordInputRef = useRef<ComponentRef<typeof RNTextInput>>(null);

  const heroOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const heroScale = useRef(new Animated.Value(reduceMotion ? 1 : 0.92)).current;
  const cardOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const cardTranslateY = useRef(
    new Animated.Value(reduceMotion ? 0 : 18),
  ).current;

  useEffect(() => {
    if (reduceMotion) {
      heroOpacity.setValue(1);
      heroScale.setValue(1);
      cardOpacity.setValue(1);
      cardTranslateY.setValue(0);
      return;
    }

    const entrance = Animated.parallel([
      Animated.timing(heroOpacity, {
        toValue: 1,
        duration: 350,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(heroScale, {
        toValue: 1,
        tension: 65,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(100),
        Animated.parallel([
          Animated.timing(cardOpacity, {
            toValue: 1,
            duration: 360,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(cardTranslateY, {
            toValue: 0,
            duration: 360,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    entrance.start();
    return () => entrance.stop();
  }, [cardOpacity, cardTranslateY, heroOpacity, heroScale, reduceMotion]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [retryUntil, setRetryUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const submitting = useRef(false);
  const retryWait = Math.max(0, Math.ceil((retryUntil - now) / 1000));

  useEffect(() => {
    if (retryUntil <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= retryUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);

  const handleLogin = async () => {
    if (submitting.current || retryUntil > Date.now()) return;
    if (!username.trim() || !password.trim()) {
      setErrorMessage(t.common.required);
      return;
    }

    submitting.current = true;
    setLoading(true);
    setErrorMessage('');
    try {
      await login(username.trim(), password);
    } catch (error) {
      const failure = authFailure(error);
      if (failure.status === 429) {
        if (failure.retryUntil) {
          setRetryUntil(failure.retryUntil);
          setNow(Date.now());
        } else {
          setErrorMessage(t.auth.tryAgainLater);
        }
      } else {
        setErrorMessage(failure.status === undefined ? t.common.networkError : t.auth.loginFailed);
      }
    } finally {
      submitting.current = false;
      setPassword('');
      setShowPassword(false);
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

          <Animated.View
            style={{
              opacity: heroOpacity,
              transform: [{ scale: heroScale }],
            }}
          >
            <ChaadBaadBrandHero variant="full" subtitle={t.app.tagline} />
          </Animated.View>

          <Animated.View
            style={{
              opacity: cardOpacity,
              transform: [{ translateY: cardTranslateY }],
            }}
          >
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
                onPress={() => {
                  if (submitting.current) return;
                  setPassword('');
                  setShowPassword(false);
                  navigation.navigate('ForgotPassword');
                }}
                accessibilityRole="button"
                disabled={loading}
                accessibilityState={{ disabled: loading }}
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
              title={retryWait ? t.auth.retryAfterSeconds.replace(
                '{seconds}', language === 'ne' ? toNepaliDigits(retryWait) : String(retryWait),
              ) : t.auth.signIn}
              onPress={handleLogin}
              variant="primary"
              fullWidth
              loading={loading}
              disabled={loading || retryWait > 0}
            />
          </Card>

          <View style={styles.footerAction}>
            <Button
              title={t.auth.dontHaveAccount}
              onPress={() => {
                if (submitting.current) return;
                setPassword('');
                setShowPassword(false);
                navigation.navigate('Register');
              }}
              variant="ghost"
              disabled={loading}
            />
          </View>
          </Animated.View>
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
