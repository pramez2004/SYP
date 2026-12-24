import React from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useCalendarDetail } from '../../hooks/useCalendarDetail';
import { BsGridCell, BsMonthGrid } from '../../utils/bsCalendar';
import { FestivalSummary } from '../../types/api';
import { AppIcon } from '../ui/AppIcon';
import { Action, Flower, useInk } from './Controls';
import { Copy } from './format';

export type Disclosure = { date: string; id: number };
export interface EntriesProps {
  day: BsGridCell;
  items: FestivalSummary[];
  copy: Copy;
  open?: Disclosure;
  toggle: (iso: string, id: number) => void;
  compact?: boolean;
}

function illustration(slug: string) {
  switch (slug) {
    case 'christmas-day': return require('../../../assets/calendar-christmas.png');
    case 'sakela-udhauli': return require('../../../assets/calendar-harvest.png');
    case 'yomari-punhi': return require('../../../assets/calendar-yomari.png');
    default: return undefined;
  }
}

function Story({ festival, copy, shared }: { festival: FestivalSummary; copy: Copy; shared: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.2;
  const art = illustration(festival.slug);
  const ink = useInk();
  const { status, detail, retry } = useCalendarDetail(festival, copy.ne ? 'ne' : 'en');
  const description = (copy.ne ? detail?.description_ne : detail?.description_en)?.trim();
  const significance = (copy.ne ? detail?.significance_ne : detail?.significance_en)?.trim();
  const text = { color: ink.textPrimary, fontSize: 16, lineHeight: 24 };
  return (
    <View style={[styles.story, { borderColor: ink.border }]} accessibilityLiveRegion="polite">
      {shared && <Text accessibilityRole="header" style={[styles.heading, { color: ink.link }]}>{copy.name(festival)}</Text>}
      {status === 'loading' ? <Text style={text}>{copy.t.common.loading}</Text>
        : status === 'error' ? (
          <>
            <Text accessibilityRole="alert" style={text}>{copy.c.detailError}</Text>
            <Action onPress={retry}><Text style={{ color: ink.link }}>{copy.t.common.retry}</Text></Action>
          </>
        ) : (
          <>
            {!!description && (
              <View style={stack ? styles.stacked : styles.intro}>
                {!!art && <Image accessible={false} source={art} style={styles.illustration} />}
                <Text style={[text, !stack && styles.grow]}>{description}</Text>
              </View>
            )}
            {!!significance && significance !== description && (
              <View style={[styles.significance, { borderColor: ink.border }]}>
                <Text accessibilityRole="header" style={[styles.strong, { color: ink.link }]}>{copy.t.festivals.significance}</Text>
                <Text style={text}>{significance}</Text>
              </View>
            )}
            {!description && !significance && <Text style={text}>{copy.c.noDetails}</Text>}
          </>
        )}
    </View>
  );
}

export function Entries({ day, items, copy, open, toggle, compact }: EntriesProps) {
  const ink = useInk();
  const expanded = open?.date === day.adDate ? items.find(f => f.id === open.id) : undefined;
  return (
    <View style={!compact && [styles.card, { borderColor: ink.border, backgroundColor: ink.surface }]}>
      {items.map((item, i) => {
        const active = item === expanded;
        const label = copy.ne ? item.tradition_label_ne : item.tradition_label_en;
        return (
          <Action key={item.id} expanded={active} testID={'festival-' + day.adDate + '-' + item.id}
            accessibilityLabel={[copy.name(item), label].join(', ')} onPress={() => toggle(day.adDate, item.id)}
            style={[styles.row, { borderColor: ink.border, borderTopWidth: i || compact ? StyleSheet.hairlineWidth : 0 }]}>
            <View style={!compact && [styles.medallion, { backgroundColor: ink.primaryLight }]}>
              <Flower color={ink.link} size={compact ? 15 : 20} />
            </View>
            <View style={styles.grow}>
              <Text style={[styles.strong, { color: active ? ink.link : ink.textPrimary }]}>{copy.name(item)}</Text>
              {!compact && <Text style={{ color: ink.textSecondary, fontSize: 13 }}>{label}</Text>}
            </View>
            <AppIcon name={active ? 'chevron-up' : compact ? 'chevron-right' : 'chevron-down'} color={ink.link} size={20} />
          </Action>
        );
      })}
      {expanded && <Story shared={items.length > 1} festival={expanded} copy={copy} />}
    </View>
  );
}

export function SelectedDate(props: EntriesProps & { today: string; ready: boolean; filtered: boolean }) {
  const { day, copy, items, today, ready, filtered } = props;
  const relative = copy.relative(day.adDate, today);
  const ink = useInk();
  return (
    <View style={[styles.section, { backgroundColor: ink.background, borderColor: ink.border }]}>
      <View style={[styles.row, styles.wrap]}>
        <View>
          <Text accessibilityRole="header" style={[styles.heading, { color: ink.textPrimary }]}>
            {[copy.bs(day), copy.number(day.bsYear), copy.c.bs].join(' ')}
          </Text>
          <Text style={[styles.small, { color: ink.textSecondary }]}>
            {copy.weekday(day) + ' · ' + [copy.ad(day), day.adYear, copy.c.ad].join(' ')}
          </Text>
        </View>
        {relative && <Text style={[styles.small, { color: ink.link }]}>{relative}</Text>}
      </View>
      {ready && (items.length ? (
        <>
          <View style={[styles.row, { paddingVertical: 6 }]}>
            <Text style={[styles.small, { color: ink.secondary }]}>{copy.count(items.length)}</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: ink.border }} />
          </View>
          <Entries {...props} />
        </>
      ) : <Text style={{ color: ink.textSecondary }}>{filtered ? copy.c.filtered : copy.c.empty}</Text>)}
    </View>
  );
}

export function Upcoming({ items, grid, copy, explore }: {
  items: FestivalSummary[]; grid: BsMonthGrid; copy: Copy; explore: (item: FestivalSummary) => void;
}) {
  const ink = useInk();
  if (!items.length) return null;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
      <Text accessibilityRole="header" style={[styles.heading, { color: ink.textPrimary, marginBottom: 8 }]}>{copy.c.upcoming}</Text>
      {items.map(item => {
        const day = grid.cells.find(d => d?.adDate === item.date_start);
        if (!day) return null;
        return (
          <Action key={item.id} onPress={() => explore(item)}
            accessibilityLabel={copy.name(item) + ', ' + copy.spoken(day)}
            style={[styles.row, { borderTopWidth: 1, borderColor: ink.border }]}>
            <View style={{ minWidth: 72, maxWidth: '42%' }}>
              <Text style={[styles.small, { color: ink.link }]}>{copy.bs(day)}</Text>
              <Text style={{ color: ink.textSecondary, fontSize: 13 }}>{copy.ad(day)}</Text>
            </View>
            <Text style={[styles.grow, styles.strong, { color: ink.textPrimary }]}>{copy.name(item)}</Text>
            <AppIcon name="chevron-right" size={18} color={ink.textSecondary} />
          </Action>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, gap: 3 },
  section: { paddingHorizontal: 16, paddingBottom: 14, paddingTop: 6, borderTopWidth: 1, borderBottomWidth: 1 },
  card: { paddingHorizontal: 12, borderRadius: 15, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 12 },
  wrap: { flexWrap: 'wrap', justifyContent: 'space-between' },
  heading: { fontWeight: '700', fontSize: 18, marginBottom: 3 },
  small: { fontWeight: '600', fontSize: 14 },
  strong: { fontWeight: '700', fontSize: 15 },
  medallion: { borderRadius: 17, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  story: { borderTopWidth: 1, paddingVertical: 16, gap: 12 },
  intro: { flexDirection: 'row-reverse', gap: 12 },
  stacked: { gap: 10 },
  illustration: { width: 76, height: 76, alignSelf: 'center' },
  significance: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 5 },
});
