import React, { ComponentRef, useMemo, useRef, useState } from 'react';
import {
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
import { AppIcon, Button, Card, SectionHeader, TextInput } from '../components/ui';
import { APP_CONFIG } from '../constants/config';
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
import { extractReadableError } from '../utils/errorMessages';
import { localizeCity } from '../utils/marketplaceUtils';

export default function RegisterScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language, toggleLanguage } = useLanguage();
  const { register } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPassword2, setShowPassword2] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  // ONLY customer or seller — NEVER admin
  const [role, setRole] = useState<'customer' | 'seller'>('customer');
  const [city, setCity] = useState(APP_CONFIG.SUPPORTED_CITIES[0]);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const showError = (msg: string) => {
    setErrorMessage(msg);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const handleRegister = async () => {
    if (!username.trim() || !email.trim() || !password.trim() || !password2.trim()) {
      showError(t.common.required);
      return;
    }

    if (password !== password2) {
      showError(t.auth.passwordsDoNotMatch);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    try {
      await register({
        username: username.trim(),
        email: email.trim().toLowerCase(),
        password,
        password2,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: phoneNumber.trim(),
        role,
        city,
      });
    } catch (error) {
      showError(
        extractReadableError(error, t.auth.registrationFailed, t.common.networkError),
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
        ref={scrollRef}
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
            <Text accessibilityRole="header" style={styles.title}>
              {t.auth.register}
            </Text>
            <Text style={styles.subtitle}>{t.app.tagline}</Text>
          </View>

          <FeedbackBanner message={errorMessage} variant="error" />

          {/* Section 1: Account & Role */}
          <Card padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.auth.sectionAccount}
              titleStyle={styles.sectionTitle}
              style={styles.sectionHeader}
            />

            <Text style={styles.fieldLabel}>{t.auth.selectRole}</Text>
            <View
              style={styles.roleContainer}
              accessibilityRole="radiogroup"
              accessibilityLabel={t.auth.selectRole}
            >
              <Pressable
                onPress={() => setRole('customer')}
                accessibilityRole="radio"
                accessibilityLabel={t.auth.customer}
                accessibilityState={{ selected: role === 'customer' }}
                disabled={loading}
                style={({ pressed }) => [
                  styles.roleOption,
                  role === 'customer' && styles.roleOptionSelected,
                  pressed && styles.controlPressed,
                ]}
              >
                <AppIcon
                  name="user"
                  size={ICON_SIZES.sm}
                  color={role === 'customer' ? activeOnLightTint : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.roleOptionText,
                    role === 'customer' && styles.roleOptionTextSelected,
                  ]}
                >
                  {t.auth.customer}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setRole('seller')}
                accessibilityRole="radio"
                accessibilityLabel={t.auth.seller}
                accessibilityState={{ selected: role === 'seller' }}
                disabled={loading}
                style={({ pressed }) => [
                  styles.roleOption,
                  role === 'seller' && styles.roleOptionSelected,
                  pressed && styles.controlPressed,
                ]}
              >
                <AppIcon
                  name="storefront"
                  size={ICON_SIZES.sm}
                  color={role === 'seller' ? activeOnLightTint : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.roleOptionText,
                    role === 'seller' && styles.roleOptionTextSelected,
                  ]}
                >
                  {t.auth.seller}
                </Text>
              </Pressable>
            </View>

            <TextInput
              label={t.auth.username}
              required
              placeholder={t.auth.username}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              editable={!loading}
            />

            <TextInput
              label={t.auth.email}
              required
              placeholder={t.auth.emailPlaceholder}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              editable={!loading}
              containerStyle={styles.lastInput}
            />
          </Card>

          {/* Section 2: Personal Information */}
          <Card padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.auth.sectionPersonal}
              titleStyle={styles.sectionTitle}
              style={styles.sectionHeader}
            />

            <View style={styles.nameRow}>
              <TextInput
                label={t.auth.firstName}
                placeholder={t.auth.firstName}
                value={firstName}
                onChangeText={setFirstName}
                autoComplete="given-name"
                textContentType="givenName"
                editable={!loading}
                containerStyle={styles.halfCol}
              />

              <TextInput
                label={t.auth.lastName}
                placeholder={t.auth.lastName}
                value={lastName}
                onChangeText={setLastName}
                autoComplete="family-name"
                textContentType="familyName"
                editable={!loading}
                containerStyle={styles.halfCol}
              />
            </View>

            <TextInput
              label={t.auth.phone}
              placeholder={t.auth.phonePlaceholder}
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              editable={!loading}
              containerStyle={styles.lastInput}
            />
          </Card>

          {/* Section 3: City Selection */}
          <Card padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.auth.sectionCity}
              titleStyle={styles.sectionTitle}
              style={styles.sectionHeader}
            />

            <View
              style={styles.cityChips}
              accessibilityRole="radiogroup"
              accessibilityLabel={t.auth.city}
            >
              {APP_CONFIG.SUPPORTED_CITIES.map((c) => {
                const isSelected = city === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCity(c)}
                    accessibilityRole="radio"
                    accessibilityLabel={localizeCity(c, language)}
                    accessibilityState={{ selected: isSelected }}
                    disabled={loading}
                    style={({ pressed }) => [
                      styles.cityChip,
                      isSelected && styles.cityChipSelected,
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <AppIcon
                      name="pin"
                      size={ICON_SIZES.sm}
                      color={isSelected ? activeOnLightTint : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.cityChipText,
                        isSelected && styles.cityChipTextSelected,
                      ]}
                    >
                      {localizeCity(c, language)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {/* Section 4: Password */}
          <Card padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.auth.sectionSecurity}
              titleStyle={styles.sectionTitle}
              style={styles.sectionHeader}
            />

            <TextInput
              label={t.auth.password}
              required
              placeholder={t.auth.password}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!loading}
              rightAccessory={
                <PasswordToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((prev) => !prev)}
                  showLabel={t.auth.showPassword}
                  hideLabel={t.auth.hidePassword}
                />
              }
            />

            <TextInput
              label={t.auth.confirmPassword}
              required
              placeholder={t.auth.confirmPassword}
              value={password2}
              onChangeText={setPassword2}
              secureTextEntry={!showPassword2}
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!loading}
              containerStyle={styles.lastInput}
              rightAccessory={
                <PasswordToggle
                  visible={showPassword2}
                  onToggle={() => setShowPassword2((prev) => !prev)}
                  showLabel={t.auth.showPassword}
                  hideLabel={t.auth.hidePassword}
                />
              }
            />
          </Card>

          <View style={styles.submitWrap}>
            <Button
              title={t.auth.signUp}
              onPress={handleRegister}
              variant="primary"
              fullWidth
              loading={loading}
              disabled={loading}
            />
          </View>

          <View style={styles.footerAction}>
            <Button
              title={t.auth.alreadyHaveAccount}
              onPress={() => navigation.navigate('Login')}
              variant="ghost"
              disabled={loading}
            />
          </View>
        </View>
      </ScrollView>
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
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: SPACING.lg,
    },
    innerWrap: {
      width: '100%',
      maxWidth: COMPONENT_SIZES.authCardMaxWidth,
      alignSelf: 'center',
    },
    header: {
      marginBottom: SPACING.lg,
    },
    title: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    subtitle: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
    },
    sectionCard: {
      marginBottom: SPACING.md,
    },
    sectionHeader: {
      marginBottom: SPACING.md,
    },
    sectionTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.secondary,
    },
    fieldLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    roleContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    roleOption: {
      flex: 1,
      minWidth: COMPONENT_SIZES.roleOptionMinWidth,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
    },
    roleOptionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    roleOptionText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
      flexShrink: 1,
      textAlign: 'center',
    },
    roleOptionTextSelected: {
      color: activeOnLightTint,
    },
    nameRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    halfCol: {
      flex: 1,
      minWidth: COMPONENT_SIZES.halfInputMinWidth,
    },
    lastInput: {
      marginBottom: 0,
    },
    cityChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    cityChip: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      backgroundColor: colors.surfaceElevated,
    },
    cityChipSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    cityChipText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textSecondary,
    },
    cityChipTextSelected: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    controlPressed: {
      opacity: OPACITY.pressed,
    },
    submitWrap: {
      marginTop: SPACING.xs,
      marginBottom: SPACING.sm,
    },
    footerAction: {
      alignItems: 'center',
    },
  });
}
