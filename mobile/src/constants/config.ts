/**
 * API Configuration for Chaad Baad (चाडबाड)
 *
 * Set EXPO_PUBLIC_API_URL in mobile/.env:
 * - iOS Simulator: http://localhost:8000
 * - Android Emulator: http://10.0.2.2:8000
 * - Real Phone (Expo Go on same WiFi): http://<my-Mac-LAN-IP>:8000
 */
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000'
).replace(/\/+$/, '');

export const API_ENDPOINTS = {
  // Auth (Sprint 1)
  TOKEN: '/api/token/',
  TOKEN_REFRESH: '/api/token/refresh/',
  REGISTER: '/api/auth/register/',
  PROFILE: '/api/auth/profile/',
  LOGOUT: '/api/auth/logout/',
  CHANGE_PASSWORD: '/api/auth/change-password/',
  PASSWORD_RESET: '/api/auth/password-reset/',
  PASSWORD_RESET_CONFIRM: '/api/auth/password-reset/confirm/',

  // Festivals (Sprint 2)
  FESTIVALS: '/api/festivals/',
  FESTIVALS_UPCOMING: '/api/festivals/upcoming/',
  FESTIVALS_TODAY: '/api/festivals/today/',
  FESTIVALS_CALENDAR: '/api/festivals/calendar/',
  festivalDetail: (slug: string) => `/api/festivals/${slug}/`,
  festivalRituals: (slug: string) => `/api/festivals/${slug}/rituals/`,
  festivalChecklist: (slug: string) => `/api/festivals/${slug}/checklist/`,
  TRACKED_CELEBRATIONS: '/api/festivals/tracked/',
  trackedCelebrationDetail: (id: number) => `/api/festivals/tracked/${id}/`,
  trackedPackageReview: (id: number) => `/api/festivals/tracked/${id}/package-review/`,
  trackedPackageImport: (id: number) => `/api/festivals/tracked/${id}/import-reviewed-package/`,
  stopTracking: (id: number) => `/api/festivals/tracked/${id}/stop-tracking/`,

  // Traditional Life Rituals (Occasion-Based)
  RITUALS: '/api/rituals/',
  ritualDetail: (slug: string) => `/api/rituals/${slug}/`,
  ritualChecklist: (slug: string) => `/api/rituals/${slug}/checklist/`,

  // Marketplace (Sprint 3)
  MARKETPLACE_CATEGORIES: '/api/marketplace/categories/',
  MARKETPLACE_SHOPS: '/api/marketplace/shops/',
  marketplaceShopDetail: (id: number) => `/api/marketplace/shops/${id}/`,
  MARKETPLACE_MY_SHOP: '/api/marketplace/shops/my-shop/',
  MARKETPLACE_MY_SHOPS: '/api/marketplace/shops/my-shops/',
  MARKETPLACE_PRODUCTS: '/api/marketplace/products/',
  marketplaceProductDetail: (id: number) => `/api/marketplace/products/${id}/`,
  MARKETPLACE_MY_PRODUCTS: '/api/marketplace/products/my-products/',

  // Orders & Cart (Sprint 4)
  ORDERS_CART: '/api/orders/cart/',
  orderCartItem: (id: number) => `/api/orders/cart/${id}/`,
  ORDERS_CART_CLEAR: '/api/orders/cart/clear/',
  ORDERS_CART_CHECKOUT: '/api/orders/cart/checkout/',
  checkoutIntent: (key: string) => `/api/orders/checkout-intents/${encodeURIComponent(key)}/`,
  ORDERS: '/api/orders/',
  ORDERS_SELLER: '/api/orders/seller-orders/',
  orderDetail: (id: number) => `/api/orders/${id}/`,
  orderUpdateStatus: (id: number) => `/api/orders/${id}/update_status/`,
  orderCancel: (id: number) => `/api/orders/${id}/cancel/`,
  paymentVerify: (transactionUuid: string) =>
    `/api/orders/payments/${transactionUuid}/verify/`,
  paymentResume: (transactionUuid: string) =>
    `/api/orders/payments/${transactionUuid}/resume/`,
  paymentCancel: (transactionUuid: string) =>
    `/api/orders/payments/${transactionUuid}/cancel/`,
  DELIVERY_PARTNERS: '/api/orders/delivery-partners/',
  orderAssignRider: (id: number) => `/api/orders/${id}/assign-rider/`,
  orderTracking: (id: number) => `/api/orders/${id}/tracking/`,
  RIDER_PROFILE: '/api/orders/rider/profile/',
  RIDER_AVAILABILITY: '/api/orders/rider/availability/',
  RIDER_DELIVERIES: '/api/orders/rider/deliveries/',
  orderRiderPickup: (id: number) => `/api/orders/${id}/rider-pickup/`,
  orderRiderLocation: (id: number) => `/api/orders/${id}/rider-location/`,
  orderRiderGps: (id: number) => `/api/orders/${id}/rider-gps/`,
  orderRiderDeliver: (id: number) => `/api/orders/${id}/rider-deliver/`,

  // Admin & Moderation (Sprint 5 + Sprint 1 Users)
  AUTH_USERS: '/api/auth/users/',
  authUserDetail: (id: number) => `/api/auth/users/${id}/`,
  MARKETPLACE_SHOPS_ADMIN: '/api/marketplace/shops/admin-list/',
  marketplaceShopVerify: (id: number) => `/api/marketplace/shops/${id}/verify/`,
  ORDERS_ADMIN_SUMMARY: '/api/orders/admin-summary/',

  // AI Suite (Chaad Baad Saathi)
  AI_CHAT: '/api/ai/chat/',
  AI_CELEBRATION_PACKAGES: '/api/ai/celebration-packages/',
  AI_SELLER_HELPER: '/api/ai/seller-helper/',
  AI_RECOMMENDATIONS: '/api/ai/recommendations/',
  AI_SEARCH: '/api/ai/search/',
  AI_SELLER_DEMAND: '/api/ai/seller-demand/',
  AI_SCAN_LIST: '/api/ai/scan-list/',

  // Pandits & Mediated Bookings
  PANDITS: '/api/pandits/',
  PANDITS_RECOMMENDED: '/api/pandits/recommended/',
  PANDITS_MY_PROFILE: '/api/pandits/my-profile/',
  panditDetail: (id: number) => `/api/pandits/${id}/`,
  PANDIT_BOOKINGS: '/api/pandits/bookings/',
  panditBookingDetail: (id: number) => `/api/pandits/bookings/${id}/`,
  panditBookingMessages: (id: number) => `/api/pandits/bookings/${id}/messages/`,
  panditBookingPropose: (id: number) => `/api/pandits/bookings/${id}/propose/`,
  panditBookingConfirm: (id: number) => `/api/pandits/bookings/${id}/confirm/`,
  panditBookingAcknowledge: (id: number) => `/api/pandits/bookings/${id}/acknowledge/`,
  panditBookingComplete: (id: number) => `/api/pandits/bookings/${id}/complete/`,
  panditBookingCancel: (id: number) => `/api/pandits/bookings/${id}/cancel/`,
  panditBookingDecline: (id: number) => `/api/pandits/bookings/${id}/decline/`,
  panditBookingReview: (id: number) => `/api/pandits/bookings/${id}/review/`,
};

export const APP_CONFIG = {
  APP_NAME: 'Chaad Baad',
  APP_NAME_NE: 'चाडबाड',
  DEFAULT_LANGUAGE: 'ne' as const,
  SUPPORTED_CITIES: ['Damak', 'Birtamod', 'Itahari'],
};
