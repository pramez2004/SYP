import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  AddTrackedPackageToCartResponse,
  PackageReview,
  FestivalChecklistResponse,
  FestivalDetail,
  FestivalSummary,
  RitualStep,
  TrackedCelebration,
  TrackedCelebrationPayload,
} from '../types/api';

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
  const { data } = await apiClient.get<FestivalChecklistResponse>(API_ENDPOINTS.festivalChecklist(slug));
  return data;
}

export async function fetchTrackedCelebrations(authSession: number): Promise<TrackedCelebration[]> {
  const { data } = await apiClient.get<TrackedCelebration[]>(API_ENDPOINTS.TRACKED_CELEBRATIONS, {
    authSession,
  });
  return data;
}

export async function fetchTrackedCelebrationDetail(
  id: number,
  authSession: number,
): Promise<TrackedCelebration> {
  const { data } = await apiClient.get<TrackedCelebration>(API_ENDPOINTS.trackedCelebrationDetail(id), {
    authSession,
  });
  return data;
}

export async function createTrackedCelebration(
  payload: TrackedCelebrationPayload,
  authSession: number,
): Promise<TrackedCelebration> {
  const { data } = await apiClient.post<TrackedCelebration>(
    API_ENDPOINTS.TRACKED_CELEBRATIONS,
    payload,
    { authSession },
  );
  return data;
}

export async function updateTrackedCelebration(
  id: number,
  payload: TrackedCelebrationPayload,
  version: number,
  authSession: number,
): Promise<TrackedCelebration> {
  const { data } = await apiClient.patch<TrackedCelebration>(
    API_ENDPOINTS.trackedCelebrationDetail(id),
    { ...payload, readiness_version: version },
    { authSession },
  );
  return data;
}

export async function deleteTrackedCelebration(
  id: number,
  version: number,
  authSession: number,
): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.stopTracking(id), {
    authSession,
    params: { readiness_version: version },
  });
}

export async function reviewTrackedPackage(
  id: number,
  version: number,
  revision: string,
  authSession: number,
): Promise<PackageReview> {
  const { data } = await apiClient.post<PackageReview>(
    API_ENDPOINTS.trackedPackageReview(id),
    { readiness_version: version, cart_revision: revision },
    { authSession },
  );
  return data;
}

export async function addTrackedPackageToCart(
  review: PackageReview,
  authSession: number,
): Promise<AddTrackedPackageToCartResponse> {
  const { tracked_celebration_id, readiness_version, cart_revision, review_proof } = review;
  const { data } = await apiClient.post<AddTrackedPackageToCartResponse>(
    API_ENDPOINTS.trackedPackageImport(tracked_celebration_id),
    { readiness_version, cart_revision, review_proof },
    { authSession },
  );
  return data;
}
