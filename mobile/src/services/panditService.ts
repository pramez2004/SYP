import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  BookingMessage,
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
  PaymentMethod,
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

export async function fetchPanditDetail(id: number): Promise<PanditDetail> {
  const { data } = await apiClient.get<PanditDetail>(
    API_ENDPOINTS.panditDetail(id),
  );
  return data;
}

export async function fetchMyPanditProfile(): Promise<PanditMyProfile> {
  const { data } = await apiClient.get<PanditMyProfile>(
    API_ENDPOINTS.PANDITS_MY_PROFILE,
  );
  return data;
}

export async function updateMyPanditProfile(
  payload: PanditMyProfileUpdatePayload,
): Promise<PanditMyProfile> {
  const { data } = await apiClient.patch<PanditMyProfile>(
    API_ENDPOINTS.PANDITS_MY_PROFILE,
    payload,
  );
  return data;
}

export async function fetchPanditBookings(
  status?: PanditBookingStatus,
): Promise<PanditBookingSummary[]> {
  const { data } = await apiClient.get<
    PanditBookingSummary[] | { results: PanditBookingSummary[] }
  >(API_ENDPOINTS.PANDIT_BOOKINGS, {
    params: status ? { status } : undefined,
  });
  return unwrapList(data);
}

export async function createPanditBooking(
  payload: PanditBookingCreatePayload,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.PANDIT_BOOKINGS,
    payload,
  );
  return data;
}

export async function fetchPanditBookingDetail(
  id: number,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.get<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingDetail(id),
  );
  return data;
}

export async function sendBookingMessage(
  bookingId: number,
  message: string,
): Promise<BookingMessage> {
  const { data } = await apiClient.post<BookingMessage>(
    API_ENDPOINTS.panditBookingMessages(bookingId),
    { message },
  );
  return data;
}

export async function proposePanditBooking(
  bookingId: number,
  payload: PanditProposePayload,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingPropose(bookingId),
    payload,
  );
  return data;
}

export async function confirmPanditBooking(
  bookingId: number,
  paymentMethod: PaymentMethod,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingConfirm(bookingId),
    { payment_method: paymentMethod },
  );
  return data;
}

export async function completePanditBooking(
  bookingId: number,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingComplete(bookingId),
  );
  return data;
}

export async function cancelPanditBooking(
  bookingId: number,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingCancel(bookingId),
  );
  return data;
}

export async function declinePanditBooking(
  bookingId: number,
  reason?: string,
): Promise<PanditBookingDetail> {
  const { data } = await apiClient.post<PanditBookingDetail>(
    API_ENDPOINTS.panditBookingDecline(bookingId),
    reason?.trim() ? { reason: reason.trim() } : {},
  );
  return data;
}

export async function submitPanditReview(
  bookingId: number,
  payload: PanditReviewPayload,
): Promise<PanditReview> {
  const { data } = await apiClient.post<PanditReview>(
    API_ENDPOINTS.panditBookingReview(bookingId),
    payload,
  );
  return data;
}
