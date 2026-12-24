import React, { Fragment, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BsMonthGrid, calendar } from '../../utils/bsCalendar';
import { agendaCells, DayIndex } from '../../utils/calendarRange';
import { AppIcon } from '../ui/AppIcon';
import { Action, useInk } from './Controls';
import { Entries, EntriesProps } from './Festivals';

interface Props extends Pick<EntriesProps, 'open' | 'toggle' | 'copy'> {
  grid: BsMonthGrid;
  selected: string;
  select: (date: string) => void;
  byDate: DayIndex;
  ready: boolean;
  only: boolean;
  setOnly: (only: boolean) => void;
  stacked: boolean;
  filtered: boolean;
  request: number;
  position: (request: number, offset: number) => void;
}

export function AgendaTabs({ copy, only, setOnly }: Pick<Props, 'copy' | 'only' | 'setOnly'>) {
  const ink = useInk();
  return (
      <View style={[styles.tabs, { borderColor: ink.border }]}>
        {[copy.c.allDates, copy.c.only].map((label, i) => (
          <Action key={i} selected={only === !!i} accessibilityLabel={label} onPress={() => setOnly(!!i)}
            style={{ borderBottomWidth: 3, borderColor: only === !!i ? ink.link : 'transparent' }}>
            <Text style={{ color: only === !!i ? ink.link : ink.textSecondary, fontSize: 15, fontWeight: '700' }}>{label}</Text>
          </Action>
        ))}
      </View>
  );
}

export function Agenda({ stacked, grid, selected, select, byDate, ready, only, setOnly, filtered,
  request, position, copy, open, toggle }: Props) {
  const ink = useInk();
  const days = agendaCells(grid, byDate, only);
  const start = useRef(0);
  const visible = days.some(day => day.adDate === selected);
  // Measure a zero-height sibling after the filtered rows settle. Only this
  // anchor remounts for repeated Today presses, never the focused control.
  const anchor = ready && (
    <View key={request} pointerEvents="none" accessible={false} onLayout={event => {
      const y = event.nativeEvent.layout.y;
      requestAnimationFrame(() => position(request, Math.max(0, start.current + y - 104)));
    }} />
  );
  const selectedBs = calendar.adToBs(selected);
  return (
    <View style={{ marginHorizontal: 12 }} onLayout={e => { start.current = e.nativeEvent.layout.y; }}>
      {stacked && <AgendaTabs {...{ only, setOnly, copy }} />}
      {!visible && anchor}
      {only && ready && !visible && (
        <View>
          <Text style={{ color: ink.textPrimary, paddingVertical: 10 }}>
            {[copy.c.selected, copy.number(selectedBs.day), copy.title(grid)].join(' · ')}
          </Text>
          <Text style={{ color: ink.textSecondary }}>
            {filtered ? copy.c.filtered : days.length ? copy.c.empty : copy.c.monthEmpty}
          </Text>
          <Action onPress={() => setOnly(false)}><Text style={{ color: ink.link }}>{copy.c.allDates}</Text></Action>
        </View>
      )}
      {days.map(day => {
        const date = day.adDate;
        const active = date === selected;
        const items = byDate.get(date) ?? [];
        return (
          <Fragment key={date}>
            {active && anchor}
            <View
              style={[styles.group, { borderColor: ink.border },
                active && { backgroundColor: ink.primaryLight, borderColor: ink.link, borderRadius: 12, borderWidth: 2 }]}>
              <Action selected={active} testID={'agenda-' + date}
                accessibilityLabel={copy.spoken(day, ready ? items.length : undefined)}
                onPress={() => select(date)} style={styles.date}>
                <View style={styles.inline}>
                  <Text style={{ fontSize: 16, flexShrink: 1, fontWeight: '700', color: active ? ink.link : ink.textPrimary }}>
                    {copy.bs(day) + (day.isToday ? ' · ' + copy.t.festivals.jumpToday : '')}
                  </Text>
                  {active && <AppIcon name="check" color={ink.link} size={18} />}
                </View>
                <Text style={{ color: ink.textSecondary, fontWeight: '600', fontSize: 13 }}>
                  {copy.weekday(day) + ' · ' + copy.ad(day)}
                </Text>
              </Action>
              <Entries compact day={day} items={items} copy={copy} open={open} toggle={toggle} />
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { marginHorizontal: 12, flexDirection: 'row', columnGap: 20, flexWrap: 'wrap', borderBottomWidth: 1 },
  group: { borderBottomWidth: 1, paddingHorizontal: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  date: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', paddingVertical: 8, gap: 4 },
});
