import { API_ENDPOINTS } from '../constants/config';
import {
  PasswordResetChallenge,
  PasswordResetConfirmPayload,
  PasswordResetRequestPayload,
} from '../types/api';
import apiClient from './apiClient';

interface PasswordResetApiResponse {
  detail?: string;
  message?: string;
}

export async function requestPasswordReset(
  email: string,
  signal?: AbortSignal,
): Promise<PasswordResetChallenge> {
  const payload: PasswordResetRequestPayload = { email: email.trim().toLowerCase() };
  const response = await apiClient.post<PasswordResetChallenge>(
    API_ENDPOINTS.PASSWORD_RESET,
    payload,
    { signal },
  );
  return response.data;
}

export async function confirmPasswordReset(
  payload: PasswordResetConfirmPayload,
  signal?: AbortSignal,
): Promise<PasswordResetApiResponse> {
  const response = await apiClient.post<PasswordResetApiResponse>(
    API_ENDPOINTS.PASSWORD_RESET_CONFIRM,
    {
      ...payload,
      email: payload.email.trim().toLowerCase(),
      otp: payload.otp.trim(),
    },
    { signal },
  );
  return response.data;
}

export function authFailure(error: unknown) {
  const response = (error as { response?: {
    status?: number;
    headers?: Record<string, unknown>;
  } } | null)?.response;
  const raw = response?.headers?.['retry-after'] ?? response?.headers?.['Retry-After'];
  const seconds = typeof raw === 'string' && /^[0-9]+$/.test(raw.trim())
    ? Number(raw)
    : raw;
  const retryUntil = response?.status === 429 && typeof seconds === 'number'
    && Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86400
    ? Date.now() + seconds * 1000
    : 0;
  return { status: response?.status, retryUntil };
}
