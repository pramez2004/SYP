import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  CartAddPayload,
  CartItem,
  CartResponse,
  CheckoutPayload,
  CheckoutResponse,
  DeliveryPartnerOption,
  GpsCoordinates,
  OrderDetail,
  OrderQueryParams,
  OrderSummary,
  OrderTrackingEvent,
  OrderTrackingResponse,
  PaymentCancelResponse,
  PaymentResumeResponse,
  PaymentVerifyResponse,
  RiderDeliveryOrder,
  RiderGpsResponse,
  RiderProfile,
  SellerOrderStatus,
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
  nextStatus: SellerOrderStatus,
): Promise<OrderDetail> {
  const { data } = await apiClient.post<OrderDetail>(
    API_ENDPOINTS.orderUpdateStatus(id),
    { status: nextStatus },
  );
  return data;
}

export async function completeShopPickup(
  id: number,
  payload: { cod_collected?: true },
): Promise<OrderDetail> {
  const { data } = await apiClient.post<OrderDetail>(
    `${API_ENDPOINTS.orderDetail(id)}complete-pickup/`,
    payload,
  );
  return data;
}

export function requiresCodCollection(order: { payment_method?: string; is_paid: boolean }): boolean {
  return !order.is_paid && (order.payment_method === 'cod' || order.payment_method === 'cash_on_delivery');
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

export async function resumePayment(transactionUuid: string): Promise<PaymentResumeResponse> {
  const { data } = await apiClient.post<PaymentResumeResponse>(
    API_ENDPOINTS.paymentResume(transactionUuid),
  );
  return data;
}

export async function fetchDeliveryPartners(
  city?: string,
): Promise<DeliveryPartnerOption[]> {
  const { data } = await apiClient.get<DeliveryPartnerOption[]>(
    API_ENDPOINTS.DELIVERY_PARTNERS,
    { params: city ? { city } : undefined },
  );
  return data;
}

export async function assignRider(
  orderId: number,
  payload: { rider_id?: number; auto_assign?: boolean },
): Promise<OrderDetail> {
  const { data } = await apiClient.post<OrderDetail>(
    API_ENDPOINTS.orderAssignRider(orderId),
    payload,
  );
  return data;
}

export async function fetchOrderTracking(
  orderId: number,
  signal?: AbortSignal,
): Promise<OrderTrackingResponse> {
  const { data } = await apiClient.get<OrderTrackingResponse>(
    API_ENDPOINTS.orderTracking(orderId),
    { signal },
  );
  return data;
}

export async function fetchRiderProfile(): Promise<RiderProfile> {
  const { data } = await apiClient.get<RiderProfile>(API_ENDPOINTS.RIDER_PROFILE);
  return data;
}

export async function updateRiderAvailability(payload: {
  is_available?: boolean;
  current_lat?: number | string | null;
  current_lng?: number | string | null;
}): Promise<RiderProfile> {
  const { data } = await apiClient.patch<RiderProfile>(
    API_ENDPOINTS.RIDER_AVAILABILITY,
    payload,
  );
  return data;
}

export async function fetchRiderDeliveries(): Promise<RiderDeliveryOrder[]> {
  const { data } = await apiClient.get<RiderDeliveryOrder[]>(
    API_ENDPOINTS.RIDER_DELIVERIES,
  );
  return data;
}

export async function riderPickupOrder(
  orderId: number,
): Promise<RiderDeliveryOrder> {
  const { data } = await apiClient.post<RiderDeliveryOrder>(
    API_ENDPOINTS.orderRiderPickup(orderId),
  );
  return data;
}

export async function riderSendLocation(
  orderId: number,
  payload: {
    note?: string;
    latitude?: number | string | null;
    longitude?: number | string | null;
  },
): Promise<OrderTrackingEvent> {
  const { data } = await apiClient.post<OrderTrackingEvent>(
    API_ENDPOINTS.orderRiderLocation(orderId),
    payload,
  );
  return data;
}

export async function riderSendGps(
  orderId: number,
  { latitude, longitude }: GpsCoordinates,
): Promise<RiderGpsResponse> {
  const { data } = await apiClient.post<RiderGpsResponse>(
    API_ENDPOINTS.orderRiderGps(orderId),
    { latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) },
  );
  return data;
}

export async function riderDeliverOrder(
  orderId: number,
  payload: { otp: string; cod_collected?: boolean },
): Promise<RiderDeliveryOrder> {
  const { data } = await apiClient.post<RiderDeliveryOrder>(
    API_ENDPOINTS.orderRiderDeliver(orderId),
    payload,
  );
  return data;
}
