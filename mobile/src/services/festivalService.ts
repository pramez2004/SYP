import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  AddTrackedPackageToCartResponse,
  FestivalChecklistResponse,
  FestivalDetail,
  FestivalSummary,
  RitualStep,
  TrackedCelebration,
  TrackedCelebrationPayload,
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

export async function fetchTrackedCelebrations(): Promise<TrackedCelebration[]> {
  const { data } = await apiClient.get<TrackedCelebration[]>(
    API_ENDPOINTS.TRACKED_CELEBRATIONS,
  );
  return data;
}

export async function fetchTrackedCelebrationDetail(
  id: number,
): Promise<TrackedCelebration> {
  const { data } = await apiClient.get<TrackedCelebration>(
    API_ENDPOINTS.trackedCelebrationDetail(id),
  );
  return data;
}

export async function createTrackedCelebration(
  payload: TrackedCelebrationPayload,
): Promise<TrackedCelebration> {
  const { data } = await apiClient.post<TrackedCelebration>(
    API_ENDPOINTS.TRACKED_CELEBRATIONS,
    payload,
  );
  return data;
}

export async function updateTrackedCelebration(
  id: number,
  payload: TrackedCelebrationPayload,
): Promise<TrackedCelebration> {
  const { data } = await apiClient.patch<TrackedCelebration>(
    API_ENDPOINTS.trackedCelebrationDetail(id),
    payload,
  );
  return data;
}

export async function deleteTrackedCelebration(id: number): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.trackedCelebrationDetail(id));
}

export async function addTrackedPackageToCart(
  id: number,
): Promise<AddTrackedPackageToCartResponse> {
  const { data } = await apiClient.post<AddTrackedPackageToCartResponse>(
    API_ENDPOINTS.trackedCelebrationAddPackage(id),
    {},
  );
  return data;
}
