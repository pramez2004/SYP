import React, { createContext, useContext, useState } from 'react';
import { Pressable, Text, View, TextInput, StyleSheet, Alert } from 'react-native';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { BORDER_RADIUS, SPACING, TYPOGRAPHY, TOUCH_TARGET } from '../../constants/theme';
import { AppIcon, AppIconName } from '../ui';
import { calendarCopy } from '../calendar/format';
import {
  adToBs,
  formatBsDateDisplay,
  isCivilDate,
  AD_MONTH_SHORT_EN,
  toNepaliDigits,
} from '../../utils/bsCalendar';
import { formatPrice } from '../../utils/marketplaceUtils';
import { getLocalizedTrackedTitle, getLocalizedTierShortLabel } from '../../utils/plannerUtils';
import type { Plan } from './model';

export const Locked = createContext(false);
export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap' },
  stack: { gap: SPACING.sm },
  grow: { flex: 1, minWidth: 0 },
  panel: { padding: SPACING.md, gap: SPACING.sm, borderRadius: BORDER_RADIUS.lg, borderWidth: 1 },
  target: {
    minHeight: TOUCH_TARGET.min,
    minWidth: TOUCH_TARGET.min,
    padding: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexDirection: 'row',
    gap: SPACING.sm,
  },
});
export function useCopy() {
  const { t, language } = useLanguage(),
    { colors: c, isDark } = useTheme();
  const a = t.preparation,
    b = t.planner,
    ne = language === 'ne';
  const number = (v: number | string) => (ne ? toNepaliDigits(v) : String(v));
  function date(s: string) {
    if (!isCivilDate(s)) return a.unavailable;
    const [y, m, d] = s.split('-').map(Number);
    const ad = [
      number(d),
      ne ? t.festivals.months[m - 1] : AD_MONTH_SHORT_EN[m - 1],
      number(y),
      a.ad,
    ].join(' ');
    try {
      const bs = adToBs(s);
      return formatBsDateDisplay(bs.year, bs.month, bs.day, language) + ' ' + a.bs + ' · ' + ad;
    } catch {
      return ad;
    }
  }
  return {
    a,
    b,
    c,
    t,
    language,
    number,
    ne,
    date,
    isDark,
    accent: isDark ? c.secondary : c.primaryDark,
    relative: calendarCopy(language, t).relative,
    title: (p: Plan) => getLocalizedTrackedTitle(p, language) || b.customTitleLabel,
    tier: (v: Plan['tier']) => getLocalizedTierShortLabel(v, language),
    money: (v: number | null) => (v === null ? a.unavailable : formatPrice(v, a.currency, language)),
    percent: (p: Plan) => a.ready.replace('{percent}', number(p.readiness_percent)),
    count: (p: Plan) =>
      a.count
        .replace('{done}', number(p.completed_steps))
        .replace('{total}', number(p.applicable_steps)),
  };
}
export function Label({
  children,
  kind = 'body',
  color,
  bold = false,
}: {
  children: React.ReactNode;
  kind?: keyof typeof TYPOGRAPHY;
  color?: string;
  bold?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole={kind === 'title' || kind === 'heading' ? 'header' : undefined}
      style={[
        TYPOGRAPHY[kind],
        { color: color || colors.textPrimary, flexShrink: 1 },
        bold && { fontWeight: '700' },
      ]}
    >
      {children}
    </Text>
  );
}
export function Panel({
  children,
  tone = 'normal',
}: {
  children: React.ReactNode;
  tone?: 'normal' | 'good' | 'warn' | 'soft';
}) {
  const { colors: c } = useTheme();
  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor:
            tone === 'good'
              ? c.successLight
              : tone === 'warn'
                ? c.warningLight
                : tone === 'soft'
                  ? c.surfaceElevated
                  : c.surface,
          borderColor: tone === 'good' ? c.success : tone === 'warn' ? c.textSecondary : c.border,
        },
      ]}
    >
      {children}
    </View>
  );
}
export function Action({
  title,
  onPress,
  primary,
  quiet,
  icon,
  selected,
  disabled,
  label,
  expanded,
}: {
  title: string;
  onPress: () => void;
  primary?: boolean;
  quiet?: boolean;
  icon?: AppIconName;
  selected?: boolean;
  disabled?: boolean;
  label?: string;
  expanded?: boolean;
}) {
  const { c, accent, isDark } = useCopy();
  const locked = useContext(Locked) || !!disabled;
  const fg = locked
    ? c.textSecondary
    : primary
      ? isDark
        ? c.textOnSecondary
        : c.textOnPrimary
      : accent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={locked}
      accessibilityState={{ disabled: locked, selected, expanded }}
      accessibilityLabel={label || title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.target,
        {
          backgroundColor: locked
            ? c.surface
            : primary
              ? isDark
                ? c.secondary
                : c.primaryDark
              : selected || pressed
                ? c.surfaceElevated
                : quiet
                  ? 'transparent'
                  : c.surface,
          borderColor: locked ? c.textSecondary : quiet ? 'transparent' : accent,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      {(selected || icon) && <AppIcon name={selected ? 'check' : icon!} color={fg} size={18} />}
      {!!title && (
        <Text
          style={[TYPOGRAPHY.body, { color: fg, fontWeight: '700', flexShrink: 1, textAlign: 'center' }]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}
export function Field({
  label,
  value,
  change,
  numeric,
  multiline,
  hideLabel,
  limit,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
  numeric?: boolean;
  multiline?: boolean;
  hideLabel?: boolean;
  limit?: number;
}) {
  const { c } = useCopy();
  const locked = useContext(Locked);
  return (
    <View style={styles.stack}>
      {!hideLabel && <Label bold>{label}</Label>}
      <TextInput
        accessibilityLabel={label}
        editable={!locked}
        value={value}
        onChangeText={change}
        maxLength={limit}
        multiline={multiline}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        style={[
          TYPOGRAPHY.bodyLarge,
          {
            color: c.textPrimary,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderRadius: BORDER_RADIUS.md,
            borderColor: c.textSecondary,
            padding: SPACING.sm,
            minHeight: TOUCH_TARGET.min,
          },
        ]}
      />
    </View>
  );
}
export function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, set] = useState(false);
  return (
    <>
      <Action
        title={title}
        icon={open ? 'chevron-up' : 'chevron-down'}
        expanded={open}
        onPress={() => set(!open)}
      />
      {open && children}
    </>
  );
}
export function ask(
  title: string,
  message: string,
  cancel: string,
  accept: () => void,
  destructive = false,
) {
  Alert.alert(
    title,
    message,
    [
      { text: cancel, style: 'cancel' },
      { text: title, style: destructive ? 'destructive' : 'default', onPress: accept },
    ],
    { cancelable: true },
  );
}
