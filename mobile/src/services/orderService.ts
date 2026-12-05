import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  CartAddPayload,
  CartItem,
  CartResponse,
  CheckoutPayload,
  CheckoutResponse,
  OrderDetail,
  OrderQueryParams,
  OrderStatus,
  OrderSummary,
  PaymentCancelResponse,
  PaymentVerifyResponse,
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

export async function getCart(): Promise<CartResponse> {
  const { data } = await apiClient.get<CartResponse>(API_ENDPOINTS.ORDERS_CART);
  return data;
}

export async function addToCart(payload: CartAddPayload): Promise<CartItem> {
  const { data } = await apiClient.post<CartItem>(API_ENDPOINTS.ORDERS_CART, payload);
  return data;
}

export async function updateCartItemQuantity(
  cartItemId: number,
  quantity: number,
): Promise<CartItem> {
  const { data } = await apiClient.patch<CartItem>(
    API_ENDPOINTS.orderCartItem(cartItemId),
    { quantity },
  );
  return data;
}

export async function removeCartItem(cartItemId: number): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.orderCartItem(cartItemId));
}

export async function clearCart(): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.ORDERS_CART_CLEAR);
}

export async function checkoutCart(payload: CheckoutPayload): Promise<CheckoutResponse> {
  const { data } = await apiClient.post<CheckoutResponse>(
    API_ENDPOINTS.ORDERS_CART_CHECKOUT,
    payload,
  );
  return data;
}

export async function getOrders(params?: OrderQueryParams): Promise<OrderSummary[]> {
  const { data } = await apiClient.get<PaginatedResponse<OrderSummary> | OrderSummary[]>(
    API_ENDPOINTS.ORDERS,
    { params },
  );
  return unwrapResults(data);
}

export async function getSellerOrders(params?: OrderQueryParams): Promise<OrderSummary[]> {
  const { data } = await apiClient.get<PaginatedResponse<OrderSummary> | OrderSummary[]>(
    API_ENDPOINTS.ORDERS_SELLER,
    { params },
  );
  return unwrapResults(data);
}

export async function getOrderDetail(id: number): Promise<OrderDetail> {
  const { data } = await apiClient.get<OrderDetail>(API_ENDPOINTS.orderDetail(id));
  return data;
}

export async function getOrdersWithDetails(params?: OrderQueryParams): Promise<OrderDetail[]> {
  const summaries = await getOrders(params);
  return Promise.all(summaries.map((summary) => getOrderDetail(summary.id)));
}

export async function getSellerOrdersWithDetails(
  params?: OrderQueryParams,
): Promise<OrderDetail[]> {
  const summaries = await getSellerOrders(params);
  return Promise.all(summaries.map((summary) => getOrderDetail(summary.id)));
}

export async function updateOrderStatus(
  id: number,
  nextStatus: OrderStatus,
): Promise<OrderDetail> {
  const { data } = await apiClient.post<OrderDetail>(
    API_ENDPOINTS.orderUpdateStatus(id),
    { status: nextStatus },
  );
  return data;
}

export async function cancelOrder(id: number): Promise<OrderDetail> {
  const { data } = await apiClient.post<OrderDetail>(API_ENDPOINTS.orderCancel(id));
  return data;
}

export async function verifyPayment(
  transactionUuid: string,
): Promise<PaymentVerifyResponse> {
  const { data } = await apiClient.post<PaymentVerifyResponse>(
    API_ENDPOINTS.paymentVerify(transactionUuid),
  );
  return data;
}

export async function cancelPayment(
  transactionUuid: string,
): Promise<PaymentCancelResponse> {
  const { data } = await apiClient.post<PaymentCancelResponse>(
    API_ENDPOINTS.paymentCancel(transactionUuid),
  );
  return data;
}
