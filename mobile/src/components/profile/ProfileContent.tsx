import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner, PasswordToggle } from '../auth/AuthChrome';
import {
  AppIcon,
  AppIconName,
  Button,
  Card,
  TextInput,
  getUserInitials,
} from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  THEMES,
  THEME_IDS,
  TOUCH_TARGET,
  TYPOGRAPHY,
  ThemeColors,
  ThemeId,
} from '../../constants/theme';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { extractReadableError } from '../../utils/errorMessages';
import { localizeCity } from '../../utils/marketplaceUtils';

export type ProfileNavigationTarget =
  | 'Cart'
  | 'OrdersTab'
  | 'Rituals'
  | 'Pandits'
  | 'PanditBookings'
  | 'CelebrationPlanner'
  | 'AiAssistant'
  | 'MyShop'
  | 'MyProducts'
  | 'SellerOrders'
  | 'AdminDashboard'
  | 'AdminShops'
  | 'AdminUsers';

export const THEME_LABEL_KEYS: Record<
  ThemeId,
  'themeCrimson' | 'themePaper' | 'themeDark' | 'themeOcean' | 'themeTulsi'
> = {
  crimson: 'themeCrimson',
  paper: 'themePaper',
  dark: 'themeDark',
  ocean: 'themeOcean',
  tulsi: 'themeTulsi',
};

export type InfoModalKey =
  | 'about'
  | 'howToUse'
  | 'contact'
  | 'terms'
  | 'privacy';

export interface ShortcutRowItem {
  key: string;
  title: string;
  subtitle: string;
  icon: AppIconName;
  onPress: () => void;
}

export interface AdditionalRowItem {
  key: InfoModalKey;
  label: string;
  icon: AppIconName;
}

const SWATCH_DOT_SIZE = SPACING.md;
const INDICATOR_DOT_SIZE = 10;
const ICON_TILE_SIZE = 38;
const SHEET_HANDLE_WIDTH = 40;
const SHEET_HANDLE_HEIGHT = 4;

export interface UseProfileControllerOptions {
  onNavigate: (target: ProfileNavigationTarget) => void;
  onAfterLogout?: () => void;
}

export function useProfileController({
  onNavigate,
  onAfterLogout,
}: UseProfileControllerOptions) {
  const { t, language, setLanguage } = useLanguage();
  const { user, logout, changePassword } = useAuth();
  const { themeId, colors, isDark, setThemeId } = useTheme();

  // Sub-sheet / modal states
  const [manageModalVisible, setManageModalVisible] = useState(false);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [activeInfoModal, setActiveInfoModal] = useState<InfoModalKey | null>(
    null,
  );

  // Change password states (inside Manage Account sheet)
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
  const isDelivery = user?.role === 'delivery';
  const isPandit = user?.role === 'pandit';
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
      : isDelivery
        ? {
            label: t.auth.deliveryPartner,
            icon: 'motorbike' as const,
            bg: colors.warningLight,
            fg: colors.warning,
          }
        : isPandit
          ? {
              label: t.auth.pandit,
              icon: 'hands-pray' as const,
              bg: colors.medallionBg,
              fg: isDark ? colors.accent : colors.secondary,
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
  const displayUsername = user?.username?.trim() || '';
  const displayEmail = user?.email?.trim() || '';
  const displayCity = user?.city?.trim() || '';
  const displayPhone = user?.phone_number?.trim() || '';
  const initials = getUserInitials(
    user?.first_name,
    user?.last_name,
    user?.username,
  );
  const currentLanguageLabel =
    language === 'ne' ? t.profile.nepali : t.profile.english;
  const currentThemeLabel = t.profile[THEME_LABEL_KEYS[themeId]];

  const shortcutSectionTitle = isAdmin
    ? t.admin.portalTitle
    : isSeller
      ? t.seller.portalTitle
      : isDelivery
        ? t.delivery.riderPortalTitle
        : isPandit
          ? t.pandits.portalTitle
          : t.profile.quickShortcuts;

  const shortcutItems: ShortcutRowItem[] = isAdmin
    ? [
        {
          key: 'admin-dashboard',
          title: t.admin.platformOverview,
          subtitle: t.admin.platformOverviewSubtitle,
          icon: 'dashboard',
          onPress: () => onNavigate('AdminDashboard'),
        },
        {
          key: 'admin-shops',
          title: t.admin.shopApprovals,
          subtitle: t.admin.shopApprovalsSubtitle,
          icon: 'verified',
          onPress: () => onNavigate('AdminShops'),
        },
        {
          key: 'admin-users',
          title: t.admin.manageUsers,
          subtitle: t.admin.manageUsersSubtitle,
          icon: 'users',
          onPress: () => onNavigate('AdminUsers'),
        },
      ]
    : isSeller
      ? [
          {
            key: 'seller-shop',
            title: t.seller.myShop,
            subtitle: t.seller.myShopSubtitle,
            icon: 'storefront',
            onPress: () => onNavigate('MyShop'),
          },
          {
            key: 'seller-products',
            title: t.seller.myProducts,
            subtitle: t.seller.myProductsSubtitle,
            icon: 'package',
            onPress: () => onNavigate('MyProducts'),
          },
          {
            key: 'seller-orders',
            title: t.orders.incomingOrders,
            subtitle: t.orders.incomingOrdersSubtitle,
            icon: 'receipt',
            onPress: () => onNavigate('SellerOrders'),
          },
        ]
      : isDelivery
        ? [
            {
              key: 'rider-deliveries',
              title: t.delivery.riderDashboardTitle,
              subtitle: t.delivery.myDeliveriesSubtitle,
              icon: 'motorbike',
              onPress: () => onNavigate('OrdersTab'),
            },
          ]
        : isPandit
          ? [
              {
                key: 'pandit-portal',
                title: t.pandits.portalShortcut,
                subtitle: t.pandits.portalShortcutSub,
                icon: 'hands-pray',
                onPress: () => onNavigate('OrdersTab'),
              },
            ]
          : [
          {
            key: 'customer-cart',
            title: t.cart.title,
            subtitle: t.profile.myCartSubtitle,
            icon: 'cart',
            onPress: () => onNavigate('Cart'),
          },
          {
            key: 'customer-orders',
            title: t.tabs.orders,
            subtitle: t.profile.myOrdersSubtitle,
            icon: 'orders',
            onPress: () => onNavigate('OrdersTab'),
          },
          {
            key: 'customer-pandit-bookings',
            title: t.pandits.myBookingsShortcut,
            subtitle: t.pandits.myBookingsShortcutSub,
            icon: 'hands-pray',
            onPress: () => onNavigate('PanditBookings'),
          },
          {
            key: 'customer-planner',
            title: t.planner.profileShortcutTitle,
            subtitle: t.planner.profileShortcutSub,
            icon: 'clock',
            onPress: () => onNavigate('CelebrationPlanner'),
          },
          {
            key: 'customer-rituals',
            title: t.rituals.screenTitle,
            subtitle: t.profile.lifeRitualsSubtitle,
            icon: 'flame',
            onPress: () => onNavigate('Rituals'),
          },
          {
            key: 'customer-ai',
            title: t.ai.screenTitle,
            subtitle: t.profile.saathiAiSubtitle,
            icon: 'sparkle',
            onPress: () => onNavigate('AiAssistant'),
          },
        ];

  const additionalRows: AdditionalRowItem[] = [
    { key: 'about', label: t.profile.aboutUs, icon: 'info' },
    { key: 'howToUse', label: t.profile.howToUse, icon: 'help-circle' },
    { key: 'contact', label: t.profile.contactUs, icon: 'mail' },
    { key: 'terms', label: t.profile.termsTitle, icon: 'file-document' },
    { key: 'privacy', label: t.profile.privacyTitle, icon: 'shield-check' },
  ];

  const infoMeta: Record<InfoModalKey, { title: string; icon: AppIconName }> = {
    about: { title: t.profile.aboutTitle, icon: 'info' },
    howToUse: { title: t.profile.howToUse, icon: 'help-circle' },
    contact: { title: t.profile.contactUs, icon: 'mail' },
    terms: { title: t.profile.termsTitle, icon: 'file-document' },
    privacy: { title: t.profile.privacyTitle, icon: 'shield-check' },
  };

  const hasOpenSubSheet = Boolean(
    manageModalVisible ||
      languageModalVisible ||
      themeModalVisible ||
      activeInfoModal !== null,
  );

  const closeActiveSubSheet = useCallback(() => {
    if (activeInfoModal !== null) {
      setActiveInfoModal(null);
      return;
    }
    if (themeModalVisible) {
      setThemeModalVisible(false);
      return;
    }
    if (languageModalVisible) {
      setLanguageModalVisible(false);
      return;
    }
    if (manageModalVisible) {
      setManageModalVisible(false);
    }
  }, [
    activeInfoModal,
    languageModalVisible,
    manageModalVisible,
    themeModalVisible,
  ]);

  const closeAllSubSheets = useCallback(() => {
    setManageModalVisible(false);
    setLanguageModalVisible(false);
    setThemeModalVisible(false);
    setActiveInfoModal(null);
  }, []);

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
        extractReadableError(
          error,
          t.auth.changePasswordFailed,
          t.common.networkError,
        ),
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
          closeAllSubSheets();
          onAfterLogout?.();
          await logout();
        },
      },
    ]);
  };

  const handleOpenSupportEmail = async () => {
    const mailUrl = `mailto:${t.profile.contactEmailValue}`;
    try {
      const supported = await Linking.canOpenURL(mailUrl);
      if (supported) {
        await Linking.openURL(mailUrl);
      } else {
        Alert.alert(t.profile.contactUs, t.profile.emailOpenFailed);
      }
    } catch {
      Alert.alert(t.profile.contactUs, t.profile.emailOpenFailed);
    }
  };

  return {
    t,
    language,
    setLanguage,
    themeId,
    setThemeId,
    colors,
    isDark,
    isAdmin,
    isSeller,
    activeOnLightTint,
    roleConfig,
    displayName,
    displayUsername,
    displayEmail,
    displayCity,
    displayPhone,
    initials,
    currentLanguageLabel,
    currentThemeLabel,
    shortcutSectionTitle,
    shortcutItems,
    additionalRows,
    infoMeta,
    manageModalVisible,
    setManageModalVisible,
    languageModalVisible,
    setLanguageModalVisible,
    themeModalVisible,
    setThemeModalVisible,
    activeInfoModal,
    setActiveInfoModal,
    hasOpenSubSheet,
    closeActiveSubSheet,
    closeAllSubSheets,
    showPasswordForm,
    setShowPasswordForm,
    oldPassword,
    setOldPassword,
    newPassword,
    setNewPassword,
    newPassword2,
    setNewPassword2,
    showOldPass,
    setShowOldPass,
    showNewPass,
    setShowNewPass,
    showNewPass2,
    setShowNewPass2,
    changingPass,
    passMessage,
    passError,
    setPassError,
    handleChangePassword,
    handleLogout,
    handleOpenSupportEmail,
  };
}

export type ProfileController = ReturnType<typeof useProfileController>;

export function ProfileSections({
  controller,
  compactHorizontalPadding = false,
}: {
  controller: ProfileController;
  compactHorizontalPadding?: boolean;
}) {
  const {
    t,
    language,
    themeId,
    colors,
    isDark,
    isAdmin,
    activeOnLightTint,
    roleConfig,
    displayName,
    displayEmail,
    displayCity,
    initials,
    currentLanguageLabel,
    currentThemeLabel,
    shortcutSectionTitle,
    shortcutItems,
    additionalRows,
    setManageModalVisible,
    setLanguageModalVisible,
    setThemeModalVisible,
    setActiveInfoModal,
    setPassError,
    handleLogout,
  } = controller;

  const horizontalMargin = compactHorizontalPadding ? SPACING.md : SPACING.lg;
  const styles = useMemo(
    () => createStyles(colors, isDark, horizontalMargin),
    [colors, isDark, horizontalMargin],
  );
  const activeOnSecondaryTint = isDark
    ? colors.statusTomorrowText
    : colors.primaryDark;

  return (
    <View>
      {/* 1. Top Profile Card */}
      <Card variant="default" padding="lg" style={styles.profileCard}>
        <View style={styles.userHeaderRow}>
          <View style={styles.avatarCircle}>
            <Text maxFontSizeMultiplier={1.25} style={styles.avatarText}>
              {initials}
            </Text>
          </View>

          <View style={styles.userIdentityCol}>
            {displayName ? (
              <Text numberOfLines={2} style={styles.userName}>
                {displayName}
              </Text>
            ) : null}

            {displayEmail ? (
              <Text numberOfLines={1} style={styles.userEmail}>
                {displayEmail}
              </Text>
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
        </View>

        <Button
          title={t.profile.manageAccount}
          onPress={() => {
            setPassError('');
            setManageModalVisible(true);
          }}
          variant="primary"
          fullWidth
          icon={
            <AppIcon
              name="settings"
              size={ICON_SIZES.sm}
              color={colors.textOnPrimary}
            />
          }
        />
      </Card>

      {/* 2. Role Shortcuts Grouped Card */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionLabel}>{shortcutSectionTitle}</Text>
        <Card variant="default" padding="xs" style={styles.groupedCard}>
          {shortcutItems.map((item, idx) => {
            const isLast = idx === shortcutItems.length - 1;
            return (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${item.subtitle}`}
                style={({ pressed }) => [
                  styles.groupRow,
                  !isLast && styles.groupRowDivider,
                  pressed && styles.rowPressed,
                ]}
              >
                <View
                  style={[
                    styles.iconTile,
                    isAdmin ? styles.iconTileSecondary : styles.iconTilePrimary,
                  ]}
                >
                  <AppIcon
                    name={item.icon}
                    size={ICON_SIZES.sm}
                    color={isAdmin ? activeOnSecondaryTint : activeOnLightTint}
                  />
                </View>
                <View style={styles.rowTextCol}>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={2} style={styles.rowSubtitle}>
                    {item.subtitle}
                  </Text>
                </View>
                <AppIcon
                  name="chevron-right"
                  size={ICON_SIZES.sm}
                  color={colors.textSecondary}
                />
              </Pressable>
            );
          })}
        </Card>
      </View>

      {/* 3. Settings Grouped Card */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionLabel}>{t.profile.settingsSection}</Text>
        <Card variant="default" padding="xs" style={styles.groupedCard}>
          <Pressable
            onPress={() => setLanguageModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`${t.profile.languageShort}: ${currentLanguageLabel}`}
            style={({ pressed }) => [
              styles.groupRow,
              styles.groupRowDivider,
              pressed && styles.rowPressed,
            ]}
          >
            <View style={[styles.iconTile, styles.iconTilePrimary]}>
              <AppIcon
                name="globe"
                size={ICON_SIZES.sm}
                color={activeOnLightTint}
              />
            </View>
            <View style={styles.rowTextCol}>
              <Text numberOfLines={1} style={styles.rowTitle}>
                {t.profile.languageShort}
              </Text>
            </View>
            <View style={styles.rowRightGroup}>
              <Text numberOfLines={1} style={styles.rowValueText}>
                {currentLanguageLabel}
              </Text>
              <AppIcon
                name="chevron-right"
                size={ICON_SIZES.sm}
                color={colors.textSecondary}
              />
            </View>
          </Pressable>

          <Pressable
            onPress={() => setThemeModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`${t.profile.themeLabel}: ${currentThemeLabel}`}
            style={({ pressed }) => [
              styles.groupRow,
              pressed && styles.rowPressed,
            ]}
          >
            <View style={[styles.iconTile, styles.iconTileSecondary]}>
              <AppIcon
                name="palette"
                size={ICON_SIZES.sm}
                color={activeOnSecondaryTint}
              />
            </View>
            <View style={styles.rowTextCol}>
              <Text numberOfLines={1} style={styles.rowTitle}>
                {t.profile.themeLabel}
              </Text>
            </View>
            <View style={styles.rowRightGroup}>
              <View
                style={[
                  styles.inlineThemeDot,
                  {
                    backgroundColor: THEMES[themeId].primary,
                    borderColor: THEMES[themeId].primaryDark,
                  },
                ]}
              />
              <Text numberOfLines={1} style={styles.rowValueText}>
                {currentThemeLabel}
              </Text>
              <AppIcon
                name="chevron-right"
                size={ICON_SIZES.sm}
                color={colors.textSecondary}
              />
            </View>
          </Pressable>
        </Card>
      </View>

      {/* 4. Additional Grouped Card */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionLabel}>{t.profile.additionalSection}</Text>
        <Card variant="default" padding="xs" style={styles.groupedCard}>
          {additionalRows.map((row, idx) => {
            const isLast = idx === additionalRows.length - 1;
            return (
              <Pressable
                key={row.key}
                onPress={() => setActiveInfoModal(row.key)}
                accessibilityRole="button"
                accessibilityLabel={row.label}
                style={({ pressed }) => [
                  styles.groupRow,
                  !isLast && styles.groupRowDivider,
                  pressed && styles.rowPressed,
                ]}
              >
                <View style={[styles.iconTile, styles.iconTileNeutral]}>
                  <AppIcon
                    name={row.icon}
                    size={ICON_SIZES.sm}
                    color={colors.secondary}
                  />
                </View>
                <View style={styles.rowTextCol}>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {row.label}
                  </Text>
                </View>
                <AppIcon
                  name="chevron-right"
                  size={ICON_SIZES.sm}
                  color={colors.textSecondary}
                />
              </Pressable>
            );
          })}
        </Card>
      </View>

      {/* 5. Bottom Sign Out & Version Footer */}
      <View style={styles.footerBlock}>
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
        <Text style={styles.versionFooterText}>{t.profile.versionFooter}</Text>
      </View>
    </View>
  );
}

export function ProfileSubSheets({
  controller,
  useNativeModal = true,
}: {
  controller: ProfileController;
  useNativeModal?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const {
    t,
    language,
    setLanguage,
    themeId,
    setThemeId,
    colors,
    isDark,
    activeOnLightTint,
    roleConfig,
    displayUsername,
    displayEmail,
    displayCity,
    displayPhone,
    infoMeta,
    manageModalVisible,
    setManageModalVisible,
    languageModalVisible,
    setLanguageModalVisible,
    themeModalVisible,
    setThemeModalVisible,
    activeInfoModal,
    setActiveInfoModal,
    showPasswordForm,
    setShowPasswordForm,
    oldPassword,
    setOldPassword,
    newPassword,
    setNewPassword,
    newPassword2,
    setNewPassword2,
    showOldPass,
    setShowOldPass,
    showNewPass,
    setShowNewPass,
    showNewPass2,
    setShowNewPass2,
    changingPass,
    passMessage,
    passError,
    setPassError,
    handleChangePassword,
    handleLogout,
    handleOpenSupportEmail,
  } = controller;

  const styles = useMemo(
    () => createStyles(colors, isDark, SPACING.lg),
    [colors, isDark],
  );
  const sheetBottomPadding = Math.max(insets.bottom, SPACING.md) + SPACING.sm;

  const renderHost = (
    visible: boolean,
    onRequestClose: () => void,
    content: React.ReactNode,
  ) => {
    if (useNativeModal) {
      return (
        <Modal
          visible={visible}
          transparent
          animationType="slide"
          onRequestClose={onRequestClose}
        >
          {content}
        </Modal>
      );
    }
    if (!visible) {
      return null;
    }
    return <View style={styles.inlineSheetHost}>{content}</View>;
  };

  return (
    <>
      {/* Bottom Sheet 1: Manage Account */}
      {renderHost(
        manageModalVisible,
        () => setManageModalVisible(false),
        <KeyboardAvoidingView
          style={styles.sheetOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setManageModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
          />
          <View
            style={[
              styles.sheetCard,
              styles.sheetCardTall,
              { paddingBottom: sheetBottomPadding },
            ]}
          >
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeaderRow}>
              <View style={styles.sheetHeaderTextCol}>
                <Text style={styles.sheetTitle}>{t.profile.manageAccount}</Text>
                <Text style={styles.sheetSubtitle}>
                  {t.profile.manageAccountSubtitle}
                </Text>
              </View>
              <Pressable
                onPress={() => setManageModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  pressed && styles.controlPressed,
                ]}
              >
                <AppIcon
                  name="close"
                  size={ICON_SIZES.md}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.sheetScrollBody}
            >
              <View style={styles.accountDetailsBox}>
                {displayUsername ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>
                      {t.profile.usernameLabel}
                    </Text>
                    <Text style={styles.detailValue}>{displayUsername}</Text>
                  </View>
                ) : null}

                {displayEmail ? (
                  <View style={[styles.detailRow, styles.detailRowDivider]}>
                    <Text style={styles.detailLabel}>{t.profile.emailLabel}</Text>
                    <Text style={styles.detailValue}>{displayEmail}</Text>
                  </View>
                ) : null}

                <View style={[styles.detailRow, styles.detailRowDivider]}>
                  <Text style={styles.detailLabel}>{t.profile.role}</Text>
                  <Text style={styles.detailValue}>{roleConfig.label}</Text>
                </View>

                {displayCity ? (
                  <View style={[styles.detailRow, styles.detailRowDivider]}>
                    <Text style={styles.detailLabel}>{t.common.city}</Text>
                    <Text style={styles.detailValue}>
                      {localizeCity(displayCity, language)}
                    </Text>
                  </View>
                ) : null}

                {displayPhone ? (
                  <View style={[styles.detailRow, styles.detailRowDivider]}>
                    <Text style={styles.detailLabel}>{t.profile.phoneLabel}</Text>
                    <Text style={styles.detailValue}>{displayPhone}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.passwordBox}>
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
                    pressed && styles.controlPressed,
                  ]}
                >
                  <View style={styles.collapseTitleRow}>
                    <AppIcon
                      name="lock-reset"
                      size={ICON_SIZES.md}
                      color={colors.secondary}
                    />
                    <Text style={styles.collapseTitle}>
                      {t.auth.changePassword}
                    </Text>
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
              </View>

              <Text style={styles.resetHintText}>
                {t.profile.resetPasswordHint}
              </Text>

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
            </ScrollView>
          </View>
        </KeyboardAvoidingView>,
      )}

      {/* Bottom Sheet 2: Language Picker */}
      {renderHost(
        languageModalVisible,
        () => setLanguageModalVisible(false),
        <View style={styles.sheetOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setLanguageModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
          />
          <View style={[styles.sheetCard, { paddingBottom: sheetBottomPadding }]}>
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeaderRow}>
              <Text style={styles.sheetTitle}>{t.profile.selectLanguage}</Text>
              <Pressable
                onPress={() => setLanguageModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  pressed && styles.controlPressed,
                ]}
              >
                <AppIcon
                  name="close"
                  size={ICON_SIZES.md}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <View
              style={styles.sheetOptionsList}
              accessibilityRole="radiogroup"
              accessibilityLabel={t.profile.selectLanguage}
            >
              {(
                [
                  { code: 'en' as const, label: t.profile.english },
                  { code: 'ne' as const, label: t.profile.nepali },
                ] as const
              ).map((opt) => {
                const selected = language === opt.code;
                return (
                  <Pressable
                    key={opt.code}
                    onPress={() => {
                      setLanguage(opt.code);
                      setLanguageModalVisible(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.pickerOptionRow,
                      selected && styles.pickerOptionRowActive,
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <AppIcon
                      name="globe"
                      size={ICON_SIZES.sm}
                      color={selected ? activeOnLightTint : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.pickerOptionLabel,
                        selected && styles.pickerOptionLabelActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {selected ? (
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
          </View>
        </View>,
      )}

      {/* Bottom Sheet 3: Theme Picker */}
      {renderHost(
        themeModalVisible,
        () => setThemeModalVisible(false),
        <View style={styles.sheetOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setThemeModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
          />
          <View
            style={[
              styles.sheetCard,
              styles.sheetCardTall,
              { paddingBottom: sheetBottomPadding },
            ]}
          >
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeaderRow}>
              <View style={styles.sheetHeaderTextCol}>
                <Text style={styles.sheetTitle}>{t.profile.selectTheme}</Text>
                <Text style={styles.sheetSubtitle}>{t.profile.themeHint}</Text>
              </View>
              <Pressable
                onPress={() => setThemeModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  pressed && styles.controlPressed,
                ]}
              >
                <AppIcon
                  name="close"
                  size={ICON_SIZES.md}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetOptionsList}
              accessibilityRole="radiogroup"
              accessibilityLabel={t.profile.selectTheme}
            >
              {THEME_IDS.map((id) => {
                const selected = themeId === id;
                const palette = THEMES[id];
                const label = t.profile[THEME_LABEL_KEYS[id]];

                return (
                  <Pressable
                    key={id}
                    onPress={() => setThemeId(id)}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.pickerOptionRow,
                      selected && styles.pickerOptionRowActive,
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
                      style={[
                        styles.pickerOptionLabel,
                        selected && styles.pickerOptionLabelActive,
                      ]}
                    >
                      {label}
                    </Text>
                    {selected ? (
                      <AppIcon
                        name="check"
                        size={ICON_SIZES.sm}
                        color={activeOnLightTint}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>,
      )}

      {/* Bottom Sheet 4: Additional Support & Legal Modals */}
      {renderHost(
        activeInfoModal !== null,
        () => setActiveInfoModal(null),
        <View style={styles.sheetOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setActiveInfoModal(null)}
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
          />
          {activeInfoModal ? (
            <View
              style={[
                styles.sheetCard,
                styles.sheetCardTall,
                { paddingBottom: sheetBottomPadding },
              ]}
            >
              <View style={styles.sheetHandle} />

              <View style={styles.sheetHeaderRow}>
                <View style={styles.infoTitleRow}>
                  <View style={[styles.iconTile, styles.iconTilePrimary]}>
                    <AppIcon
                      name={infoMeta[activeInfoModal].icon}
                      size={ICON_SIZES.sm}
                      color={activeOnLightTint}
                    />
                  </View>
                  <Text numberOfLines={2} style={styles.sheetTitle}>
                    {infoMeta[activeInfoModal].title}
                  </Text>
                </View>

                <Pressable
                  onPress={() => setActiveInfoModal(null)}
                  accessibilityRole="button"
                  accessibilityLabel={t.common.close}
                  style={({ pressed }) => [
                    styles.sheetCloseBtn,
                    pressed && styles.controlPressed,
                  ]}
                >
                  <AppIcon
                    name="close"
                    size={ICON_SIZES.md}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.sheetScrollBody}
              >
                {activeInfoModal === 'about' ? (
                  <View style={styles.infoPanel}>
                    <Text style={styles.infoBodyText}>
                      {t.profile.aboutBody}
                    </Text>
                  </View>
                ) : null}

                {activeInfoModal === 'howToUse' ? (
                  <View style={styles.infoListGap}>
                    {t.profile.howToUseSteps.map((step) => (
                      <View key={step.title} style={styles.infoPanel}>
                        <Text style={styles.infoSectionHeading}>
                          {step.title}
                        </Text>
                        <Text style={styles.infoBodyText}>
                          {step.description}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {activeInfoModal === 'contact' ? (
                  <View style={styles.infoListGap}>
                    <Text style={styles.infoBodyText}>
                      {t.profile.contactIntro}
                    </Text>

                    <View style={styles.infoPanel}>
                      <Text style={styles.contactFieldLabel}>
                        {t.profile.contactEmailLabel}
                      </Text>
                      <Pressable
                        onPress={handleOpenSupportEmail}
                        accessibilityRole="link"
                        accessibilityLabel={t.profile.contactEmailValue}
                        style={({ pressed }) => [
                          styles.contactEmailLink,
                          pressed && styles.controlPressed,
                        ]}
                      >
                        <AppIcon
                          name="mail"
                          size={ICON_SIZES.sm}
                          color={colors.primary}
                        />
                        <Text style={styles.contactEmailText}>
                          {t.profile.contactEmailValue}
                        </Text>
                      </Pressable>

                      <View style={styles.contactFieldGap}>
                        <Text style={styles.contactFieldLabel}>
                          {t.profile.contactRegionLabel}
                        </Text>
                        <Text style={styles.infoBodyText}>
                          {t.profile.contactRegionValue}
                        </Text>
                      </View>

                      <View style={styles.contactFieldGap}>
                        <Text style={styles.contactFieldLabel}>
                          {t.profile.contactHoursLabel}
                        </Text>
                        <Text style={styles.infoBodyText}>
                          {t.profile.contactHoursValue}
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : null}

                {activeInfoModal === 'terms' ? (
                  <View style={styles.infoListGap}>
                    {t.profile.termsSections.map((sec) => (
                      <View key={sec.heading} style={styles.infoPanel}>
                        <Text style={styles.infoSectionHeading}>
                          {sec.heading}
                        </Text>
                        <Text style={styles.infoBodyText}>{sec.body}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {activeInfoModal === 'privacy' ? (
                  <View style={styles.infoListGap}>
                    {t.profile.privacySections.map((sec) => (
                      <View key={sec.heading} style={styles.infoPanel}>
                        <Text style={styles.infoSectionHeading}>
                          {sec.heading}
                        </Text>
                        <Text style={styles.infoBodyText}>{sec.body}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </ScrollView>

              <View style={styles.infoFooterActions}>
                {activeInfoModal === 'contact' ? (
                  <Button
                    title={t.profile.emailSupportCta}
                    onPress={handleOpenSupportEmail}
                    variant="primary"
                    fullWidth
                    icon={
                      <AppIcon
                        name="mail"
                        size={ICON_SIZES.sm}
                        color={colors.textOnPrimary}
                      />
                    }
                  />
                ) : null}

                <Button
                  title={t.common.close}
                  onPress={() => setActiveInfoModal(null)}
                  variant={activeInfoModal === 'contact' ? 'secondary' : 'primary'}
                  fullWidth
                />
              </View>
            </View>
          ) : null}
        </View>,
      )}
    </>
  );
}

function createStyles(
  colors: ThemeColors,
  isDark: boolean,
  horizontalMargin: number,
) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  const activeOnSecondaryTint = isDark
    ? colors.statusTomorrowText
    : colors.primaryDark;

  return StyleSheet.create({
    inlineSheetHost: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      zIndex: 30,
    },
    profileCard: {
      marginHorizontal: horizontalMargin,
      marginBottom: SPACING.lg,
      gap: SPACING.md,
    },
    userHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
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
      flexShrink: 0,
    },
    avatarText: {
      ...TYPOGRAPHY.heading,
      color: activeOnLightTint,
    },
    userIdentityCol: {
      flex: 1,
      minWidth: 0,
    },
    userName: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    userEmail: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginTop: SPACING.sm,
    },
    roleChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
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
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
    },
    cityBadgeText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    sectionBlock: {
      marginHorizontal: horizontalMargin,
      marginBottom: SPACING.lg,
    },
    sectionLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: SPACING.xs,
      paddingHorizontal: SPACING.xs,
    },
    groupedCard: {
      padding: 0,
      overflow: 'hidden',
      borderColor: colors.border,
    },
    groupRow: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      backgroundColor: colors.surface,
    },
    groupRowDivider: {
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.border,
    },
    rowPressed: {
      opacity: OPACITY.pressed,
      backgroundColor: colors.surfaceElevated,
    },
    iconTile: {
      width: ICON_TILE_SIZE,
      height: ICON_TILE_SIZE,
      borderRadius: BORDER_RADIUS.md,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    iconTilePrimary: {
      backgroundColor: colors.primaryLight,
    },
    iconTileSecondary: {
      backgroundColor: colors.accentLight,
    },
    iconTileNeutral: {
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    rowTextCol: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    rowSubtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    rowRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      flexShrink: 0,
      maxWidth: '48%',
    },
    rowValueText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
      flexShrink: 1,
    },
    inlineThemeDot: {
      width: INDICATOR_DOT_SIZE,
      height: INDICATOR_DOT_SIZE,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: BORDER_WIDTH.hairline,
    },
    footerBlock: {
      marginHorizontal: horizontalMargin,
      marginTop: SPACING.xs,
      gap: SPACING.md,
    },
    versionFooterText: {
      ...TYPOGRAPHY.caption,
      color: colors.textMuted,
      textAlign: 'center',
    },
    sheetOverlay: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'flex-end',
    },
    sheetCard: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: BORDER_RADIUS.xl,
      borderTopRightRadius: BORDER_RADIUS.xl,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      ...SHADOWS.lg,
    },
    sheetCardTall: {
      maxHeight: '85%',
    },
    sheetHandle: {
      width: SHEET_HANDLE_WIDTH,
      height: SHEET_HANDLE_HEIGHT,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: SPACING.md,
    },
    sheetHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    sheetHeaderTextCol: {
      flex: 1,
      minWidth: 0,
    },
    infoTitleRow: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    sheetTitle: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
      flexShrink: 1,
    },
    sheetSubtitle: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    sheetCloseBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetScrollBody: {
      gap: SPACING.md,
      paddingBottom: SPACING.sm,
    },
    sheetOptionsList: {
      gap: SPACING.sm,
      paddingBottom: SPACING.sm,
    },
    pickerOptionRow: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
    },
    pickerOptionRowActive: {
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    pickerOptionLabel: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.medium,
      color: colors.textPrimary,
    },
    pickerOptionLabelActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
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
    accountDetailsBox: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
    },
    detailRow: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.md,
      paddingVertical: SPACING.sm,
    },
    detailRowDivider: {
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.border,
    },
    detailLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    detailValue: {
      flex: 1,
      minWidth: 0,
      textAlign: 'right',
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    passwordBox: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    collapseHeader: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    collapseTitleRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    collapseTitle: {
      ...TYPOGRAPHY.subtitle,
      color: activeOnSecondaryTint,
      flexShrink: 1,
    },
    bannerTopGap: {
      marginTop: SPACING.xs,
      marginBottom: SPACING.xs,
    },
    passwordForm: {
      marginTop: SPACING.sm,
      paddingBottom: SPACING.sm,
    },
    resetHintText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      lineHeight: 18,
    },
    infoListGap: {
      gap: SPACING.sm,
    },
    infoPanel: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.md,
      gap: SPACING.xs,
    },
    infoSectionHeading: {
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnSecondaryTint,
    },
    infoBodyText: {
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      lineHeight: 22,
    },
    contactFieldLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textSecondary,
    },
    contactFieldGap: {
      marginTop: SPACING.sm,
      paddingTop: SPACING.sm,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.border,
      gap: SPACING.xxs,
    },
    contactEmailLink: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    contactEmailText: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    infoFooterActions: {
      marginTop: SPACING.md,
      gap: SPACING.sm,
    },
    controlPressed: {
      opacity: OPACITY.pressed,
    },
  });
}
