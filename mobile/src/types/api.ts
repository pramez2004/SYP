export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type FestivalTradition =
  | 'hinduism'
  | 'buddhism'
  | 'islam'
  | 'kirat'
  | 'christianity'
  | 'prakriti'
  | 'bon'
  | 'jainism'
  | 'sikhism'
  | 'bahai';

export interface DateBS {
  en: string;
  ne: string;
}

export interface FestivalSummary {
  id: number;
  slug: string;
  name_en: string;
  name_ne: string;
  tradition: FestivalTradition;
  tradition_label_en: string;
  tradition_label_ne: string;
  date_start: string;
  date_end: string | null;
  bs_year: number;
  bs_month: number;
  bs_day: number;
  bs_end_year: number | null;
  bs_end_month: number | null;
  bs_end_day: number | null;
  date_ad: string;
  date_bs: DateBS;
  image: string | null;
  is_national_holiday: boolean;
  is_featured: boolean;
  days_until: number;
}

export interface RitualStep {
  id: number;
  festival: number;
  order: number;
  title_en: string;
  title_ne: string;
  description_en: string;
  description_ne: string;
  image: string | null;
}

export interface PujaItem {
  id: number;
  festival: number;
  name_en: string;
  name_ne: string;
  quantity: string;
  is_essential: boolean;
  product: number | null;
  product_name: string | null;
  product_name_ne?: string | null;
  product_price: string | null;
  shop_name: string | null;
}

export interface FestivalDetail extends FestivalSummary {
  description_en: string;
  description_ne: string;
  significance_en: string;
  significance_ne: string;
  banner: string | null;
  ritual_steps: RitualStep[];
  puja_items: PujaItem[];
  created_at: string;
  updated_at: string;
}

export interface FestivalChecklistResponse {
  essential: PujaItem[];
  optional: PujaItem[];
}

export interface Category {
  id: number;
  slug: string;
  name_en: string;
  name_ne: string;
  icon: string;
  image: string | null;
  order: number;
  product_count: number;
}

export interface ShopOwnerPublic {
  id: number;
  full_name: string;
  avatar: string | null;
  city: string;
}

export interface ShopSummary {
  id: number;
  name: string;
  description?: string;
  city: string;
  logo: string | null;
  banner_url?: string;
  is_verified: boolean;
  is_active: boolean;
  rating: string;
  total_reviews: number;
  owner_name: string;
  product_count: number;
}

export interface ShopDetail {
  id: number;
  name: string;
  description: string;
  phone: string;
  city: string;
  address: string;
  logo: string | null;
  banner: string | null;
  banner_image?: string | null;
  banner_url?: string;
  is_verified: boolean;
  is_active: boolean;
  rating: string;
  total_reviews: number;
  product_count?: number;
  owner: ShopOwnerPublic;
  products: Product[];
  created_at: string;
}

export interface ShopPayload {
  name: string;
  description?: string;
  phone?: string;
  city: string;
  address?: string;
  is_active?: boolean;
}

export interface Product {
  id: number;
  name_en: string;
  name_ne: string;
  short_description?: string;
  short_description_ne?: string;
  description_en: string;
  description_ne: string;
  price: string;
  discount_price: string | null;
  effective_price: string;
  discount_percent?: number;
  unit: string;
  image: string | null;
  image_url?: string;
  resolved_image_url?: string;
  stock: number;
  is_available: boolean;
  in_stock: boolean;
  shop: number;
  shop_name: string;
  shop_city: string;
  category: number | null;
  category_name: string | null;
  created_at: string;
}

export interface ProductPayload {
  shop?: number;
  name_en: string;
  name_ne?: string;
  short_description?: string;
  short_description_ne?: string;
  description_en?: string;
  description_ne?: string;
  price: string;
  discount_price?: string | null;
  unit?: string;
  image_url?: string;
  stock: number;
  is_available?: boolean;
  category?: number | null;
}

export interface ShopQueryParams {
  city?: string;
  search?: string;
  ordering?: string;
}

export interface ProductQueryParams {
  city?: string;
  category?: number | string;
  shop?: number;
  in_stock?: boolean;
  search?: string;
  ordering?: string;
}

export interface MyProductsQueryParams {
  city?: string;
  category?: number | string;
  shop?: number;
  is_available?: boolean;
  in_stock?: boolean;
  search?: string;
  ordering?: string;
}

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type SellerOrderStatus = Extract<OrderStatus, 'confirmed' | 'packed' | 'cancelled'>;

export type OrderAction =
  | 'confirm'
  | 'pack'
  | 'cancel'
  | 'assign_rider'
  | 'pickup'
  | 'deliver'
  | 'complete_pickup';

export type OrderActionHold = 'payment_pending' | 'reconciliation_required' | 'review_required';

interface OrderActionAvailability {
  allowed_actions?: OrderAction[];
  action_hold?: OrderActionHold | null;
}

export interface CartItem {
  id: number;
  product: number;
  quantity: number;
  line_total: string;
  product_detail: Product;
  added_at: string;
}

export interface CartResponse {
  items: CartItem[];
  item_count: number;
  cart_total: string;
  checkout_key: string;
  cart_revision: string;
}

export interface CartAddPayload {
  product: number;
  quantity: number;
}

export interface OrderItem {
  id: number;
  product: number | null;
  product_name: string;
  unit_price: string;
  quantity: number;
  line_total: string;
}

export type AddressLabel = 'home' | 'office';
export type FulfillmentType = 'delivery' | 'pickup';
export type PaymentMethod = 'cod' | 'esewa' | 'khalti';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type UserRole = 'customer' | 'seller' | 'delivery' | 'pandit' | 'admin';
export type VehicleType = 'motorbike' | 'scooter' | 'bicycle' | 'van';

export interface DeliveryPartnerSummary {
  id: number;
  name: string;
  phone: string;
  vehicle_type: VehicleType | string;
  vehicle_number: string;
  city?: string;
}

export interface DeliveryPartnerOption {
  id: number;
  username: string;
  full_name: string;
  city: string;
  phone: string;
  vehicle_type: VehicleType | string;
  vehicle_number: string;
  is_available: boolean;
  active_deliveries_count: number;
}

export interface RiderProfile {
  id: number;
  username: string;
  full_name: string;
  city: string;
  phone: string;
  vehicle_type: VehicleType | string;
  vehicle_number: string;
  is_available: boolean;
  active_deliveries_count: number;
}

export type TrackingEventType =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'rider_assigned'
  | 'out_for_delivery'
  | 'location_update'
  | 'delivered'
  | 'cancelled';

export type DeliveryCheckpoint = 'picked_up' | 'on_the_way' | 'almost_there' | 'arrived';

export interface OrderTrackingEvent {
  id: number;
  event_type: TrackingEventType;
  title: string;
  description: string;
  actor_name: string;
  checkpoint_code: DeliveryCheckpoint | '';
  created_at: string;
}

export interface GpsCoordinates {
  latitude: number;
  longitude: number;
}

export interface RiderGpsResponse {
  received_at: string;
}

export type RiderLocationSource = 'device' | 'demo';
export type OrderTrackingState = 'inactive' | 'unavailable' | 'stale' | 'ended' | 'live';

export interface RiderLocationSample {
  latitude: string;
  longitude: string;
  sampled_at: string;
  received_at: string;
  expires_at: string;
  source: RiderLocationSource;
}

export interface ShopLocation {
  city: string;
  latitude: number | null;
  longitude: number | null;
}

export interface OrderTrackingResponse extends OrderActionAvailability {
  order_id: number;
  status: OrderStatus;
  fulfillment_type: FulfillmentType;
  fulfillment_method: FulfillmentType;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  is_paid: boolean;
  estimated_delivery_at: string | null;
  assigned_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  delivery_partner: DeliveryPartnerSummary | null;
  shop_location: ShopLocation;
  tracking_events: OrderTrackingEvent[];
  delivery_otp: string | null;
  tracking_state: OrderTrackingState;
  server_time: string;
  location?: RiderLocationSample;
}

export interface RiderDeliveryOrder extends OrderActionAvailability {
  id: number;
  status: OrderStatus;
  shop: number;
  shop_name: string;
  shop_city: string;
  shop_location: ShopLocation;
  shop_address: string;
  shop_phone: string;
  customer_name?: string;
  recipient_name?: string;
  delivery_province?: string;
  delivery_city?: string;
  delivery_area?: string;
  delivery_landmark?: string;
  delivery_address?: string;
  delivery_phone?: string;
  address_label?: AddressLabel;
  fulfillment_type: FulfillmentType;
  customer_note?: string;
  items: OrderItem[];
  subtotal: string;
  delivery_fee: string;
  total: string;
  payment_method?: PaymentMethod;
  payment_status?: PaymentStatus;
  is_paid: boolean;
  tracking_events: OrderTrackingEvent[];
  placed_at: string;
  assigned_at: string | null;
  picked_up_at: string | null;
  estimated_delivery_at: string | null;
  delivered_at: string | null;
  tracking_context: string | null;
}

export interface PaymentSessionInfo {
  transaction_uuid: string;
  gateway: 'esewa' | 'khalti';
  amount: string;
  status: string;
  payment_url: string | null;
}

export interface PaymentVerifyResponse {
  transaction_uuid: string;
  gateway: 'esewa' | 'khalti';
  amount: string;
  status: string;
  gateway_ref_id: string;
  orders: OrderSummary[];
}

export interface PaymentCancelResponse {
  transaction_uuid: string;
  gateway: 'esewa' | 'khalti';
  status: string;
  orders: OrderSummary[];
}

export type PaymentResumeResponse =
  | { status: 'resumable'; payment_url: string }
  | { status: 'completed' };

export interface OrderSummary extends OrderActionAvailability {
  id: number;
  status: OrderStatus;
  shop_name: string;
  total: string;
  item_count: number;
  payment_method?: PaymentMethod;
  payment_status?: PaymentStatus;
  is_paid: boolean;
  placed_at: string;
  recipient_name?: string;
  delivery_province?: string;
  delivery_city?: string;
  delivery_area?: string;
  delivery_landmark?: string;
  delivery_address?: string;
  delivery_phone?: string;
  address_label?: AddressLabel;
  fulfillment_type?: FulfillmentType;
  delivery_partner_summary?: DeliveryPartnerSummary | null;
}

export interface OrderDetail extends OrderActionAvailability {
  id: number;
  status: OrderStatus;
  customer_name: string;
  shop: number;
  shop_name: string;
  recipient_name: string;
  delivery_province: string;
  delivery_city: string;
  delivery_area: string;
  delivery_landmark: string;
  delivery_address: string;
  delivery_phone: string;
  address_label: AddressLabel;
  fulfillment_type: FulfillmentType;
  subtotal: string;
  delivery_fee: string;
  total: string;
  payment_method?: PaymentMethod;
  payment_status?: PaymentStatus;
  is_paid: boolean;
  customer_note: string;
  items: OrderItem[];
  delivery_partner_summary?: DeliveryPartnerSummary | null;
  placed_at: string;
  confirmed_at: string | null;
  assigned_at?: string | null;
  picked_up_at?: string | null;
  estimated_delivery_at?: string | null;
  delivered_at: string | null;
}

export type Order = OrderDetail;

export interface CheckoutPayload {
  recipient_name?: string;
  delivery_province?: string;
  delivery_city: string;
  delivery_area?: string;
  delivery_landmark?: string;
  delivery_address?: string;
  delivery_phone: string;
  address_label?: AddressLabel;
  fulfillment_type?: FulfillmentType;
  payment_method?: PaymentMethod;
  customer_note?: string;
}

export interface CheckoutResponse {
  checkout_key: string;
  message: string;
  orders: OrderSummary[];
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_state: CheckoutPaymentState;
  payment?: PaymentSessionInfo;
}

export type CheckoutPaymentState =
  | 'not_applicable' | 'not_started' | 'dispatching' | 'uncertain' | 'ready'
  | 'verification_required' | 'reconciliation_required' | 'settled' | 'cancelled' | 'unavailable';

export interface OrderQueryParams {
  status?: OrderStatus;
  shop?: number;
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone_number: string;
  city: string;
  role: UserRole;
  is_active: boolean;
  date_joined: string;
}

export interface AdminUserUpdatePayload {
  is_active?: boolean;
  role?: UserRole;
}

export interface AdminShop {
  id: number;
  name: string;
  description: string;
  phone: string;
  city: string;
  address: string;
  is_verified: boolean;
  is_active: boolean;
  rating: string;
  total_reviews: number;
  owner: number;
  owner_username: string;
  owner_email: string;
  owner_name: string;
  product_count: number;
  created_at: string;
}

export interface AdminShopListParams {
  is_verified?: boolean;
  is_active?: boolean;
  city?: string;
  search?: string;
}

export interface AdminShopVerifyPayload {
  is_verified?: boolean;
  is_active?: boolean;
}

export interface AdminTopShop {
  shop_id: number;
  shop_name: string;
  city: string;
  delivered_orders: number;
  delivered_revenue: string;
}

export interface AdminSummaryResponse {
  users: {
    total: number;
    customers: number;
    sellers: number;
    riders?: number;
    pandits?: number;
    admins: number;
    active: number;
  };
  shops: {
    total: number;
    verified: number;
    pending_verification: number;
    inactive: number;
  };
  festivals: {
    total: number;
    upcoming: number;
  };
  products: {
    total: number;
    available: number;
    out_of_stock: number;
  };
  orders: {
    total: number;
    by_status: Record<OrderStatus, number>;
    delivered_revenue: string;
    estimated_commission_5pct: string;
    estimated_commission_10pct: string;
  };
  top_shops: AdminTopShop[];
  pandit_mediation?: PanditEarningsSummary & {
    total_pandits: number;
    verified_pandits: number;
  };
}

export type AISource = 'groq' | 'local_fallback';

export interface AIChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIChatPayload {
  message: string;
  city?: string;
  festival_slug?: string;
  budget?: number | string | null;
  language?: 'en' | 'ne';
  history?: AIChatHistoryItem[];
}

export interface AIChatResponse {
  reply: string;
  suggested_products: Product[];
  source: AISource;
}

export interface AISellerHelperPayload {
  name_en: string;
  notes?: string;
}

export interface AISellerHelperResponse {
  name_ne: string;
  description_en: string;
  description_ne: string;
  suggested_category_id: number | null;
  suggested_category_name: string | null;
  source: AISource;
}

export interface AIRecommendationsResponse {
  product_id: number;
  recommendations: Product[];
}

export interface AISearchResponse {
  query: string;
  city: string;
  products: Product[];
  festivals: FestivalSummary[];
}

export interface SellerLowStockProduct {
  id: number;
  name_en: string;
  name_ne: string;
  stock: number;
  is_available: boolean;
  shop_name: string;
}

export interface SellerDemandItem {
  name_en: string;
  name_ne: string;
  quantity: string;
  is_essential: boolean;
  seller_has_match: boolean;
}

export interface SellerDemandAlert {
  festival_id: number;
  festival_slug: string;
  festival_name_en: string;
  festival_name_ne: string;
  date_start: string;
  days_until: number;
  high_demand_items: SellerDemandItem[];
  low_stock_products: SellerLowStockProduct[];
}

export interface AISellerDemandResponse {
  window_days: number;
  has_shop: boolean;
  low_stock_products: SellerLowStockProduct[];
  alerts: SellerDemandAlert[];
}

export interface AIScanListPayload {
  image_base64: string;
  mime_type?: 'image/jpeg' | 'image/png';
  city?: string;
}

export interface AIScanExtractedItem {
  raw_text: string;
  quantity: string;
  matched_product: Product | null;
}

export interface AIScanListResponse {
  extracted_items: AIScanExtractedItem[];
  unmatched_count: number;
  source: AISource;
  notice?: string;
}

export type LifeRitualCategory =
  | 'sanskar'
  | 'newar_buddhist'
  | 'daily_sagun'
  | 'home_business'
  | 'deity'
  | 'ancestor'
  | 'planetary'
  | 'havan_yagya';

export interface LifeRitualSummary {
  id: number;
  slug: string;
  name_en: string;
  name_ne: string;
  category: LifeRitualCategory;
  category_label_en: string;
  category_label_ne: string;
  tradition: FestivalTradition;
  tradition_label_en: string;
  tradition_label_ne: string;
  timing_note_en: string;
  timing_note_ne: string;
  needs_pandit: boolean;
  is_featured: boolean;
}

export interface LifeRitualStep {
  id: number;
  ritual: number;
  order: number;
  title_en: string;
  title_ne: string;
  description_en: string;
  description_ne: string;
}

export interface LifeRitualItem {
  id: number;
  ritual: number;
  name_en: string;
  name_ne: string;
  quantity: string;
  is_essential: boolean;
  product: number | null;
  product_name: string | null;
  product_name_ne: string | null;
  product_price: string | null;
  shop_name: string | null;
}

export interface LifeRitualDetail extends LifeRitualSummary {
  description_en: string;
  description_ne: string;
  significance_en: string;
  significance_ne: string;
  steps: LifeRitualStep[];
  items: LifeRitualItem[];
  created_at: string;
  updated_at: string;
}

export interface LifeRitualChecklistResponse {
  essential: LifeRitualItem[];
  optional: LifeRitualItem[];
}

export interface LifeRitualQueryParams {
  category?: LifeRitualCategory | string;
  tradition?: FestivalTradition | string;
  needs_pandit?: boolean;
  search?: string;
}

export interface PasswordResetRequestPayload {
  email: string;
}

export interface PasswordResetChallenge {
  detail: string;
  challenge_id: string;
  expires_at: string;
  resend_after: string;
}

export interface PasswordResetConfirmPayload {
  email: string;
  challenge_id: string;
  otp: string;
  new_password: string;
  new_password2: string;
}

export interface PanditSpecialty {
  id: number;
  slug: string;
  name_en: string;
  name_ne: string;
  category: string;
  tradition: string;
}

export interface PanditFestivalRef {
  id: number;
  slug: string;
  name_en: string;
  name_ne: string;
  tradition: string;
  date_start: string;
}

export interface PanditReview {
  id: number;
  booking: number;
  customer: number;
  customer_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface PanditSummary {
  id: number;
  display_name: string;
  display_name_ne: string;
  tradition: string;
  city: string;
  address: string;
  service_areas: string[];
  latitude: string | null;
  longitude: string | null;
  phone: string;
  years_experience: number;
  qualification: string;
  languages: string[];
  bio_en: string;
  bio_ne: string;
  specialties: PanditSpecialty[];
  consultation_fee: string;
  ceremony_base_fee: string;
  is_verified: boolean;
  is_available: boolean;
  average_rating: string;
  total_reviews: number;
  distance_km: number | null;
  match_reason: string;
}

export interface PanditDetail extends PanditSummary {
  reviews: PanditReview[];
  created_at: string;
  updated_at: string;
}

export interface PanditEarningsSummary {
  total_bookings: number;
  pending_bookings: number;
  confirmed_bookings: number;
  completed_bookings: number;
  legacy_completed_bookings: number;
  agreed_service_fees: string;
  completed_booking_value: string;
  estimated_platform_commission: string;
  estimated_pandit_entitlement: string;
  verified_collections: null;
  actual_payouts: null;
}

export interface PanditMyProfile extends PanditDetail {
  earnings_summary: PanditEarningsSummary;
}

export type PanditBookingType = 'consultation' | 'ceremony';
export type PanditServiceMode = 'home_visit' | 'online';
export type PanditTimeSlot = 'morning' | 'midday' | 'evening';
export type PanditBookingStatus =
  | 'requested'
  | 'consulted'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'declined';

export type PanditBookingLifecycle =
  | PanditBookingStatus
  | 'accepted'
  | 'expired'
  | 'awaiting_acknowledgement';

export type PanditBookingAction =
  | 'propose'
  | 'confirm'
  | 'complete'
  | 'acknowledge'
  | 'cancel'
  | 'decline';

export interface BookingMessage {
  id: number;
  booking: number;
  sender: number;
  sender_name: string;
  sender_role: UserRole | string;
  message: string;
  created_at: string;
}

export interface PanditBookingSummary {
  id: number;
  booking_code: string;
  status: PanditBookingStatus;
  lifecycle_state: PanditBookingLifecycle;
  allowed_actions: PanditBookingAction[];
  review_required: boolean;
  financial_status: 'unavailable' | 'unverified_legacy';
  scheduled_start_at: string | null;
  scheduled_end_at: string | null;
  accepted_at: string | null;
  hold_expires_at: string | null;
  customer_confirmed_at: string | null;
  service_declared_at: string | null;
  booking_type: PanditBookingType;
  service_mode: PanditServiceMode;
  preferred_date_ad: string;
  preferred_date_bs: string;
  time_slot: PanditTimeSlot;
  confirmed_date_ad: string | null;
  confirmed_sait_note: string;
  city: string;
  address: string;
  customer_phone: string;
  custom_ritual_name: string;
  notes: string;
  quoted_fee: string | null;
  agreed_service_fee: string | null;
  estimated_platform_commission: string | null;
  estimated_pandit_entitlement: string | null;
  verified_collections: null;
  actual_payouts: null;
  has_review: boolean;
  pandit: number;
  pandit_summary: {
    id: number;
    display_name: string;
    display_name_ne: string;
    tradition: string;
    city: string;
    phone: string;
    qualification: string;
    average_rating: string;
    total_reviews: number;
    is_verified: boolean;
  };
  customer: number;
  customer_summary: {
    id: number;
    username: string;
    full_name: string;
    phone_number: string;
    city: string;
  };
  life_ritual: number | null;
  life_ritual_summary: PanditSpecialty | null;
  festival: number | null;
  festival_summary: PanditFestivalRef | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface PanditBookingDetail extends PanditBookingSummary {
  can_rebook?: boolean;
  messages: BookingMessage[];
  review: PanditReview | null;
}

export interface PanditQueryParams {
  city?: string;
  tradition?: string;
  ritual_id?: number | string;
  search?: string;
  available?: boolean;
  lat?: number;
  lng?: number;
}

export interface PanditRecommendedParams {
  ritual_id?: number | string;
  city?: string;
  tradition?: string;
  lat?: number;
  lng?: number;
}

export interface PanditBookingCreatePayload {
  pandit: number;
  life_ritual?: number | null;
  festival?: number | null;
  custom_ritual_name?: string;
  booking_type: PanditBookingType;
  service_mode: PanditServiceMode;
  preferred_date_ad: string;
  preferred_date_bs?: string;
  start_time: string;
  end_time: string;
  city?: string;
  address?: string;
  customer_phone?: string;
  notes?: string;
}

export interface PanditProposePayload {
  confirmed_sait_note?: string;
  quoted_fee?: string;
  message?: string;
}

export interface PanditReviewPayload {
  rating: number;
  comment?: string;
}

export interface PanditMyProfileUpdatePayload {
  is_available?: boolean;
  consultation_fee?: string;
  ceremony_base_fee?: string;
  phone?: string;
  address?: string;
  bio_en?: string;
  bio_ne?: string;
}

// =============================================================================
// TRACKED CELEBRATIONS & AI SMART QUANTITY PACKAGE PLANNER
// =============================================================================

export type SpaceSize = 'puja_room' | 'full_home' | 'courtyard';
export type CelebrationTier = 'essential' | 'standard' | 'grand';
export type ScalingType = 'fixed_sacred' | 'decor_lighting' | 'consumable_food';

export interface SmartPackageItem {
  product_id: number;
  name: string;
  name_ne: string;
  image_url?: string;
  shop_name?: string;
  shop_city?: string;
  unit?: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  scaling_type: ScalingType;
  reason_en: string;
  reason_ne: string;
}

export interface SmartPackageTier {
  tier: CelebrationTier;
  recommended: boolean;
  title_en: string;
  title_ne: string;
  summary_en: string;
  summary_ne: string;
  total_amount: number;
  within_budget: boolean | null;
  item_count: number;
  total_units: number;
  items: SmartPackageItem[];
}

export interface CelebrationPackagesPayload {
  festival_id?: number;
  festival_slug?: string;
  life_ritual_id?: number;
  life_ritual_slug?: string;
  guest_count?: number;
  space_size?: SpaceSize;
  city?: string;
  budget_npr?: number | null;
  language?: 'en' | 'ne';
}

export interface CelebrationPackagesResponse {
  event: {
    type: 'festival' | 'life_ritual' | 'custom';
    id: number | null;
    slug: string | null;
    name_en: string;
    name_ne: string;
    date_ad?: string;
    date_bs?: DateBS;
    needs_pandit?: boolean;
  };
  inputs: {
    guest_count: number;
    space_size: SpaceSize;
    city: string;
    budget_npr: number | null;
    language: 'en' | 'ne';
  };
  packages: SmartPackageTier[];
  ai_advice: {
    en: string;
    ne: string;
    source: 'groq' | 'local_fallback' | string;
  };
}

export type MilestoneStatus = 'completed' | 'due_now' | 'upcoming' | 'overdue';

export type PreparationKey = 'plan_scale' | 'book_pandit' | 'order_package' | 'final_fresh_check';
export type BookingEvidence = PanditBookingLifecycle | 'review_required' | 'unavailable';
export type SuppliesState = 'ready' | 'pending' | 'not_required';

export interface CelebrationMilestone {
  key: PreparationKey;
  applicable: boolean;
  urgency: Exclude<MilestoneStatus, 'completed'> | null;
  source: 'saved_plan' | 'manual' | 'booking' | null;
  review_required: boolean;
  review_reason: 'legacy_purchase_unverified' | 'legacy_booking_unverified' | 'scope_changed' | 'booking_needs_review' | null;
  title_en: string;
  title_ne: string;
  description_en: string;
  description_ne: string;
  due_days_before: number;
  completed: boolean;
  status: MilestoneStatus;
}

export interface TrackedCelebration {
  id: number;
  festival: number | null;
  festival_slug: string | null;
  festival_name_en: string | null;
  festival_name_ne: string | null;
  life_ritual: number | null;
  life_ritual_slug: string | null;
  life_ritual_name_en: string | null;
  life_ritual_name_ne: string | null;
  custom_title: string;
  title_en: string;
  title_ne: string;
  target_date_ad: string;
  target_date_bs: string;
  days_remaining: number;
  is_today: boolean;
  is_past: boolean;
  guest_count: number;
  space_size: SpaceSize;
  tier: CelebrationTier;
  city: string;
  budget_npr: string | null;
  planned_items: SmartPackageItem[];
  planned_total_amount: string;
  is_package_ordered: boolean;
  pandit_booking_id: number | null;
  priest_arranged: boolean;
  final_check_done: boolean;
  notes: string;
  readiness_percent: number;
  applicable_steps: number;
  completed_steps: number;
  readiness_version: number;
  ceremony_lead_not_required: boolean;
  ceremony_booking_id: number | null;
  ceremony_booking_state: BookingEvidence | null;
  supplies_state: SuppliesState | 'review_required';
  milestones: CelebrationMilestone[];
  created_at: string;
  updated_at: string;
}

export interface TrackedCelebrationPayload {
  festival?: number | null;
  life_ritual?: number | null;
  custom_title?: string;
  target_date_ad?: string;
  target_date_bs?: string;
  guest_count?: number;
  space_size?: SpaceSize;
  tier?: CelebrationTier;
  city?: string;
  budget_npr?: number | string | null;
  planned_items?: SmartPackageItem[];
  ceremony_lead_not_required?: boolean;
  ceremony_booking_id?: number | null;
  supplies_state?: SuppliesState;
  priest_arranged?: boolean;
  final_check_done?: boolean;
  notes?: string;
}

export interface PackageReviewLine {
  product_id: number;
  requested_quantity: number;
  previous_quantity: number;
  covered_quantity: number;
  added_quantity: number;
  available: boolean;
  name?: string;
  name_ne?: string;
  shop_id?: number;
  merchant_reference?: string;
  shop_name?: string;
  shop_city?: string;
}

export interface PackageReview {
  tracked_celebration_id: number;
  readiness_version: number;
  cart_revision: string;
  review_proof: string;
  expires_at: string;
  lines: PackageReviewLine[];
}

export interface PackageImportLine {
  shop_id?: number;
  merchant_reference?: string;
  shop_name?: string;
  shop_city?: string;
  product_id: number;
  name: string;
  requested_quantity: number;
  previous_quantity: number;
  added_quantity: number;
  covered_quantity: number;
  shortfall_quantity: number;
  reason: 'missing' | 'unavailable' | 'out_of_stock' | 'stock_capped' | 'already_sufficient' | 'added';
}

export interface AddTrackedPackageToCartResponse {
  lines: PackageImportLine[];
  total_units_requested: number;
  total_units_shortfall: number;
  outcome: 'none_added' | 'already_sufficient' | 'partial' | 'full';
  tracked_celebration_id: number;
  added_count: number;
  total_units_added: number;
  skipped_items: Array<{
    product_id: number;
    name: string;
    reason: string;
  }>;
  cart: CartResponse;
}
