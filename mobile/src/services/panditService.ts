import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  BookingMessage,
  PanditBookingAction,
  PanditBookingCreatePayload,
  PanditBookingDetail,
  PanditBookingStatus,
  PanditBookingSummary,
  PanditDetail,
  PanditMyProfile,
  PanditMyProfileUpdatePayload,
  PanditProposePayload,
  PanditQueryParams,
  PanditRecommendedParams,
  PanditReview,
  PanditReviewPayload,
  PanditSummary,
} from '../types/api';

function unwrapList<T>(data: T[] | { results: T[] }): T[] {
  return Array.isArray(data) ? data : data.results;
}

export async function fetchPandits(
  params?: PanditQueryParams,
): Promise<PanditSummary[]> {
  const cleanParams: Record<string, string | number | boolean> = {};
  if (params?.city?.trim()) {
    cleanParams.city = params.city.trim();
  }
  if (params?.tradition?.trim()) {
    cleanParams.tradition = params.tradition.trim();
  }
  if (params?.ritual_id !== undefined && params.ritual_id !== '') {
    cleanParams.ritual_id = params.ritual_id;
  }
  if (params?.search?.trim()) {
    cleanParams.search = params.search.trim();
  }
  if (params?.available !== undefined) {
    cleanParams.available = params.available;
  }
  if (params?.lat !== undefined && params?.lng !== undefined) {
    cleanParams.lat = params.lat;
    cleanParams.lng = params.lng;
  }

  const { data } = await apiClient.get<PanditSummary[] | { results: PanditSummary[] }>(
    API_ENDPOINTS.PANDITS,
    { params: cleanParams },
  );
  return unwrapList(data);
}

export async function fetchRecommendedPandits(
  params?: PanditRecommendedParams,
): Promise<PanditSummary[]> {
  const cleanParams: Record<string, string | number> = {};
  if (params?.ritual_id !== undefined && params.ritual_id !== '') {
    cleanParams.ritual_id = params.ritual_id;
  }
  if (params?.city?.trim()) {
    cleanParams.city = params.city.trim();
  }
  if (params?.tradition?.trim()) {
    cleanParams.tradition = params.tradition.trim();
  }
  if (params?.lat !== undefined && params?.lng !== undefined) {
    cleanParams.lat = params.lat;
    cleanParams.lng = params.lng;
  }

  const { data } = await apiClient.get<PanditSummary[] | { results: PanditSummary[] }>(
    API_ENDPOINTS.PANDITS_RECOMMENDED,
    { params: cleanParams },
  );
  return unwrapList(data);
}

export async function fetchPanditDetail(id: number, authSession?: number): Promise<PanditDetail> {
  const { data } = await apiClient.get<PanditDetail>(
    API_ENDPOINTS.panditDetail(id), { authSession },
  );
  return data;
}

export async function fetchMyPanditProfile(authSession: number): Promise<PanditMyProfile> {
  const { data } = await apiClient.get<PanditMyProfile>(
    API_ENDPOINTS.PANDITS_MY_PROFILE, { authSession },
  );
  return data;
}

export async function updateMyPanditProfile(
  payload: PanditMyProfileUpdatePayload,
  authSession: number,
): Promise<PanditMyProfile> {
  const { data } = await apiClient.patch<PanditMyProfile>(
    API_ENDPOINTS.PANDITS_MY_PROFILE,
    payload,
    { authSession },
  );
  return data;
}

export async function fetchPanditBookings(
  authSession: number,
  status?: PanditBookingStatus,
): Promise<PanditBookingSummary[]> {
  const { data } = await apiClient.get<
    PanditBookingSummary[] | { results: PanditBookingSummary[] }
  >(API_ENDPOINTS.PANDIT_BOOKINGS, {
    authSession,
    params: status ? { status } : undefined,
  });
  return unwrapList(data);
}

export async function createPanditBooking(
  payload: PanditBookingCreatePayload,
  requestKey: string,
  authSession: number,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.PANDIT_BOOKINGS,
    payload,
    { authSession, headers: { 'Idempotency-Key': requestKey } },
  );
  return data;
}

export async function fetchPanditBookingDetail(
  id: number,
  authSession: number,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.get<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingDetail(id),
    { authSession },
  );
  return data;
}

export async function sendBookingMessage(
  bookingId: number,
  message: string,
  authSession: number,
): Promise<BookingMessage> {
  const { data } = await apiClient.post<BookingMessage>(
    API_ENDPOINTS.panditBookingMessages(bookingId),
    { message },
    { authSession },
  );
  return data;
}

const bookingActionEndpoints = {
  propose: API_ENDPOINTS.panditBookingPropose,
  confirm: API_ENDPOINTS.panditBookingConfirm,
  complete: API_ENDPOINTS.panditBookingComplete,
  acknowledge: API_ENDPOINTS.panditBookingAcknowledge,
  cancel: API_ENDPOINTS.panditBookingCancel,
  decline: API_ENDPOINTS.panditBookingDecline,
};

export async function performPanditBookingAction(
  bookingId: number,
  action: PanditBookingAction,
  authSession: number,
  proposal?: PanditProposePayload,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    bookingActionEndpoints[action](bookingId),
    action === 'propose' ? proposal ?? {} : {},
    { authSession },
  );
  return data;
}

export function getPanditBookingDisplayState(
  booking: Pick<PanditBookingSummary, 'lifecycle_state' | 'review_required'>,
) {
  return booking.review_required ? 'review' : booking.lifecycle_state ?? 'review';
}

export function formatKathmanduBookingDateTime(timestamp: string, language = 'en'): string {
  return new Intl.DateTimeFormat(language === 'ne' ? 'ne-NP' : 'en-GB', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(timestamp));
}

export function formatKathmanduBookingInterval(start: string, end: string, language = 'en'): string {
  const localTime = new Intl.DateTimeFormat(language === 'ne' ? 'ne-NP' : 'en-GB', {
    timeZone: 'Asia/Kathmandu',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(end));
  return `${formatKathmanduBookingDateTime(start, language)} – ${localTime}`;
}

export function isValidKathmanduBookingInterval(date: string, start: string, end: string): boolean {
  const hm = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !hm.test(start) || !hm.test(end) || start >= end) {
    return false;
  }
  const midnight = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0, 10) === date;
}

export async function submitPanditReview(
  bookingId: number,
  payload: PanditReviewPayload,
  authSession: number,
): Promise<PanditReview> {
  const { data } = await apiClient.post<PanditReview>(
    API_ENDPOINTS.panditBookingReview(bookingId),
    payload,
    { authSession },
  );
  return data;
}
