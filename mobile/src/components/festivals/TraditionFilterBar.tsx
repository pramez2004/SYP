import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  FONT_WEIGHTS,
  OPACITY,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { FestivalTradition } from '../../types/api';

export type TraditionFilterValue = 'all' | FestivalTradition;

const TRADITION_ORDER: TraditionFilterValue[] = [
  'all',
  'hinduism',
  'buddhism',
  'islam',
  'kirat',
  'christianity',
  'prakriti',
  'bon',
  'jainism',
  'sikhism',
  'bahai',
];

export interface TraditionFilterBarProps {
  selected: TraditionFilterValue;
  onSelect: (value: TraditionFilterValue) => void;
  style?: StyleProp<ViewStyle>;
  contentPaddingHorizontal?: number;
}

export function TraditionFilterBar({
  selected,
  onSelect,
  style,
  contentPaddingHorizontal = SPACING.lg,
}: TraditionFilterBarProps) {
  const { t } = useLanguage();

  return (
    <View style={[styles.wrap, style]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: contentPaddingHorizontal },
        ]}
      >
        {TRADITION_ORDER.map((key) => {
          const isActive = selected === key;
          const label = t.festivals.traditions[key];

          return (
            <Pressable
              key={key}
              onPress={() => onSelect(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${t.festivals.traditionLabel}: ${label}`}
              style={({ pressed }) => [
                styles.chip,
                isActive ? styles.chipActive : styles.chipInactive,
                pressed && styles.chipPressed,
              ]}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.25}
                style={[
                  styles.chipText,
                  isActive ? styles.chipTextActive : styles.chipTextInactive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: SPACING.md,
  },
  scrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  chip: {
    minHeight: TOUCH_TARGET.min,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: BORDER_WIDTH.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipInactive: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.medallionRing,
  },
  chipPressed: {
    opacity: OPACITY.pressed,
  },
  chipText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  chipTextActive: {
    color: COLORS.textOnPrimary,
  },
  chipTextInactive: {
    color: COLORS.secondary,
  },
});
