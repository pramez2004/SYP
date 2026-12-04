import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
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
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { FestivalTradition } from '../../types/api';
import { AppIcon } from '../ui/AppIcon';

export type TraditionFilterValue = 'all' | FestivalTradition;

const TRADITION_PAIRS: readonly (readonly FestivalTradition[])[] = [
  ['hinduism', 'buddhism'],
  ['islam', 'kirat'],
  ['christianity', 'prakriti'],
  ['bon', 'jainism'],
  ['sikhism', 'bahai'],
];

export interface TraditionPickerModalProps {
  visible: boolean;
  selected: TraditionFilterValue;
  onSelect: (value: TraditionFilterValue) => void;
  onClose: () => void;
}

export function TraditionPickerModal({
  visible,
  selected,
  onSelect,
  onClose,
}: TraditionPickerModalProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const handleSelect = (value: TraditionFilterValue) => {
    onSelect(value);
    onClose();
  };

  const isAllActive = selected === 'all';
  const activeCheckColor = isDark ? colors.textPrimary : colors.primary;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
        />

        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.sm },
          ]}
        >
          <View style={styles.handleBar} />

          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t.festivals.filterByTradition}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              style={({ pressed }) => [
                styles.closeBtn,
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
            contentContainerStyle={styles.sheetScrollContent}
          >
            {/* Full-width All Traditions option */}
            <Pressable
              onPress={() => handleSelect('all')}
              accessibilityRole="button"
              accessibilityState={{ selected: isAllActive }}
              accessibilityLabel={t.festivals.allTraditions}
              style={({ pressed }) => [
                styles.allCard,
                isAllActive ? styles.optionCardActive : styles.optionCardInactive,
                pressed && styles.controlPressed,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.optionText,
                  isAllActive && styles.optionTextActive,
                ]}
              >
                {t.festivals.allTraditions}
              </Text>
              {isAllActive ? (
                <AppIcon
                  name="check"
                  size={ICON_SIZES.sm}
                  color={activeCheckColor}
                />
              ) : null}
            </Pressable>

            {/* 2-column grid of all 10 Nepali traditions */}
            <View style={styles.gridWrap}>
              {TRADITION_PAIRS.map((pair, rowIdx) => (
                <View key={`trad-row-${rowIdx}`} style={styles.gridRow}>
                  {pair.map((key) => {
                    const isActive = selected === key;
                    const label = t.festivals.traditions[key];

                    return (
                      <Pressable
                        key={key}
                        onPress={() => handleSelect(key)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        accessibilityLabel={`${t.festivals.traditionLabel}: ${label}`}
                        style={({ pressed }) => [
                          styles.gridCard,
                          isActive
                            ? styles.optionCardActive
                            : styles.optionCardInactive,
                          pressed && styles.controlPressed,
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          maxFontSizeMultiplier={1.25}
                          style={[
                            styles.optionText,
                            styles.gridCardText,
                            isActive && styles.optionTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                        {isActive ? (
                          <AppIcon
                            name="check"
                            size={ICON_SIZES.sm}
                            color={activeCheckColor}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export interface TraditionFilterButtonProps {
  selected: TraditionFilterValue;
  onSelect: (value: TraditionFilterValue) => void;
  style?: StyleProp<ViewStyle>;
}

export function TraditionFilterButton({
  selected,
  onSelect,
  style,
}: TraditionFilterButtonProps) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [pickerVisible, setPickerVisible] = useState(false);

  const isFiltered = selected !== 'all';
  const pillLabel = isFiltered
    ? t.festivals.traditions[selected]
    : t.festivals.filter;
  const activeAccent = isDark ? colors.textPrimary : colors.primaryDark;

  return (
    <>
      <Pressable
        onPress={() => setPickerVisible(true)}
        accessibilityRole="button"
        accessibilityLabel={`${t.festivals.filterByTradition}: ${pillLabel}`}
        style={({ pressed }) => [
          styles.triggerPill,
          isFiltered ? styles.triggerPillActive : styles.triggerPillIdle,
          pressed && styles.controlPressed,
          style,
        ]}
      >
        <AppIcon
          name="filter"
          size={ICON_SIZES.xs}
          color={isFiltered ? activeAccent : colors.secondary}
        />
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
          style={[
            styles.triggerText,
            isFiltered ? styles.triggerTextActive : styles.triggerTextIdle,
          ]}
        >
          {pillLabel}
        </Text>
        <AppIcon
          name="chevron-down"
          size={ICON_SIZES.xs}
          color={isFiltered ? activeAccent : colors.textSecondary}
        />
      </Pressable>

      <TraditionPickerModal
        visible={pickerVisible}
        selected={selected}
        onSelect={onSelect}
        onClose={() => setPickerVisible(false)}
      />
    </>
  );
}

export const TraditionFilterBar = TraditionFilterButton;

const HANDLE_WIDTH = SPACING.xl + SPACING.sm;
const HANDLE_HEIGHT = SPACING.xs;

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  return StyleSheet.create({
    triggerPill: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm + SPACING.xs,
    },
    triggerPillIdle: {
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    triggerPillActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
    },
    triggerText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      flexShrink: 1,
    },
    triggerTextIdle: {
      color: colors.secondary,
    },
    triggerTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: BORDER_RADIUS.xl,
      borderTopRightRadius: BORDER_RADIUS.xl,
      paddingTop: SPACING.sm,
      paddingHorizontal: SPACING.md,
      maxHeight: '80%',
      ...SHADOWS.lg,
    },
    handleBar: {
      alignSelf: 'center',
      width: HANDLE_WIDTH,
      height: HANDLE_HEIGHT,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.border,
      marginBottom: SPACING.sm,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    sheetTitle: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.subtitle,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.textPrimary : colors.primaryDark,
    },
    closeBtn: {
      minWidth: TOUCH_TARGET.min,
      minHeight: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.full,
    },
    sheetScrollContent: {
      paddingBottom: SPACING.sm,
      gap: SPACING.sm,
    },
    allCard: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
    },
    gridWrap: {
      gap: SPACING.xs,
    },
    gridRow: {
      flexDirection: 'row',
      gap: SPACING.xs,
    },
    gridCard: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.xs,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.sm + SPACING.xs,
    },
    optionCardActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
    },
    optionCardInactive: {
      backgroundColor: colors.background,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
    },
    optionText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    gridCardText: {
      flex: 1,
      minWidth: 0,
    },
    optionTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    controlPressed: {
      opacity: OPACITY.pressed,
    },
  });
}
