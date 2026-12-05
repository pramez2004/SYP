import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
  ThemeColors,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useProfileDrawer } from '../../context/ProfileDrawerContext';
import { useTheme } from '../../context/ThemeContext';
import { AppIcon, useReducedMotion } from '../ui';
import {
  ProfileNavigationTarget,
  ProfileSections,
  ProfileSubSheets,
  useProfileController,
} from './ProfileContent';

const DRAWER_MAX_WIDTH = 380;
const DRAWER_WIDTH_RATIO = 0.88;
const OPEN_DURATION_MS = 260;
const CLOSE_DURATION_MS = 220;
const NAVIGATE_AFTER_CLOSE_MS = 120;

export function ProfileDrawer({
  onNavigate,
}: {
  onNavigate: (target: ProfileNavigationTarget) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { isOpen, closeProfileDrawer } = useProfileDrawer();
  const { t } = useLanguage();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const drawerWidth = Math.min(
    Math.round(screenWidth * DRAWER_WIDTH_RATIO),
    DRAWER_MAX_WIDTH,
  );

  const [mounted, setMounted] = useState(isOpen);
  const translateX = useRef(new Animated.Value(drawerWidth)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const isOpenRef = useRef(isOpen);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  isOpenRef.current = isOpen;

  const handleShortcutNavigate = useCallback(
    (target: ProfileNavigationTarget) => {
      closeProfileDrawer();
      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
      }
      if (reduceMotion) {
        onNavigate(target);
        return;
      }
      navTimerRef.current = setTimeout(() => {
        navTimerRef.current = null;
        onNavigate(target);
      }, NAVIGATE_AFTER_CLOSE_MS);
    },
    [closeProfileDrawer, onNavigate, reduceMotion],
  );

  const controller = useProfileController({
    onNavigate: handleShortcutNavigate,
    onAfterLogout: closeProfileDrawer,
  });
  const { closeAllSubSheets, hasOpenSubSheet, closeActiveSubSheet } = controller;

  useEffect(() => {
    return () => {
      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      translateX.stopAnimation();
      backdropOpacity.stopAnimation();
      translateX.setValue(drawerWidth);
      backdropOpacity.setValue(0);

      Animated.parallel([
        Animated.timing(translateX, {
          toValue: 0,
          duration: reduceMotion ? 0 : OPEN_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: reduceMotion ? 0 : OPEN_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    if (mounted) {
      translateX.stopAnimation();
      backdropOpacity.stopAnimation();
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: drawerWidth,
          duration: reduceMotion ? 0 : CLOSE_DURATION_MS,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: reduceMotion ? 0 : CLOSE_DURATION_MS,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && !isOpenRef.current) {
          setMounted(false);
          closeAllSubSheets();
        }
      });
    }
  }, [
    backdropOpacity,
    closeAllSubSheets,
    drawerWidth,
    isOpen,
    mounted,
    reduceMotion,
    translateX,
  ]);

  const handleHardwareBack = useCallback(() => {
    if (hasOpenSubSheet) {
      closeActiveSubSheet();
      return;
    }
    closeProfileDrawer();
  }, [closeActiveSubSheet, closeProfileDrawer, hasOpenSubSheet]);

  const topHeaderPadding =
    Math.max(insets.top, StatusBar.currentHeight ?? 0, SPACING.md) + SPACING.xs;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleHardwareBack}
    >
      <View style={styles.rootOverlay}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeProfileDrawer}
            accessibilityRole="button"
            accessibilityLabel={t.common.close}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawerPanel,
            {
              width: drawerWidth,
              transform: [{ translateX }],
            },
          ]}
        >
          <View style={[styles.drawerHeader, { paddingTop: topHeaderPadding }]}>
            <Text accessibilityRole="header" style={styles.drawerTitle}>
              {t.tabs.profile}
            </Text>
            <Pressable
              onPress={closeProfileDrawer}
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.closeButtonPressed,
              ]}
            >
              <AppIcon
                name="close"
                size={ICON_SIZES.md}
                color={colors.textPrimary}
              />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl,
              },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <ProfileSections controller={controller} compactHorizontalPadding />
          </ScrollView>
        </Animated.View>

        <ProfileSubSheets controller={controller} useNativeModal={false} />
      </View>
    </Modal>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    rootOverlay: {
      flex: 1,
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: colors.modalBackdrop,
    },
    drawerPanel: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 0,
      backgroundColor: colors.background,
      borderLeftWidth: BORDER_WIDTH.hairline,
      borderLeftColor: colors.border,
      ...SHADOWS.lg,
    },
    drawerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingBottom: SPACING.sm,
      borderBottomWidth: BORDER_WIDTH.hairline,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    drawerTitle: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.textPrimary,
    },
    closeButton: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeButtonPressed: {
      opacity: OPACITY.pressed,
      backgroundColor: colors.surfaceElevated,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingTop: SPACING.md,
      flexGrow: 1,
    },
  });
}
