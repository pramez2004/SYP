import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Image, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BsMonthGrid, calendar, CalendarMonth } from '../../utils/bsCalendar';
import { CalendarFilter, CalendarStatus } from '../../utils/calendarRange';
import { FestivalSummary } from '../../types/api';
import { AppIcon } from '../ui/AppIcon';
import { Action, useInk } from './Controls';
import { Copy } from './format';
import { CalendarSheet, Panel } from './CalendarSheet';

export interface ToolbarProps {
  copy: Copy;
  grid: BsMonthGrid;
  agenda: boolean;
  stacked: boolean;
  changeView: (agenda: boolean) => void;
  todaySupported: boolean;
  today: () => void;
  jump: (target: CalendarMonth) => void;
  filter: CalendarFilter;
  changeFilter: (value: CalendarFilter) => void;
  festivals: FestivalSummary[];
  status: CalendarStatus;
  explore: (item: FestivalSummary) => void;
}

export function CalendarToolbar(props: ToolbarProps) {
  const { copy, grid, agenda, stacked, changeView, todaySupported, today, jump, filter } = props;
  const { t, c } = copy;
  const ink = useInk();
  const [panel, setPanel] = useState<Panel>();
  const trigger = useRef<React.ComponentRef<typeof View> | null>(null);
  function restore() {
    if (trigger.current) AccessibilityInfo.sendAccessibilityEvent(trigger.current, 'focus');
  }
  function close() {
    setPanel(undefined);
    if (Platform.OS !== 'ios') requestAnimationFrame(restore);
  }
  function open(which: Panel, view: React.ComponentRef<typeof View> | null) {
    trigger.current = view;
    setPanel(which);
  }
  const search = useRef<React.ComponentRef<typeof View>>(null);
  const profile = useRef<React.ComponentRef<typeof View>>(null);
  const tradition = useRef<React.ComponentRef<typeof View>>(null);
  const picker = useRef<React.ComponentRef<typeof View>>(null);
  const filtered = filter !== 'all';
  const { width, fontScale } = useWindowDimensions();
  const tall = width < 260 * fontScale;
  const wideTitle = copy.title(grid).length > 12 || width < 385 || fontScale > 1;
  function arrow(step: -1 | 1) {
    const target = calendar.moveMonth(grid.bsYear, grid.bsMonth, step);
    return (
      <Action disabled={!target} onPress={() => target && jump(target)}
        accessibilityLabel={step === -1 ? t.festivals.previousMonth : t.festivals.nextMonth}>
        <View style={[styles.circle, { backgroundColor: ink.fill, borderColor: ink.textOnPrimary }]}>
          <AppIcon name={step === -1 ? 'chevron-left' : 'chevron-right'} color={ink.textOnPrimary} />
        </View>
      </Action>
    );
  }
  const title = (
    <Action ref={picker} style={{ flex: stacked ? undefined : 1, alignItems: stacked ? 'center' : 'flex-start' }}
      accessibilityLabel={[t.festivals.selectMonthYear, copy.title(grid), copy.span(grid)].join(', ')}
      onPress={() => open('month', picker.current)}>
      <View style={styles.row}>
        <Text style={[styles.title, { color: ink.textOnPrimary, maxWidth: '92%' }]}>{copy.title(grid)}</Text>
        <AppIcon name="chevron-down" color={ink.textOnPrimary} size={18} />
      </View>
      <Text style={[styles.label, { color: ink.textOnPrimary, marginTop: 3 }]}>{copy.span(grid)}</Text>
    </Action>
  );
  return (
    <View style={styles.header}>
      <View style={[styles.row, tall && { flexWrap: 'wrap', justifyContent: 'flex-end' }]}>
        <Text accessibilityRole="header" style={[styles.title, { color: ink.textPrimary }, tall ? { width: '100%' } : { flex: 1 }]}>{t.tabs.calendar}</Text>
        <Action ref={search} accessibilityLabel={c.search} onPress={() => open('search', search.current)}>
          <AppIcon name="search" size={26} />
        </Action>
        <Action ref={profile} accessibilityLabel={t.profile.title} onPress={() => open('profile', profile.current)}>
          <View style={[styles.circle, { backgroundColor: ink.primaryLight, borderWidth: 0 }]}>
            <AppIcon name="user" size={24} color={ink.link} />
          </View>
        </Action>
      </View>
      <View style={!stacked && styles.row}>
        <View style={[styles.row, { backgroundColor: ink.background, borderRadius: 12 }]}>
          {[c.month, c.agenda].map((label, i) => {
            const active = agenda === !!i;
            return (
              <Action key={i} accessibilityLabel={label} selected={active} onPress={() => changeView(!!i)}
                style={[styles.segment, stacked && { flex: 1 }, active && { backgroundColor: ink.fill }]}>
                <Text style={[styles.label, { color: active ? ink.textOnPrimary : ink.textSecondary }]}>{label}</Text>
              </Action>
            );
          })}
        </View>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 6 }, !stacked && { flex: 1, marginLeft: 6 }]}>
          <Action ref={tradition} style={[styles.row, { flexShrink: 1, borderRadius: 10, paddingHorizontal: 6, gap: 3 },
            filtered && { backgroundColor: ink.primaryLight }]}
            accessibilityLabel={t.festivals.filterByTradition + ', ' + t.festivals.traditions[filter]}
            onPress={() => open('filter', tradition.current)}>
            <AppIcon name="filter" size={19} color={filtered ? ink.link : ink.textPrimary} />
            <Text style={[styles.label, { color: filtered ? ink.link : ink.textPrimary }]}>
              {filtered ? t.festivals.traditions[filter] : t.festivals.traditionLabel}
            </Text>
          </Action>
          <Action onPress={today} disabled={!todaySupported} accessibilityLabel={t.festivals.jumpToday}>
            <Text style={[styles.label, { color: ink.link }]}>{t.festivals.jumpToday}</Text>
          </Action>
        </View>
      </View>
      {!todaySupported && <Text style={{ color: ink.textSecondary }}>{c.unsupported}</Text>}
      <View style={[styles.banner, { backgroundColor: ink.fill }, stacked && styles.stacked]}>
        <Image accessible={false} source={require('../../../assets/calendar-himalaya.png')}
          style={[styles.art, !stacked && wideTitle && { width: '31%', height: 52 }, stacked && { right: '30%', height: 54 }]} resizeMode="stretch" />
        {stacked && title}
        <View style={[styles.row, { justifyContent: 'space-between', gap: 3 }]}>
          {arrow(-1)}
          {!stacked && title}
          {arrow(1)}
        </View>
      </View>
      <CalendarSheet {...props} panel={panel} close={close} restore={restore} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 12, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '700', flexShrink: 1 },
  label: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  circle: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  segment: { paddingHorizontal: 10, borderRadius: 11 },
  banner: { marginTop: 5, minHeight: 96, justifyContent: 'center', borderRadius: 16, overflow: 'hidden', padding: 6 },
  art: { position: 'absolute', bottom: 0, right: 0, width: '40%', height: 68, maxWidth: 165 },
  stacked: { minHeight: 140, paddingTop: 12, justifyContent: 'space-between', gap: 16 },
});
