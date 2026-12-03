import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  FestivalChecklistResponse,
  FestivalDetail,
  FestivalSummary,
  RitualStep,
} from '../types/api';

interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export async function getFestivals(tradition?: string): Promise<FestivalSummary[]> {
  const params = tradition ? { tradition } : undefined;
  const { data } = await apiClient.get<PaginatedResponse<FestivalSummary> | FestivalSummary[]>(
    API_ENDPOINTS.FESTIVALS,
    { params },
  );
  return Array.isArray(data) ? data : data.results;
}

export async function getUpcomingFestivals(tradition?: string): Promise<FestivalSummary[]> {
  const params = tradition ? { tradition } : undefined;
  const { data } = await apiClient.get<FestivalSummary[]>(API_ENDPOINTS.FESTIVALS_UPCOMING, {
    params,
  });
  return data;
}

export async function getTodayFestivals(): Promise<FestivalSummary[]> {
  const { data } = await apiClient.get<FestivalSummary[]>(API_ENDPOINTS.FESTIVALS_TODAY);
  return data;
}

export async function getCalendarFestivals(
  year: number,
  month?: number,
  tradition?: string,
): Promise<FestivalSummary[]> {
  const params: Record<string, number | string> = { year };
  if (month !== undefined) {
    params.month = month;
  }
  if (tradition) {
    params.tradition = tradition;
  }
  const { data } = await apiClient.get<FestivalSummary[]>(API_ENDPOINTS.FESTIVALS_CALENDAR, {
    params,
  });
  return data;
}

export async function getFestivalDetail(slug: string): Promise<FestivalDetail> {
  const { data } = await apiClient.get<FestivalDetail>(API_ENDPOINTS.festivalDetail(slug));
  return data;
}

export async function getFestivalRituals(slug: string): Promise<RitualStep[]> {
  const { data } = await apiClient.get<RitualStep[]>(API_ENDPOINTS.festivalRituals(slug));
  return data;
}

export async function getFestivalChecklist(slug: string): Promise<FestivalChecklistResponse> {
  const { data } = await apiClient.get<FestivalChecklistResponse>(
    API_ENDPOINTS.festivalChecklist(slug),
  );
  return data;
}
