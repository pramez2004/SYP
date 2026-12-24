import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../context/LanguageContext';
import { useKathmanduToday } from '../hooks/useKathmanduToday';
import { useFestivalRange } from '../hooks/useFestivalRange';
import { calendar, calendarSelection, getBsMonthGrid } from '../utils/bsCalendar';
import { CalendarFilter, selectMonth, upcomingFestivals } from '../utils/calendarRange';
import { FestivalSummary } from '../types/api';
import { CalendarToolbar } from '../components/calendar/CalendarToolbar';
import { Action, useInk } from '../components/calendar/Controls';
import { Agenda, AgendaTabs } from '../components/calendar/Agenda';
import { MonthGrid } from '../components/calendar/MonthGrid';
import { Disclosure, SelectedDate, Upcoming } from '../components/calendar/Festivals';
import { calendarCopy } from '../components/calendar/format';

export default function CalendarScreen() {
  const { width, fontScale, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ink = useInk();
  const { t, language } = useLanguage();
  const today = useKathmanduToday();
  const [selected, setSelected] = useState<string | null>(null);
  const [choice, setChoice] = useState<boolean>();
  const [only, setOnlyMode] = useState(false);
  const [filter, setFilter] = useState<CalendarFilter>('all');
  const copy = calendarCopy(language, t, filter !== 'all');
  const { c } = copy;
  const [open, setOpen] = useState<Disclosure>();
  const { ad, bs, todaySupported } = calendarSelection(today, selected);
  const grid = useMemo(() => getBsMonthGrid(bs.year, bs.month, today), [bs.year, bs.month, today]);
  const day = grid.cells.find(cell => cell?.adDate === ad)!;
  const { byDate, festivals, status, retry } = useFestivalRange(grid, filter, language);
  const ready = status === 'ready';
  const available = width - insets.left - insets.right;
  const stacked = available < 360 || fontScale > 1.1 || height < 500;
  const agenda = choice ?? stacked;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const detailsY = useRef(0);
  const showDetails = useRef(false);
  const goTo = useCallback((y: number) => scroll.current?.scrollTo({ y, animated: false }), []);
  // Each navigation intent gets one measured scroll. Dragging or acting on a row
  // cancels it, including while the range request or layout is still pending.
  const [request, setRequest] = useState(0);
  const pending = useRef<number | null>(0);
  useEffect(() => {
    // A responsive switch can enter Agenda without a press on the mode tab.
    if (agenda && choice === undefined) pending.current = request;
  }, [agenda, choice, request]);
  useEffect(() => {
    // Keep loading and retry visible when navigating from deep inside Agenda.
    if (agenda && !ready && pending.current === request) goTo(0);
  }, [agenda, request, ready, goTo]);
  function cancelPosition() {
    pending.current = null;
  }
  function locateSelection() {
    pending.current = request + 1;
    setRequest(request + 1);
  }
  function position(id: number, offset: number) {
    if (pending.current !== id) return;
    cancelPosition();
    goTo(offset);
  }
  function setOnly(value: boolean) {
    setOnlyMode(value);
    locateSelection();
  }
  function changeFilter(value: CalendarFilter) {
    setFilter(value);
    setOpen(undefined);
    if (agenda) locateSelection();
    else goTo(0);
  }
  const title = copy.title(grid);
  const feedback = ready ? '' : c[status];
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility([title, feedback].filter(Boolean).join(', '));
  }, [title, feedback]);

  function select(date: string | null, id?: number) {
    cancelPosition();
    showDetails.current = false;
    setSelected(date);
    setOpen(date && id ? { date, id } : undefined);
  }
  function explore(item: FestivalSummary) {
    // Carry-in spans may have started before the supported or visible interval.
    const date = item.date_start < grid.firstAdIso ? grid.firstAdIso : item.date_start;
    select(date, item.id);
    showDetails.current = !agenda && !grid.cells.some(d => d?.isCurrentMonth && d.adDate === date);
    if (agenda) locateSelection();
    else if (ready) goTo(detailsY.current);
  }
  function toggle(date: string, id: number) {
    select(date, open?.date === date && open.id === id ? undefined : id);
  }
  const retryable = !ready && !['invalid', 'overflow', 'loading'].includes(status);
  // An adjacent provisional date is also visible at the New Year boundary.
  const confidence = calendar.provenance(ad).confidence;
  const provisionalEdge = !agenda && calendar.provenance(grid.lastAdIso).confidence === 'provisional';
  const notice = provisionalEdge ? c.provisional : confidence === 'bounded' ? '' : c[confidence];
  const selectedItems = byDate.get(ad) ?? [];
  const toolbar = (
    <CalendarToolbar {...{ grid, copy, agenda, stacked, todaySupported, festivals, filter, status, explore }}
      today={() => {
        select(null);
        setOnlyMode(false);
        if (agenda) locateSelection();
        else goTo(0);
      }}
      jump={target => {
        select(selectMonth(bs, target));
        if (agenda) locateSelection();
        else goTo(0);
      }}
      changeView={mode => {
        setChoice(mode);
        if (mode) locateSelection();
        else goTo(0);
      }}
      changeFilter={changeFilter} />
  );
  const qualifier = ready && (
    <View style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
      <Text style={{ color: ink.textSecondary, fontSize: 13 }}>{festivals.length ? c.partial : c.unknown}</Text>
      {filter !== 'all' && <Action onPress={() => changeFilter('all')}>
        <Text style={{ color: ink.link, fontWeight: '700' }}>{c.clear}</Text>
      </Action>}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: ink.surface, paddingTop: insets.top,
      paddingLeft: insets.left, paddingRight: insets.right }}>
      {agenda && !stacked && <>{toolbar}<AgendaTabs {...{ copy, only, setOnly }} /></>}
      <ScrollView ref={scroll} testID="calendar-scroll" onScrollBeginDrag={cancelPosition} contentContainerStyle={{ paddingBottom: 24 }}>
        {(!agenda || stacked) && toolbar}
        {!!notice && <Text style={{ padding: 12, color: ink.secondary }}>{notice}</Text>}
        {!ready && (
          <View accessibilityState={{ busy: status === 'loading' }} style={{ padding: 12 }}>
            <Text style={{ color: ink.textPrimary }}>{feedback}</Text>
            {retryable && <Action onPress={retry} accessibilityLabel={t.common.retry}>
              <Text style={{ color: ink.link, fontWeight: '700' }}>{t.common.retry}</Text>
            </Action>}
          </View>
        )}
        {agenda ? (
          <>
            <Agenda {...{ grid, copy, byDate, stacked, only, setOnly, open, toggle, select, ready, request, position }}
              selected={ad} filtered={filter !== 'all'} />
            {qualifier}
          </>
        ) : (
          <>
            <MonthGrid {...{ grid, copy, ready, byDate }} width={available - 24} scale={fontScale}
              selected={ad} onPressDay={date => select(date)} />
            <View onLayout={event => {
              detailsY.current = event.nativeEvent.layout.y;
              if (showDetails.current) { goTo(detailsY.current); showDetails.current = false; }
            }}>
              <SelectedDate {...{ day, today, copy, ready, open, toggle }}
                items={selectedItems} filtered={filter !== 'all'} />
            </View>
            <Upcoming items={upcomingFestivals(festivals, today, selectedItems)} {...{ grid, copy, explore }} />
            {qualifier}
          </>
        )}
      </ScrollView>
    </View>
  );
}
