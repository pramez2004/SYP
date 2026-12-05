import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  Category,
  MyProductsQueryParams,
  Product,
  ProductPayload,
  ProductQueryParams,
  ShopDetail,
  ShopPayload,
  ShopQueryParams,
  ShopSummary,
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

export async function getCategories(): Promise<Category[]> {
  const { data } = await apiClient.get<PaginatedResponse<Category> | Category[]>(
    API_ENDPOINTS.MARKETPLACE_CATEGORIES,
  );
  return unwrapResults(data);
}

export async function getShops(params?: ShopQueryParams): Promise<ShopSummary[]> {
  const { data } = await apiClient.get<PaginatedResponse<ShopSummary> | ShopSummary[]>(
    API_ENDPOINTS.MARKETPLACE_SHOPS,
    { params },
  );
  return unwrapResults(data);
}

export async function getShopDetail(id: number): Promise<ShopDetail> {
  const { data } = await apiClient.get<ShopDetail>(
    API_ENDPOINTS.marketplaceShopDetail(id),
  );
  return data;
}

export async function getMyShop(): Promise<ShopDetail[]> {
  const { data } = await apiClient.get<ShopDetail[] | PaginatedResponse<ShopDetail>>(
    API_ENDPOINTS.MARKETPLACE_MY_SHOP,
  );
  return unwrapResults(data);
}

export async function getMyShops(): Promise<ShopDetail[]> {
  const { data } = await apiClient.get<ShopDetail[] | PaginatedResponse<ShopDetail>>(
    API_ENDPOINTS.MARKETPLACE_MY_SHOPS,
  );
  return unwrapResults(data);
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

export async function getProducts(params?: ProductQueryParams): Promise<Product[]> {
  const { data } = await apiClient.get<PaginatedResponse<Product> | Product[]>(
    API_ENDPOINTS.MARKETPLACE_PRODUCTS,
    { params },
  );
  return unwrapResults(data);
}

export async function getProductDetail(id: number): Promise<Product> {
  const { data } = await apiClient.get<Product>(
    API_ENDPOINTS.marketplaceProductDetail(id),
  );
  return data;
}

export async function getMyProducts(params?: MyProductsQueryParams): Promise<Product[]> {
  const { data } = await apiClient.get<PaginatedResponse<Product> | Product[]>(
    API_ENDPOINTS.MARKETPLACE_MY_PRODUCTS,
    { params },
  );
  return unwrapResults(data);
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
