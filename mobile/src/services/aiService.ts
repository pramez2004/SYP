import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  AIChatPayload,
  AIChatResponse,
  AIRecommendationsResponse,
  AIScanListPayload,
  AIScanListResponse,
  AISearchResponse,
  AISellerDemandResponse,
  AISellerHelperPayload,
  AISellerHelperResponse,
  CelebrationPackagesPayload,
  CelebrationPackagesResponse,
} from '../types/api';

export async function askFestivalSaathi(
  payload: AIChatPayload,
): Promise<AIChatResponse> {
  const cleanHistory = payload.history?.slice(-20);
  const { data } = await apiClient.post<AIChatResponse>(
    API_ENDPOINTS.AI_CHAT,
    {
      ...payload,
      ...(cleanHistory && cleanHistory.length > 0
        ? { history: cleanHistory }
        : {}),
    },
    { timeout: 30000 },
  );
  return data;
}

export const sendAiChat = askFestivalSaathi;

export async function generateSellerListingWithAI(
  payload: AISellerHelperPayload,
): Promise<AISellerHelperResponse> {
  const { data } = await apiClient.post<AISellerHelperResponse>(
    API_ENDPOINTS.AI_SELLER_HELPER,
    payload,
    { timeout: 30000 },
  );
  return data;
}

export async function getProductRecommendations(
  productId: number,
): Promise<AIRecommendationsResponse> {
  const { data } = await apiClient.get<AIRecommendationsResponse>(
    API_ENDPOINTS.AI_RECOMMENDATIONS,
    { params: { product_id: productId } },
  );
  return data;
}

export async function smartSearchMarketplace(
  query: string,
  city?: string,
): Promise<AISearchResponse> {
  const params: Record<string, string> = { q: query };
  if (city?.trim()) {
    params.city = city.trim();
  }
  const { data } = await apiClient.get<AISearchResponse>(
    API_ENDPOINTS.AI_SEARCH,
    { params },
  );
  return data;
}

export async function getSellerDemandAlerts(): Promise<AISellerDemandResponse> {
  const { data } = await apiClient.get<AISellerDemandResponse>(
    API_ENDPOINTS.AI_SELLER_DEMAND,
  );
  return data;
}

export async function scanHandwrittenPujaList(
  payload: AIScanListPayload,
): Promise<AIScanListResponse> {
  const { data } = await apiClient.post<AIScanListResponse>(
    API_ENDPOINTS.AI_SCAN_LIST,
    payload,
    { timeout: 35000 },
  );
  return data;
}

export async function generateCelebrationPackages(
  payload: CelebrationPackagesPayload, authSession: number,
): Promise<CelebrationPackagesResponse> {
  const { data } = await apiClient.post<CelebrationPackagesResponse>(
    API_ENDPOINTS.AI_CELEBRATION_PACKAGES,
    payload,
    { timeout: 25000, authSession },
  );
  return data;
}
