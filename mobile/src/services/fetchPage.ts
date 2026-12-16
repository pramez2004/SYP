import { API_BASE_URL } from '../constants/config';
import type { OrderDetail, OrderSummary, PaginatedResponse } from '../types/api';
import apiClient from './apiClient';
import { getOrderDetail } from './orderService';

export type ListParams = Readonly<Record<string, string | number | boolean | undefined>>;

export interface PageRequest {
  page: number;
  authSession: number;
  signal: AbortSignal;
}

export interface ListPage<T, Meta = never> extends PaginatedResponse<T> {
  nextPage: number | null;
  meta?: Meta;
}

function getNextPage(
  next: string,
  endpoint: string,
  params: ListParams,
  page: number,
): number {
  // Accept a link only for this collection. Build the actual request from our own
  // endpoint, filters and page number so link text never reaches the transport.
  const absolute = `${API_BASE_URL}${endpoint}?`;
  const relative = `${endpoint}?`;
  const prefix = next.startsWith(absolute) ? absolute : relative;
  if (!next.startsWith(prefix) || next.includes('#')) {
    throw new Error('Invalid page continuation.');
  }

  const encodedQuery = next.slice(prefix.length);
  // React Native's parser can ignore extra unescaped equals signs. DRF
  // escapes them in query values, so each raw pair must have one separator.
  if (encodedQuery.split('&').some((pair) => !/^[^=]+=[^=]*$/.test(pair))) {
    throw new Error('Invalid page continuation.');
  }
  const query = new URLSearchParams(encodedQuery);
  const expected = Object.entries(params).filter(([, value]) => value !== undefined);
  const nextPage = page + 1;
  const matches = expected.every(([name, value]) => {
    const entries = query.getAll(name);
    return entries.length === 1 && entries[0] === String(value);
  });
  let size = 0;
  query.forEach(() => { size += 1; });
  if (!matches || size !== expected.length + 1 || query.get('page') !== String(nextPage)) {
    throw new Error('Invalid page continuation.');
  }
  return nextPage;
}

export async function fetchPage<T>(
  endpoint: string,
  params: ListParams,
  { page, authSession, signal }: PageRequest,
): Promise<ListPage<T>> {
  const { data } = await apiClient.get<PaginatedResponse<T>>(endpoint, {
    params: { ...params, page },
    authSession,
    signal,
  });
  if (!data || !Array.isArray(data.results) || !Number.isSafeInteger(data.count)
    || data.count < 0 || (data.previous !== null && typeof data.previous !== 'string')
    || (data.next !== null && (typeof data.next !== 'string' || data.results.length === 0))) {
    throw new Error('Invalid paginated response.');
  }
  const nextPage = data.next === null ? null : getNextPage(data.next, endpoint, params, page);
  return { count: data.count, results: data.results, next: data.next, previous: data.previous, nextPage };
}

export async function fetchOrderDetailPage(
  endpoint: string,
  params: ListParams,
  request: PageRequest,
): Promise<ListPage<OrderDetail>> {
  const response = await fetchPage<OrderSummary>(endpoint, params, request);
  const scope = {
    authSession: request.authSession,
    signal: request.signal,
    ...(params.scope === 'personal' ? { params: { scope: 'personal' as const } } : {}),
  };
  const unique = new Set(response.results.map((order) => order.id));
  const results = await Promise.all([...unique].map((id) => getOrderDetail(id, scope)));
  return { ...response, results };
}
