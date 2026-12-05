import React, { ComponentProps } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ICON_SIZES } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';

export type AppIconName =
  | 'check'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-up'
  | 'chevron-down'
  | 'arrow-left'
  | 'alert'
  | 'info'
  | 'home'
  | 'home-filled'
  | 'calendar'
  | 'calendar-filled'
  | 'flame'
  | 'user'
  | 'user-filled'
  | 'storefront'
  | 'shopping'
  | 'shopping-filled'
  | 'shield'
  | 'lock'
  | 'lock-reset'
  | 'pin'
  | 'globe'
  | 'book'
  | 'flag'
  | 'star'
  | 'star-filled'
  | 'hands-pray'
  | 'message'
  | 'video'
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
  | 'orders'
  | 'orders-filled'
  | 'minus'
  | 'truck'
  | 'dashboard'
  | 'users'
  | 'briefcase'
  | 'check-circle'
  | 'sparkle'
  | 'camera'
  | 'image'
  | 'send'
  | 'trending-up'
  | 'auto-fix'
  | 'chat-plus'
  | 'filter'
  | 'palette'
  | 'settings'
  | 'help-circle'
  | 'mail'
  | 'file-document'
  | 'shield-check'
  | 'wallet'
  | 'cash'
  | 'credit-card'
  | 'open-in-new'
  | 'motorbike'
  | 'scooter'
  | 'bicycle'
  | 'van'
  | 'map-marker-path'
  | 'navigation'
  | 'key-variant'
  | 'refresh';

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
  home: 'home-outline',
  'home-filled': 'home',
  calendar: 'calendar-month-outline',
  'calendar-filled': 'calendar-month',
  flame: 'candle',
  user: 'account-outline',
  'user-filled': 'account',
  storefront: 'storefront-outline',
  shopping: 'shopping-outline',
  'shopping-filled': 'shopping',
  shield: 'shield-account-outline',
  lock: 'lock-outline',
  'lock-reset': 'lock-reset',
  pin: 'map-marker-outline',
  globe: 'translate',
  book: 'book-open-variant',
  flag: 'flag-outline',
  star: 'star-outline',
  'star-filled': 'star',
  'hands-pray': 'hands-pray',
  message: 'message-text-outline',
  video: 'video-outline',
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
  orders: 'clipboard-list-outline',
  'orders-filled': 'clipboard-list',
  minus: 'minus',
  truck: 'truck-delivery-outline',
  dashboard: 'view-dashboard-outline',
  users: 'account-group-outline',
  briefcase: 'briefcase-outline',
  'check-circle': 'check-circle',
  sparkle: 'creation',
  camera: 'camera-outline',
  image: 'image-outline',
  send: 'send',
  'trending-up': 'trending-up',
  'auto-fix': 'auto-fix',
  'chat-plus': 'chat-plus-outline',
  filter: 'filter-variant',
  palette: 'palette-outline',
  settings: 'cog-outline',
  'help-circle': 'help-circle-outline',
  mail: 'email-outline',
  'file-document': 'file-document-outline',
  'shield-check': 'shield-check-outline',
  wallet: 'wallet-outline',
  cash: 'cash',
  'credit-card': 'credit-card-outline',
  'open-in-new': 'open-in-new',
  motorbike: 'motorbike',
  scooter: 'scooter',
  bicycle: 'bicycle',
  van: 'van-utility',
  'map-marker-path': 'map-marker-path',
  navigation: 'navigation-variant-outline',
  'key-variant': 'key-variant',
  refresh: 'refresh',
};

/**
 * Shared vector icon wrapper backed by @expo/vector-icons (MaterialCommunityIcons).
 * Keeps consistent sizing, colors, and decorative accessibility hiding across screens.
 */
export function AppIcon({
  name,
  size = ICON_SIZES.md,
  color,
  style,
}: AppIconProps) {
  const { colors } = useTheme();
  return (
    <View
      style={style}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <MaterialCommunityIcons
        name={ICON_MAP[name]}
        size={size}
        color={color ?? colors.textPrimary}
      />
    </View>
  );
}
