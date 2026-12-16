import type { UserRole } from '../types/api';

export function canShop(role?: UserRole) {
  return role === 'customer' || role === 'seller' || role === 'delivery' || role === 'pandit';
}
