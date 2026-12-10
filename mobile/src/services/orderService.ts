import apiClient from './apiClient';
import { API_ENDPOINTS } from '../constants/config';
import {
  CartAddPayload,
  CartItem,
  CartResponse,
  CheckoutPaymentState,
  CheckoutPayload,
  CheckoutResponse,
  DeliveryCheckpoint,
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
  RiderLocationSource,
  RiderProfile,
  SellerOrderStatus,
} from '../types/api';
import type { CheckoutIntent } from '../utils/checkoutRecovery';

interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

function unwrapResults<T>(data: PaginatedResponse<T> | T[]): T[] {
  return Array.isArray(data) ? data : data.results;
}

export async function getCart(authSession?: number): Promise<CartResponse> {
  const { data } = await apiClient.get<CartResponse>(API_ENDPOINTS.ORDERS_CART, { authSession });
  return data;
}

export async function addToCart(payload: CartAddPayload, authSession?: number): Promise<CartItem> {
  const { data } = await apiClient.post<CartItem>(API_ENDPOINTS.ORDERS_CART, payload, { authSession });
  return data;
}

export async function updateCartItemQuantity(
  cartItemId: number,
  quantity: number,
  authSession?: number,
): Promise<CartItem> {
  const { data } = await apiClient.patch<CartItem>(
    API_ENDPOINTS.orderCartItem(cartItemId),
    { quantity },
    { authSession },
  );
  return data;
}

export async function removeCartItem(cartItemId: number, authSession?: number): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.orderCartItem(cartItemId), { authSession });
}

export async function clearCart(authSession?: number): Promise<void> {
  await apiClient.delete(API_ENDPOINTS.ORDERS_CART_CLEAR, { authSession });
}

export async function checkoutCart(
  intent: CheckoutIntent, payload: CheckoutPayload, authSession: number,
): Promise<CheckoutResponse> {
  const { data } = await apiClient.post<CheckoutResponse>(
    API_ENDPOINTS.ORDERS_CART_CHECKOUT,
    { ...payload, cart_revision: intent.revision },
    { authSession, headers: { 'Idempotency-Key': intent.key } },
  );
  return data;
}

export async function getCheckout(key: string, authSession: number): Promise<CheckoutResponse> {
  const { data } = await apiClient.get<CheckoutResponse>(API_ENDPOINTS.checkoutIntent(key), { authSession });
  return data;
}

export async function discardCheckout(intent: CheckoutIntent, authSession: number) {
  const { data } = await apiClient.post<CheckoutResponse | { code: 'checkout_abandoned' }>(
    `${API_ENDPOINTS.checkoutIntent(intent.key)}abandon/`, { cart_revision: intent.revision }, { authSession },
  );
  return data;
}

export async function initializeCheckoutPayment(key: string, authSession: number) {
  const { data } = await apiClient.post<{ payment_state: CheckoutPaymentState }>(
    `${API_ENDPOINTS.checkoutIntent(key)}initialize/`, undefined, { authSession },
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

interface OrderRequestScope {
  authSession: number;
  signal?: AbortSignal;
}

export async function fetchOrderTracking(orderId: number, scope: OrderRequestScope): Promise<OrderTrackingResponse> {
  const { data } = await apiClient.get<OrderTrackingResponse>(
    API_ENDPOINTS.orderTracking(orderId),
    scope,
  );
  return data;
}

export async function fetchRiderProfile(scope: OrderRequestScope): Promise<RiderProfile> {
  const { data } = await apiClient.get<RiderProfile>(API_ENDPOINTS.RIDER_PROFILE, scope);
  return data;
}

export async function updateRiderAvailability(isAvailable: boolean, scope: OrderRequestScope): Promise<RiderProfile> {
  const { data } = await apiClient.patch<RiderProfile>(
    API_ENDPOINTS.RIDER_AVAILABILITY,
    { is_available: isAvailable },
    scope,
  );
  return data;
}

export async function fetchRiderDeliveries(scope: OrderRequestScope): Promise<RiderDeliveryOrder[]> {
  const { data } = await apiClient.get<RiderDeliveryOrder[]>(
    API_ENDPOINTS.RIDER_DELIVERIES,
    scope,
  );
  return data;
}

export async function riderPickupOrder(
  orderId: number,
  scope: OrderRequestScope,
): Promise<RiderDeliveryOrder> {
  const { data } = await apiClient.post<RiderDeliveryOrder>(
    API_ENDPOINTS.orderRiderPickup(orderId),
    undefined,
    scope,
  );
  return data;
}

export async function riderSendLocation(
  orderId: number,
  payload: { checkpoint_code: DeliveryCheckpoint; tracking_context: string },
  scope: OrderRequestScope,
): Promise<OrderTrackingEvent> {
  const { data } = await apiClient.post<OrderTrackingEvent>(
    API_ENDPOINTS.orderRiderLocation(orderId),
    payload,
    scope,
  );
  return data;
}

export async function riderSendGps(
  orderId: number,
  { latitude, longitude, sampled_at, source, tracking_context }: GpsCoordinates & {
    sampled_at: string;
    source: RiderLocationSource;
    tracking_context: string;
  },
  scope: OrderRequestScope,
): Promise<RiderGpsResponse> {
  const { data } = await apiClient.post<RiderGpsResponse>(
    API_ENDPOINTS.orderRiderGps(orderId),
    { latitude: latitude.toFixed(6), longitude: longitude.toFixed(6), sampled_at, source, tracking_context },
    scope,
  );
  return data;
}

export async function riderDeliverOrder(
  orderId: number,
  payload: { otp: string; cod_collected?: boolean },
  scope: OrderRequestScope,
): Promise<RiderDeliveryOrder> {
  const { data } = await apiClient.post<RiderDeliveryOrder>(
    API_ENDPOINTS.orderRiderDeliver(orderId),
    payload,
    scope,
  );
  return data;
}
