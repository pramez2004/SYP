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
import { FeedbackBanner, PasswordToggle } from '../components/auth/AuthChrome';
import {
  AppIcon,
  Button,
  Card,
  ScreenHeader,
  SectionHeader,
  TextInput,
} from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SPACING,
  THEMES,
  THEME_IDS,
  TOUCH_TARGET,
  TYPOGRAPHY,
  ThemeColors,
  ThemeId,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { extractReadableError } from '../utils/errorMessages';
import { localizeCity } from '../utils/marketplaceUtils';

const THEME_LABEL_KEYS: Record<
  ThemeId,
  'themeCrimson' | 'themePaper' | 'themeDark' | 'themeOcean' | 'themeTulsi'
> = {
  crimson: 'themeCrimson',
  paper: 'themePaper',
  dark: 'themeDark',
  ocean: 'themeOcean',
  tulsi: 'themeTulsi',
};

const SWATCH_DOT_SIZE = SPACING.md;

function getInitials(
  firstName?: string,
  lastName?: string,
  username?: string,
): string {
  const first = firstName?.trim();
  const last = lastName?.trim();
  const handle = username?.trim();

  if (first && last) {
    const a = Array.from(first)[0] || '';
    const b = Array.from(last)[0] || '';
    return `${a}${b}`.toUpperCase();
  }
  const source = first || handle || 'U';
  return (Array.from(source)[0] || 'U').toUpperCase();
}

export default function ProfileScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { t, language, setLanguage } = useLanguage();
  const { user, logout, changePassword } = useAuth();
  const { themeId, colors, isDark, setThemeId } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showNewPass2, setShowNewPass2] = useState(false);
  const [changingPass, setChangingPass] = useState(false);
  const [passMessage, setPassMessage] = useState('');
  const [passError, setPassError] = useState('');

  const isSeller = user?.role === 'seller';
  const isAdmin = user?.role === 'admin';
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const roleConfig = isAdmin
    ? {
        label: t.auth.admin,
        icon: 'shield' as const,
        bg: colors.accentLight,
        fg: colors.statusTomorrowText,
      }
    : isSeller
      ? {
          label: t.auth.seller,
          icon: 'storefront' as const,
          bg: colors.primaryLight,
          fg: activeOnLightTint,
        }
      : {
          label: t.auth.customer,
          icon: 'user' as const,
          bg: colors.successLight,
          fg: colors.success,
        };

  const fullName = [user?.first_name?.trim(), user?.last_name?.trim()]
    .filter(Boolean)
    .join(' ');
  const displayName = fullName || user?.username?.trim() || '';
  const displayEmail = user?.email?.trim() || '';
  const displayCity = user?.city?.trim() || '';
  const initials = getInitials(user?.first_name, user?.last_name, user?.username);

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword || !newPassword2) {
      setPassError(t.common.required);
      return;
    }
    if (newPassword !== newPassword2) {
      setPassError(t.auth.passwordsDoNotMatch);
      return;
    }

    setChangingPass(true);
    setPassError('');
    setPassMessage('');
    try {
      await changePassword(oldPassword, newPassword, newPassword2);
      setPassMessage(t.auth.changePasswordSuccess);
      setOldPassword('');
      setNewPassword('');
      setNewPassword2('');
      setShowPasswordForm(false);
      Alert.alert(t.common.success, t.auth.changePasswordSuccess);
    } catch (error) {
      setPassError(
        extractReadableError(error, t.auth.changePasswordFailed, t.common.networkError),
      );
    } finally {
      setChangingPass(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(t.auth.logout, t.auth.logoutConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.auth.logout,
        style: 'destructive',
        onPress: async () => {
          await logout();
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader title={t.profile.title} />

        {/* User Info Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <View style={styles.userCenter}>
            <View style={styles.avatarCircle}>
              <Text maxFontSizeMultiplier={1.3} style={styles.avatarText}>
                {initials}
              </Text>
            </View>

            {displayName ? (
              <Text style={styles.userName}>{displayName}</Text>
            ) : null}

            {displayEmail ? (
              <Text style={styles.userEmail}>{displayEmail}</Text>
            ) : null}

            <View style={styles.badgeRow}>
              <View style={[styles.roleChip, { backgroundColor: roleConfig.bg }]}>
                <AppIcon
                  name={roleConfig.icon}
                  size={ICON_SIZES.xs}
                  color={roleConfig.fg}
                />
                <Text style={[styles.roleChipText, { color: roleConfig.fg }]}>
                  {roleConfig.label}
                </Text>
              </View>

              {displayCity ? (
                <View style={styles.cityBadge}>
                  <AppIcon
                    name="pin"
                    size={ICON_SIZES.xs}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.cityBadgeText}>
                    {localizeCity(displayCity, language)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </Card>

        {/* Language Switch Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.profile.language}
            icon={
              <AppIcon
                name="globe"
                size={ICON_SIZES.md}
                color={colors.secondary}
              />
            }
          />

          <View
            style={styles.langSelector}
            accessibilityRole="radiogroup"
            accessibilityLabel={t.profile.language}
          >
            <Pressable
              onPress={() => setLanguage('ne')}
              accessibilityRole="radio"
              accessibilityLabel={t.profile.nepali}
              accessibilityState={{ selected: language === 'ne' }}
              style={({ pressed }) => [
                styles.langBtn,
                language === 'ne' && styles.langBtnActive,
                pressed && styles.controlPressed,
              ]}
            >
              {language === 'ne' ? (
                <AppIcon
                  name="check"
                  size={ICON_SIZES.sm}
                  color={activeOnLightTint}
                />
              ) : null}
              <Text
                style={[
                  styles.langBtnText,
                  language === 'ne' && styles.langBtnTextActive,
                ]}
              >
                {t.profile.nepali}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setLanguage('en')}
              accessibilityRole="radio"
              accessibilityLabel={t.profile.english}
              accessibilityState={{ selected: language === 'en' }}
              style={({ pressed }) => [
                styles.langBtn,
                language === 'en' && styles.langBtnActive,
                pressed && styles.controlPressed,
              ]}
            >
              {language === 'en' ? (
                <AppIcon
                  name="check"
                  size={ICON_SIZES.sm}
                  color={activeOnLightTint}
                />
              ) : null}
              <Text
                style={[
                  styles.langBtnText,
                  language === 'en' && styles.langBtnTextActive,
                ]}
              >
                {t.profile.english}
              </Text>
            </Pressable>
          </View>
        </Card>

        {/* App Appearance Theme Picker Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.profile.appearance}
            icon={
              <AppIcon
                name="palette"
                size={ICON_SIZES.md}
                color={colors.secondary}
              />
            }
          />

          <View
            style={styles.themeGrid}
            accessibilityRole="radiogroup"
            accessibilityLabel={t.profile.appearance}
          >
            {THEME_IDS.map((id) => {
              const isSelected = themeId === id;
              const palette = THEMES[id];
              const label = t.profile[THEME_LABEL_KEYS[id]];

              return (
                <Pressable
                  key={id}
                  onPress={() => setThemeId(id)}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => [
                    styles.themeCard,
                    isSelected && styles.themeCardActive,
                    pressed && styles.controlPressed,
                  ]}
                >
                  <View style={styles.swatchRow}>
                    <View
                      style={[
                        styles.swatchDot,
                        {
                          backgroundColor: palette.background,
                          borderColor: palette.border,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.swatchDot,
                        {
                          backgroundColor: palette.primary,
                          borderColor: palette.primaryDark,
                        },
                      ]}
                    />
                  </View>

                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.25}
                    style={[
                      styles.themeCardText,
                      isSelected && styles.themeCardTextActive,
                    ]}
                  >
                    {label}
                  </Text>

                  {isSelected ? (
                    <AppIcon
                      name="check"
                      size={ICON_SIZES.sm}
                      color={activeOnLightTint}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Seller Portal Card (Sellers Only) */}
        {isSeller ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.seller.portalTitle}
              icon={
                <AppIcon
                  name="storefront"
                  size={ICON_SIZES.md}
                  color={colors.secondary}
                />
              }
            />

            <Pressable
              onPress={() => navigation.navigate('MyShop')}
              accessibilityRole="button"
              accessibilityLabel={t.seller.myShop}
              style={({ pressed }) => [
                styles.sellerActionRow,
                styles.sellerActionDivider,
                pressed && styles.controlPressed,
              ]}
            >
              <View style={styles.sellerActionIcon}>
                <AppIcon name="storefront" size={ICON_SIZES.sm} color={activeOnLightTint} />
              </View>
              <View style={styles.sellerActionTextWrap}>
                <Text style={styles.sellerActionTitle}>{t.seller.myShop}</Text>
                <Text style={styles.sellerActionSubtitle}>{t.seller.myShopSubtitle}</Text>
              </View>
              <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('MyProducts')}
              accessibilityRole="button"
              accessibilityLabel={t.seller.myProducts}
              style={({ pressed }) => [
                styles.sellerActionRow,
                styles.sellerActionDivider,
                pressed && styles.controlPressed,
              ]}
            >
              <View style={styles.sellerActionIcon}>
                <AppIcon name="package" size={ICON_SIZES.sm} color={activeOnLightTint} />
              </View>
              <View style={styles.sellerActionTextWrap}>
                <Text style={styles.sellerActionTitle}>{t.seller.myProducts}</Text>
                <Text style={styles.sellerActionSubtitle}>{t.seller.myProductsSubtitle}</Text>
              </View>
              <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('SellerOrders')}
              accessibilityRole="button"
              accessibilityLabel={t.orders.incomingOrders}
              style={({ pressed }) => [
                styles.sellerActionRow,
                pressed && styles.controlPressed,
              ]}
            >
              <View style={styles.sellerActionIcon}>
                <AppIcon name="receipt" size={ICON_SIZES.sm} color={activeOnLightTint} />
              </View>
              <View style={styles.sellerActionTextWrap}>
                <Text style={styles.sellerActionTitle}>{t.orders.incomingOrders}</Text>
                <Text style={styles.sellerActionSubtitle}>{t.orders.incomingOrdersSubtitle}</Text>
              </View>
              <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
            </Pressable>
          </Card>
        ) : null}

        {/* Admin Portal Card (Admins Only) */}
        {isAdmin ? (
          <Card variant="default" padding="lg" style={styles.sectionCard}>
            <SectionHeader
              title={t.admin.portalTitle}
              icon={
                <AppIcon
                  name="shield"
                  size={ICON_SIZES.md}
                  color={colors.secondary}
                />
              }
            />

            <Pressable
              onPress={() => navigation.navigate('AdminDashboard')}
              accessibilityRole="button"
              accessibilityLabel={t.admin.platformOverview}
              style={({ pressed }) => [
                styles.sellerActionRow,
                styles.sellerActionDivider,
                pressed && styles.controlPressed,
              ]}
            >
              <View style={styles.adminActionIcon}>
                <AppIcon name="dashboard" size={ICON_SIZES.sm} color={colors.secondary} />
              </View>
              <View style={styles.sellerActionTextWrap}>
                <Text style={styles.sellerActionTitle}>{t.admin.platformOverview}</Text>
                <Text style={styles.sellerActionSubtitle}>
                  {t.admin.platformOverviewSubtitle}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('AdminShops')}
              accessibilityRole="button"
              accessibilityLabel={t.admin.shopApprovals}
              style={({ pressed }) => [
                styles.sellerActionRow,
                styles.sellerActionDivider,
                pressed && styles.controlPressed,
              ]}
            >
              <View style={styles.adminActionIcon}>
                <AppIcon name="verified" size={ICON_SIZES.sm} color={colors.secondary} />
              </View>
              <View style={styles.sellerActionTextWrap}>
                <Text style={styles.sellerActionTitle}>{t.admin.shopApprovals}</Text>
                <Text style={styles.sellerActionSubtitle}>
                  {t.admin.shopApprovalsSubtitle}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('AdminUsers')}
              accessibilityRole="button"
              accessibilityLabel={t.admin.manageUsers}
              style={({ pressed }) => [
                styles.sellerActionRow,
                pressed && styles.controlPressed,
              ]}
            >
              <View style={styles.adminActionIcon}>
                <AppIcon name="users" size={ICON_SIZES.sm} color={colors.secondary} />
              </View>
              <View style={styles.sellerActionTextWrap}>
                <Text style={styles.sellerActionTitle}>{t.admin.manageUsers}</Text>
                <Text style={styles.sellerActionSubtitle}>{t.admin.manageUsersSubtitle}</Text>
              </View>
              <AppIcon name="chevron-right" size={ICON_SIZES.md} color={colors.textSecondary} />
            </Pressable>
          </Card>
        ) : null}

        {/* Password Management Card */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <Pressable
            onPress={() => {
              setShowPasswordForm((prev) => !prev);
              setPassError('');
            }}
            accessibilityRole="button"
            accessibilityLabel={t.auth.changePassword}
            accessibilityState={{ expanded: showPasswordForm }}
            style={({ pressed }) => [
              styles.collapseHeader,
              pressed && styles.collapseHeaderPressed,
            ]}
          >
            <View style={styles.collapseTitleRow}>
              <AppIcon
                name="lock-reset"
                size={ICON_SIZES.md}
                color={colors.secondary}
              />
              <Text style={styles.collapseTitle}>{t.auth.changePassword}</Text>
            </View>
            <AppIcon
              name={showPasswordForm ? 'chevron-up' : 'chevron-down'}
              size={ICON_SIZES.md}
              color={colors.textSecondary}
            />
          </Pressable>

          {!showPasswordForm && passMessage ? (
            <View style={styles.bannerTopGap}>
              <FeedbackBanner message={passMessage} variant="success" />
            </View>
          ) : null}

          {showPasswordForm ? (
            <View style={styles.passwordForm}>
              <FeedbackBanner message={passError} variant="error" />
              <FeedbackBanner message={passMessage} variant="success" />

              <TextInput
                label={t.auth.currentPassword}
                placeholder={t.auth.currentPassword}
                value={oldPassword}
                onChangeText={setOldPassword}
                secureTextEntry={!showOldPass}
                autoComplete="password"
                textContentType="password"
                editable={!changingPass}
                rightAccessory={
                  <PasswordToggle
                    visible={showOldPass}
                    onToggle={() => setShowOldPass((prev) => !prev)}
                    showLabel={t.auth.showPassword}
                    hideLabel={t.auth.hidePassword}
                  />
                }
              />

              <TextInput
                label={t.auth.newPassword}
                placeholder={t.auth.newPassword}
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showNewPass}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!changingPass}
                rightAccessory={
                  <PasswordToggle
                    visible={showNewPass}
                    onToggle={() => setShowNewPass((prev) => !prev)}
                    showLabel={t.auth.showPassword}
                    hideLabel={t.auth.hidePassword}
                  />
                }
              />

              <TextInput
                label={t.auth.confirmPassword}
                placeholder={t.auth.confirmPassword}
                value={newPassword2}
                onChangeText={setNewPassword2}
                secureTextEntry={!showNewPass2}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!changingPass}
                rightAccessory={
                  <PasswordToggle
                    visible={showNewPass2}
                    onToggle={() => setShowNewPass2((prev) => !prev)}
                    showLabel={t.auth.showPassword}
                    hideLabel={t.auth.hidePassword}
                  />
                }
              />

              <Button
                title={t.auth.changePassword}
                onPress={handleChangePassword}
                variant="primary"
                fullWidth
                loading={changingPass}
                disabled={changingPass}
              />
            </View>
          ) : null}
        </Card>

        {/* Logout Button */}
        <View style={styles.logoutWrap}>
          <Button
            title={t.auth.logout}
            onPress={handleLogout}
            variant="destructiveOutline"
            fullWidth
            icon={
              <AppIcon
                name="logout"
                size={ICON_SIZES.sm}
                color={colors.errorDark}
              />
            }
          />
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
    },
    sectionCard: {
      marginHorizontal: SPACING.lg,
      marginBottom: SPACING.md,
    },
    userCenter: {
      alignItems: 'center',
      width: '100%',
    },
    avatarCircle: {
      width: COMPONENT_SIZES.profileAvatarSize,
      height: COMPONENT_SIZES.profileAvatarSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    avatarText: {
      ...TYPOGRAPHY.heading,
      color: activeOnLightTint,
    },
    userName: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      textAlign: 'center',
      maxWidth: '100%',
    },
    userEmail: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      textAlign: 'center',
      maxWidth: '100%',
      marginTop: SPACING.xxs,
    },
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: SPACING.sm,
      marginTop: SPACING.md,
    },
    roleChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
    },
    roleChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    cityBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
    },
    cityBadgeText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    langSelector: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    langBtn: {
      flex: 1,
      minWidth: COMPONENT_SIZES.langButtonMinWidth,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
    },
    langBtnActive: {
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    langBtnText: {
      ...TYPOGRAPHY.bodyLarge,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    langBtnTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    themeGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    themeCard: {
      flexGrow: 1,
      flexBasis: COMPONENT_SIZES.langButtonMinWidth,
      minWidth: COMPONENT_SIZES.langButtonMinWidth,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      backgroundColor: colors.surfaceElevated,
    },
    themeCardActive: {
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    swatchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xxs,
      flexShrink: 0,
    },
    swatchDot: {
      width: SWATCH_DOT_SIZE,
      height: SWATCH_DOT_SIZE,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: BORDER_WIDTH.hairline,
    },
    themeCardText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    themeCardTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    controlPressed: {
      opacity: OPACITY.pressed,
    },
    collapseHeader: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    collapseHeaderPressed: {
      opacity: OPACITY.pressed,
    },
    collapseTitleRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    collapseTitle: {
      ...TYPOGRAPHY.title,
      color: colors.secondary,
      flexShrink: 1,
    },
    bannerTopGap: {
      marginTop: SPACING.md,
    },
    passwordForm: {
      marginTop: SPACING.md,
    },
    logoutWrap: {
      marginHorizontal: SPACING.lg,
      marginTop: SPACING.xs,
    },
    sellerActionRow: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      paddingVertical: SPACING.sm,
    },
    sellerActionDivider: {
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.divider,
    },
    sellerActionIcon: {
      width: COMPONENT_SIZES.dayBadgeSize,
      height: COMPONENT_SIZES.dayBadgeSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    adminActionIcon: {
      width: COMPONENT_SIZES.dayBadgeSize,
      height: COMPONENT_SIZES.dayBadgeSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.accentLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    sellerActionTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    sellerActionTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    sellerActionSubtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
  });
}
