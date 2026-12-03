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
  city: string;
  logo: string | null;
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
  is_verified: boolean;
  is_active: boolean;
  rating: string;
  total_reviews: number;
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
  description_en: string;
  description_ne: string;
  price: string;
  discount_price: string | null;
  effective_price: string;
  unit: string;
  image: string | null;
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
  description_en?: string;
  description_ne?: string;
  price: string;
  discount_price?: string | null;
  unit?: string;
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

export interface OrderSummary {
  id: number;
  status: OrderStatus;
  shop_name: string;
  total: string;
  item_count: number;
  payment_method: string;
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
}

export interface OrderDetail {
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
  payment_method: string;
  is_paid: boolean;
  customer_note: string;
  items: OrderItem[];
  placed_at: string;
  confirmed_at: string | null;
  delivered_at: string | null;
}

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
  customer_note?: string;
}

export interface CheckoutResponse {
  message: string;
  orders: OrderSummary[];
}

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
  role: 'customer' | 'seller' | 'admin';
  is_active: boolean;
  date_joined: string;
}

export interface AdminUserUpdatePayload {
  is_active?: boolean;
  role?: 'customer' | 'seller' | 'admin';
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
}
