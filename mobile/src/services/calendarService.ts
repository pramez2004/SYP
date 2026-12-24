import { API_ENDPOINTS } from '../constants/config';
import type { FestivalDetail, FestivalSummary } from '../types/api';
import {
  CalendarReadError, checkWindow, indexFestivals, sameOccurrence, validFestival,
  type CalendarFilter, type CalendarStatus,
} from '../utils/calendarRange';
import apiClient from './apiClient';

export async function readFestivalRange(
  from: string, through: string, filter: CalendarFilter, signal: AbortSignal,
) {
  checkWindow(from, through, filter);
  const params = filter === 'all' ? { from, through } : { from, through, tradition: filter };
  const { data } = await apiClient.get<FestivalSummary[]>(
    API_ENDPOINTS.FESTIVALS_CALENDAR + 'range/', { params, signal },
  );
  return indexFestivals(data, from, through, filter);
}

export async function readCalendarDetail(festival: FestivalSummary, signal: AbortSignal) {
  if (!validFestival(festival)) throw new CalendarReadError('integrity');
  const { data } = await apiClient.get<FestivalDetail>(
    API_ENDPOINTS.festivalDetail(festival.slug), { signal },
  );
  if (!validFestival(data) || !sameOccurrence(festival, data) ||
      ![data.description_en, data.description_ne, data.significance_en, data.significance_ne]
        .every(value => typeof value === 'string')) {
    throw new CalendarReadError('integrity');
  }
  return data;
}

export function failureStatus(error: unknown): CalendarStatus {
  if (error instanceof CalendarReadError) return error.status;
  const response = (error as { response?: { status: number; data?: { code?: string } } })?.response;
  if (!response) return 'network';
  if (response.status === 400) return 'invalid';
  if (response.status === 422) return 'overflow';
  if (response.status === 500 && response.data?.code === 'calendar_data_unavailable') return 'integrity';
  return 'unavailable';
}
