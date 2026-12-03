import React, { ComponentProps } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, ICON_SIZES } from '../../constants/theme';

export type AppIconName =
  | 'check'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-up'
  | 'chevron-down'
  | 'arrow-left'
  | 'alert'
  | 'info'
  | 'calendar'
  | 'flame'
  | 'user'
  | 'storefront'
  | 'shield'
  | 'lock'
  | 'lock-reset'
  | 'pin'
  | 'globe'
  | 'book'
  | 'flag'
  | 'star'
  | 'logout'
  | 'eye'
  | 'eye-off'
  | 'search'
  | 'close'
  | 'package'
  | 'tag'
  | 'plus'
  | 'edit'
  | 'trash'
  | 'verified'
  | 'phone'
  | 'clock'
  | 'cart'
  | 'receipt'
  | 'minus'
  | 'truck'
  | 'dashboard'
  | 'users';

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

type MaterialIconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const ICON_MAP: Record<AppIconName, MaterialIconName> = {
  check: 'check',
  'chevron-left': 'chevron-left',
  'chevron-right': 'chevron-right',
  'chevron-up': 'chevron-up',
  'chevron-down': 'chevron-down',
  'arrow-left': 'arrow-left',
  alert: 'alert-circle-outline',
  info: 'information-outline',
  calendar: 'calendar-month-outline',
  flame: 'candle',
  user: 'account-outline',
  storefront: 'storefront-outline',
  shield: 'shield-account-outline',
  lock: 'lock-outline',
  'lock-reset': 'lock-reset',
  pin: 'map-marker-outline',
  globe: 'translate',
  book: 'book-open-variant',
  flag: 'flag-outline',
  star: 'star-outline',
  logout: 'logout',
  eye: 'eye-outline',
  'eye-off': 'eye-off-outline',
  search: 'magnify',
  close: 'close',
  package: 'package-variant-closed',
  tag: 'tag-outline',
  plus: 'plus',
  edit: 'pencil-outline',
  trash: 'trash-can-outline',
  verified: 'check-decagram-outline',
  phone: 'phone-outline',
  clock: 'clock-outline',
  cart: 'cart-outline',
  receipt: 'receipt-text-outline',
  minus: 'minus',
  truck: 'truck-delivery-outline',
  dashboard: 'view-dashboard-outline',
  users: 'account-group-outline',
};

/**
 * Shared vector icon wrapper backed by @expo/vector-icons (MaterialCommunityIcons).
 * Keeps consistent sizing, colors, and decorative accessibility hiding across screens.
 */
export function AppIcon({
  name,
  size = ICON_SIZES.md,
  color = COLORS.textPrimary,
  style,
}: AppIconProps) {
  return (
    <View
      style={style}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <MaterialCommunityIcons name={ICON_MAP[name]} size={size} color={color} />
    </View>
  );
}
