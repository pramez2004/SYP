import { useMemo } from 'react';
import { readCalendarDetail } from '../services/calendarService';
import type { FestivalSummary } from '../types/api';
import { useCalendarRead } from './useFestivalRange';

export function useCalendarDetail(festival: FestivalSummary | undefined, language: string) {
  const read = useMemo(() => festival
    ? (signal: AbortSignal) => readCalendarDetail(festival, signal)
    : undefined, [festival, language]);
  const { status, data, retry } = useCalendarRead(read);
  const state: 'loading' | 'ready' | 'error' = status === 'loading' || status === 'ready' ? status : 'error';
  return { status: state, detail: data, retry };
}
