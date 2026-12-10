import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  Product,
  ProductPayload,
  ShopDetail,
  ShopPayload,
} from '../types/api';

interface ShopRequestScope {
  authSession: number;
  signal: AbortSignal;
}

export async function getShopDetail(id: number, scope?: ShopRequestScope): Promise<ShopDetail> {
  const { data } = await apiClient.get<ShopDetail>(
    API_ENDPOINTS.marketplaceShopDetail(id),
    scope,
  );
  return data;
}

export async function getMyShop(scope?: ShopRequestScope): Promise<ShopDetail[]> {
  const { data } = await apiClient.get<ShopDetail[]>(
    API_ENDPOINTS.MARKETPLACE_MY_SHOP,
    scope,
  );
  return data;
}

export async function getMyShops(): Promise<ShopDetail[]> {
  const { data } = await apiClient.get<ShopDetail[]>(
    API_ENDPOINTS.MARKETPLACE_MY_SHOPS,
  );
  return data;
}

export async function createShop(payload: ShopPayload): Promise<ShopDetail> {
  const { data } = await apiClient.post<ShopDetail>(
    API_ENDPOINTS.MARKETPLACE_SHOPS,
    payload,
  );
  return data;
}

export async function updateShop(
  id: number,
  payload: Partial<ShopPayload>,
): Promise<ShopDetail> {
  const { data } = await apiClient.patch<ShopDetail>(
    API_ENDPOINTS.marketplaceShopDetail(id),
    payload,
  );
  return data;
}

export async function getProductDetail(id: number): Promise<Product> {
  const { data } = await apiClient.get<Product>(
    API_ENDPOINTS.marketplaceProductDetail(id),
  );
  return data;
}

export async function createProduct(
  payload: ProductPayload | FormData,
): Promise<Product> {
  const config =
    payload instanceof FormData
      ? { headers: { 'Content-Type': 'multipart/form-data' } }
      : undefined;
  const { data } = await apiClient.post<Product>(
    API_ENDPOINTS.MARKETPLACE_PRODUCTS,
    payload,
    config,
  );
  return data;
}

export async function updateProduct(
  id: number,
  payload: Partial<ProductPayload> | FormData,
): Promise<Product> {
  const config =
    payload instanceof FormData
      ? { headers: { 'Content-Type': 'multipart/form-data' } }
      : undefined;
  const { data } = await apiClient.patch<Product>(
    API_ENDPOINTS.marketplaceProductDetail(id),
    payload,
    config,
  );
  return data;
}

export async function deleteProduct(id: number): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.marketplaceProductDetail(id));
}
