import { useCallback, useEffect, useState } from 'react';
import { failureStatus, readFestivalRange } from '../services/calendarService';
import type { FestivalSummary } from '../types/api';
import type { BsMonthGrid } from '../utils/bsCalendar';
import type { CalendarFilter, CalendarStatus, DayIndex } from '../utils/calendarRange';

type Read<T> = (signal: AbortSignal) => Promise<T>;
interface Result<T> {
  read: Read<T>;
  attempt: number;
  status: CalendarStatus;
  data?: T;
}

// A callback identifies one read. Match during render, before effect cleanup,
// so changing the range, language or filter cannot flash the previous result.
export function useCalendarRead<T>(read: Read<T> | undefined) {
  const [result, setResult] = useState<Result<T>>();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    const { signal } = controller;
    read(signal).then(
      data => {
        if (!signal.aborted) setResult({ read, attempt, status: 'ready', data });
      },
      error => {
        if (!signal.aborted) setResult({ read, attempt, status: failureStatus(error) });
      },
    );
    return () => controller.abort();
  }, [read, attempt]);
  const current = result && result.read === read && result.attempt === attempt ? result : undefined;
  return { status: current?.status ?? 'loading', data: current?.data, retry };
}

const noFestivals: FestivalSummary[] = [];
const noDates: DayIndex = new Map();

export function useFestivalRange(grid: BsMonthGrid, filter: CalendarFilter, language: string) {
  const { firstAdIso, lastAdIso } = grid;
  const read = useCallback(
    (signal: AbortSignal) => readFestivalRange(firstAdIso, lastAdIso, filter, signal),
    [firstAdIso, lastAdIso, filter, language],
  );
  const { status, data, retry } = useCalendarRead(read);
  return { status, festivals: data?.festivals ?? noFestivals, byDate: data?.byDate ?? noDates, retry };
}
