import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  LifeRitualChecklistResponse,
  LifeRitualDetail,
  LifeRitualQueryParams,
  LifeRitualSummary,
} from '../types/api';

interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export async function getLifeRituals(
  params?: LifeRitualQueryParams,
): Promise<LifeRitualSummary[]> {
  const cleanParams: Record<string, string | boolean> = {};
  if (params?.category && params.category !== 'all') {
    cleanParams.category = params.category;
  }
  if (params?.tradition) {
    cleanParams.tradition = params.tradition;
  }
  if (params?.needs_pandit !== undefined) {
    cleanParams.needs_pandit = params.needs_pandit;
  }
  if (params?.search?.trim()) {
    cleanParams.search = params.search.trim();
  }

  const { data } = await apiClient.get<
    PaginatedResponse<LifeRitualSummary> | LifeRitualSummary[]
  >(API_ENDPOINTS.RITUALS, { params: cleanParams });
  return Array.isArray(data) ? data : data.results;
}

export async function getLifeRitualDetail(slug: string): Promise<LifeRitualDetail> {
  const { data } = await apiClient.get<LifeRitualDetail>(
    API_ENDPOINTS.ritualDetail(slug),
  );
  return data;
}

export async function getLifeRitualChecklist(
  slug: string,
): Promise<LifeRitualChecklistResponse> {
  const { data } = await apiClient.get<LifeRitualChecklistResponse>(
    API_ENDPOINTS.ritualChecklist(slug),
  );
  return data;
}
