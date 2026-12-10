import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  AdminShopVerifyPayload,
  AdminSummaryResponse,
  AdminUser,
  AdminUserUpdatePayload,
  ShopDetail,
} from '../types/api';

export async function getAdminSummary(): Promise<AdminSummaryResponse> {
  const { data } = await apiClient.get<AdminSummaryResponse>(
    API_ENDPOINTS.ORDERS_ADMIN_SUMMARY,
  );
  return data;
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
