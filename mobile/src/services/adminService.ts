import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  AdminShop,
  AdminShopListParams,
  AdminShopVerifyPayload,
  AdminSummaryResponse,
  AdminUser,
  AdminUserUpdatePayload,
  ShopDetail,
} from '../types/api';

interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

function unwrapResults<T>(data: PaginatedResponse<T> | T[]): T[] {
  return Array.isArray(data) ? data : data.results;
}

export async function getAdminSummary(): Promise<AdminSummaryResponse> {
  const { data } = await apiClient.get<AdminSummaryResponse>(
    API_ENDPOINTS.ORDERS_ADMIN_SUMMARY,
  );
  return data;
}

export async function getAdminShops(params?: AdminShopListParams): Promise<AdminShop[]> {
  const { data } = await apiClient.get<PaginatedResponse<AdminShop> | AdminShop[]>(
    API_ENDPOINTS.MARKETPLACE_SHOPS_ADMIN,
    { params },
  );
  return unwrapResults(data);
}

export async function verifyOrToggleShop(
  shopId: number,
  payload: AdminShopVerifyPayload,
): Promise<ShopDetail> {
  const { data } = await apiClient.patch<ShopDetail>(
    API_ENDPOINTS.marketplaceShopVerify(shopId),
    payload,
  );
  return data;
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  const { data } = await apiClient.get<PaginatedResponse<AdminUser> | AdminUser[]>(
    API_ENDPOINTS.AUTH_USERS,
  );
  return unwrapResults(data);
}

export async function updateAdminUser(
  userId: number,
  payload: AdminUserUpdatePayload,
): Promise<AdminUser> {
  const { data } = await apiClient.patch<AdminUser>(
    API_ENDPOINTS.authUserDetail(userId),
    payload,
  );
  return data;
}
