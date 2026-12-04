import { API_ENDPOINTS } from '../constants/config';
import {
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
): Promise<PasswordResetApiResponse> {
  const payload: PasswordResetRequestPayload = { email: email.trim() };
  const response = await apiClient.post<PasswordResetApiResponse>(
    API_ENDPOINTS.PASSWORD_RESET,
    payload,
  );
  return response.data;
}

export async function confirmPasswordReset(
  payload: PasswordResetConfirmPayload,
): Promise<PasswordResetApiResponse> {
  const response = await apiClient.post<PasswordResetApiResponse>(
    API_ENDPOINTS.PASSWORD_RESET_CONFIRM,
    {
      ...payload,
      email: payload.email.trim(),
      otp: payload.otp.trim(),
    },
  );
  return response.data;
}
