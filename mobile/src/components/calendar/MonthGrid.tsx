import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BsGridCell, BsMonthGrid, WEEKDAYS_SHORT_EN, WEEKDAYS_SHORT_NE } from '../../utils/bsCalendar';
import { DayIndex } from '../../utils/calendarRange';
import { AppIcon } from '../ui/AppIcon';
import { Action, Flower, useInk } from './Controls';
import { Copy } from './format';

interface Props {
  grid: BsMonthGrid;
  copy: Copy;
  selected: string;
  byDate: DayIndex;
  ready: boolean;
  width: number;
  scale: number;
  onPressDay: (date: string) => void;
}

function Day({ day, isSelected, count, copy, onPressDay }: {
  day: BsGridCell; isSelected: boolean; count?: number;
  copy: Copy; onPressDay: Props['onPressDay'];
}) {
  const ink = useInk();
  const adjacent = !day.isCurrentMonth;
  const color = isSelected ? ink.textOnPrimary : adjacent ? ink.textSecondary :
    day.isSaturday ? ink.saturday : day.isToday ? ink.link : ink.textPrimary;
  const mark = isSelected ? ink.textOnPrimary : ink.link;
  return (
    <Action selected={isSelected} onPress={() => onPressDay(day.adDate)}
      testID={'day-' + day.adDate} accessibilityLabel={copy.spoken(day, count)}
      style={[styles.day, { backgroundColor: adjacent ? ink.background : ink.surface }]}>
      {(day.isToday || isSelected) && (
        <View pointerEvents="none" style={[styles.highlight,
          isSelected && { backgroundColor: ink.fill },
          day.isToday && { borderWidth: 2, borderColor: isSelected ? ink.textOnPrimary : ink.link },
          isSelected && day.isToday && { outlineWidth: 1, outlineColor: ink.link }]} />
      )}
      <View style={styles.line}>
        {isSelected && <AppIcon name="check" size={13} color={mark} />}
        {adjacent && <AppIcon name={day.bsDay > 15 ? 'chevron-left' : 'chevron-right'} size={13} color={color} />}
        <Text style={[styles.primary, { color, fontWeight: adjacent ? '500' : '700' }]}>{copy.number(day.bsDay)}</Text>
      </View>
      <View style={styles.line}>
        <Text style={[styles.small, { color: isSelected ? color : ink.textSecondary }]}>{day.adDay}</Text>
        {count === 1 && <Flower color={mark} />}
        {!!count && count > 1 && (
          <Text style={[styles.badge, { backgroundColor: mark, color: isSelected ? ink.fill : ink.surface }]}>
            {copy.number(count)}
          </Text>
        )}
      </View>
    </Action>
  );
}

export function MonthGrid({ grid, copy, selected, byDate, ready, width, scale, onPressDay }: Props) {
  const ink = useInk();
  const names = copy.ne ? WEEKDAYS_SHORT_NE : WEEKDAYS_SHORT_EN;
  const maxCount = Math.max(0, ...Array.from(byDate.values(), list => list.length));
  const min = Math.round(Math.max(48, (maxCount > 99 ? 54 : maxCount > 9 ? 43 : 34) * scale + 8));
  const track = { borderColor: ink.border, borderBottomWidth: StyleSheet.hairlineWidth };
  const table = (
    <View style={{ width: Math.max(width, min * 7) }}>
      <View style={[styles.week, track]} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {names.map((label, i) => (
          <Text key={label} style={[styles.weekday, { color: i === 6 ? ink.saturday : ink.textSecondary },
            i === 6 && { textDecorationLine: 'underline' }]}>{label}</Text>
        ))}
      </View>
      {Array.from({ length: grid.cells.length / 7 }, (_, week) => (
        <View key={week} style={[styles.week, track]}>
          {grid.cells.slice(week * 7, week * 7 + 7).map((day, i) => (
            <View key={i} style={styles.slot}>
              {day && <Day day={day} copy={copy} isSelected={selected === day.adDate}
                count={ready ? byDate.get(day.adDate)?.length ?? 0 : undefined} onPressDay={onPressDay} />}
              {i > 0 && <View pointerEvents="none" style={[styles.rule, { backgroundColor: ink.border }]} />}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
  const caption = [styles.small, { color: ink.textSecondary }];
  return (
    <View style={{ marginHorizontal: 12 }}>
      {width < min * 7 ? (
        <>
          <Text style={{ color: ink.textSecondary, paddingTop: 8 }}>{copy.c.scrollWeek}</Text>
          <ScrollView horizontal>{table}</ScrollView>
        </>
      ) : table}
      <View style={styles.legend}>
        <View style={styles.line}>
          <View style={{ width: 14, height: 14, borderRadius: 4, borderColor: ink.link, borderWidth: 1.5 }} />
          <Text style={caption}>{copy.t.festivals.jumpToday}</Text>
        </View>
        <View style={styles.line}><Flower color={ink.link} /><Text style={caption}>{copy.c.festival}</Text></View>
        <View style={styles.line}>
          <Text style={[styles.badge, { backgroundColor: ink.link, color: ink.surface }]}>{copy.number(2)}</Text>
          <Text style={caption}>{copy.c.multiple}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontWeight: '700', fontSize: 13, paddingVertical: 9 },
  slot: { flex: 1 },
  rule: { position: 'absolute', top: 0, bottom: 0, left: 0, width: StyleSheet.hairlineWidth },
  day: { minHeight: 52, flex: 1, paddingVertical: 5 },
  highlight: { position: 'absolute', top: 2, bottom: 2, left: 2, right: 2, borderRadius: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 2, maxWidth: '100%' },
  primary: { fontSize: 20, fontVariant: ['tabular-nums'] },
  small: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  badge: { minWidth: 16, minHeight: 16, borderRadius: 12, overflow: 'hidden', textAlign: 'center',
    fontWeight: '800', fontSize: 12, paddingHorizontal: 2 },
  legend: { paddingVertical: 10, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: 8 },
});
