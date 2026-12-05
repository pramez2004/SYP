import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import {
  AppIcon,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
} from '../components/ui';
import {
  BORDER_RADIUS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getAdminUsers, updateAdminUser } from '../services/adminService';
import { AdminUser } from '../types/api';
import { extractReadableError } from '../utils/errorMessages';

export default function AdminUsersScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user: currentUser } = useAuth();
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const loadUsers = useCallback(async () => {
    setErrorMessage('');
    try {
      const list = await getAdminUsers();
      setUsers(list);
    } catch (error) {
      setErrorMessage(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadUsers();
    const unsubscribe = navigation.addListener('focus', () => {
      loadUsers();
    });
    return unsubscribe;
  }, [loadUsers, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionError('');
    setActionSuccess('');
    loadUsers();
  };

  const confirmToggleUser = (target: AdminUser) => {
    const actionLabel = target.is_active
      ? t.admin.deactivateUser
      : t.admin.activateUser;
    Alert.alert(
      t.admin.toggleUserConfirmTitle,
      t.admin.toggleUserConfirmMessage
        .replace('{action}', actionLabel)
        .replace('{username}', target.username),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: actionLabel,
          style: target.is_active ? 'destructive' : 'default',
          onPress: async () => {
            setMutatingId(target.id);
            setActionError('');
            setActionSuccess('');
            try {
              await updateAdminUser(target.id, { is_active: !target.is_active });
              setActionSuccess(
                t.admin.userStatusUpdated.replace('{username}', target.username),
              );
              await loadUsers();
            } catch (error) {
              setActionError(
                extractReadableError(error, t.common.error, t.common.networkError),
              );
            } finally {
              setMutatingId(null);
            }
          },
        },
      ],
    );
  };

  const getRoleDisplay = (role: AdminUser['role']) => {
    if (role === 'admin') {
      return {
        label: t.auth.admin,
        bg: colors.accentLight,
        fg: colors.statusTomorrowText,
      };
    }
    if (role === 'seller') {
      return {
        label: t.auth.seller,
        bg: colors.primaryLight,
        fg: activeOnLightTint,
      };
    }
    if (role === 'delivery') {
      return {
        label: t.auth.deliveryPartner,
        bg: colors.warningLight,
        fg: colors.warning,
      };
    }
    if (role === 'pandit') {
      return {
        label: t.auth.pandit,
        bg: colors.medallionBg,
        fg: isDark ? colors.accent : colors.secondary,
      };
    }
    return {
      label: t.auth.customer,
      bg: colors.successLight,
      fg: colors.success,
    };
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
      ]}
      data={errorMessage ? [] : users}
      keyExtractor={(item) => `admin-user-${item.id}`}
      ListHeaderComponent={
        actionError || actionSuccess ? (
          <View style={styles.bannerWrap}>
            <FeedbackBanner message={actionError} variant="error" />
            <FeedbackBanner message={actionSuccess} variant="success" />
          </View>
        ) : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
      renderItem={({ item }) => {
        const isSelf = currentUser?.id === item.id;
        const roleStyle = getRoleDisplay(item.role);
        const fullName = [item.first_name?.trim(), item.last_name?.trim()]
          .filter(Boolean)
          .join(' ');

        return (
          <Card variant="default" padding="lg" style={styles.userCard}>
            <View style={styles.topRow}>
              <View style={styles.identityCol}>
                <View style={styles.usernameRow}>
                  <Text style={styles.usernameText}>{item.username}</Text>
                  {isSelf ? (
                    <View style={styles.youBadge}>
                      <Text style={styles.youBadgeText}>{t.admin.youBadge}</Text>
                    </View>
                  ) : null}
                </View>

                {fullName ? <Text style={styles.fullNameText}>{fullName}</Text> : null}
                <Text numberOfLines={2} style={styles.emailText}>
                  {item.email}
                </Text>
              </View>

              <View style={styles.badgesCol}>
                <View style={[styles.pill, { backgroundColor: roleStyle.bg }]}>
                  <Text style={[styles.pillText, { color: roleStyle.fg }]}>
                    {roleStyle.label}
                  </Text>
                </View>

                <View
                  style={[
                    styles.pill,
                    {
                      backgroundColor: item.is_active
                        ? colors.surfaceElevated
                        : colors.errorLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: item.is_active
                          ? colors.textSecondary
                          : colors.errorDark,
                      },
                    ]}
                  >
                    {item.is_active
                      ? t.admin.statusActive
                      : t.admin.statusInactive}
                  </Text>
                </View>
              </View>
            </View>

            {item.city?.trim() ? (
              <View style={styles.cityRow}>
                <AppIcon name="pin" size={ICON_SIZES.xs} color={colors.textSecondary} />
                <Text style={styles.cityText}>{item.city.trim()}</Text>
              </View>
            ) : null}

            {!isSelf ? (
              <View style={styles.actionWrap}>
                <Button
                  title={
                    item.is_active ? t.admin.deactivateUser : t.admin.activateUser
                  }
                  onPress={() => confirmToggleUser(item)}
                  variant={item.is_active ? 'destructiveOutline' : 'secondary'}
                  fullWidth
                  loading={mutatingId === item.id}
                  disabled={mutatingId !== null}
                />
              </View>
            ) : null}
          </Card>
        );
      }}
      ListEmptyComponent={
        errorMessage ? (
          <ErrorState
            message={errorMessage}
            retryLabel={t.common.retry}
            onRetry={loadUsers}
            retrying={refreshing}
          />
        ) : (
          <EmptyState iconName="users" message={t.admin.noUsersFound} />
        )
      }
    />
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    skeletonWrap: {
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    listContent: {
      padding: SPACING.md,
      flexGrow: 1,
    },
    bannerWrap: {
      marginBottom: SPACING.sm,
    },
    userCard: {
      marginBottom: SPACING.md,
    },
    topRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    identityCol: {
      flex: 1,
      minWidth: COMPONENT_SIZES.dayBadgeSize * 3,
    },
    usernameRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    usernameText: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    youBadge: {
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    youBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    fullNameText: {
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
      marginTop: SPACING.xxs,
    },
    emailText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    badgesCol: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    pill: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    pillText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    cityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.sm,
    },
    cityText: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    actionWrap: {
      marginTop: SPACING.md,
    },
  });
}
