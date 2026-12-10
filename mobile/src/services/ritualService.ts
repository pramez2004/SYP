import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  LifeRitualChecklistResponse,
  LifeRitualDetail,
} from '../types/api';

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
