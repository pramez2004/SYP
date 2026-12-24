import React, { forwardRef } from 'react';
import { Pressable, PressableProps, StyleSheet, Text, View, ViewStyle, StyleProp } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { TOUCH_TARGET } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AppIcon } from '../ui/AppIcon';

export function useInk() {
  const { colors, isDark } = useTheme();
  return {
    ...colors,
    fill: isDark ? colors.primaryDark : colors.primary,
    link: isDark ? colors.accent : colors.primary,
    saturday: colors.errorDark,
  };
}

type ActionProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  selected?: boolean;
  expanded?: boolean;
};

export const Action = forwardRef<React.ComponentRef<typeof View>, ActionProps>(function Action(
  { style, selected, expanded, disabled, ...rest }, ref,
) {
  const ink = useInk();
  return (
    <Pressable ref={ref} accessibilityRole="button" disabled={disabled}
      accessibilityState={{ selected, expanded, disabled: !!disabled }}
      style={({ pressed }) => [styles.action, style, pressed && { borderColor: ink.link, opacity: 0.8 },
        disabled && { opacity: 0.5 }]} {...rest} />
  );
});

export function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const ink = useInk();
  return (
    <Action selected={active} onPress={onPress} accessibilityLabel={label}
      style={[styles.choice, active && { backgroundColor: ink.primaryLight }]}>
      <Text style={{ color: active ? ink.link : ink.textPrimary, fontWeight: '600', flex: 1 }}>{label}</Text>
      {active && <AppIcon name="check" color={ink.link} />}
    </Action>
  );
}

export function Flower({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <MaterialCommunityIcons name="flower" color={color} size={size} />
    </View>
  );
}

const styles = StyleSheet.create({
  action: { minWidth: TOUCH_TARGET.min, minHeight: TOUCH_TARGET.min, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
});
