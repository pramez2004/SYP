import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon, AppIconName } from '../ui/AppIcon';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import {
  OrderDetail,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../types/api';
import { toNepaliDigits } from '../../utils/bsCalendar';
import { formatCurrencyNPR, localizeCity } from '../../utils/marketplaceUtils';

export const ALL_ORDER_STATUS_FILTERS: (OrderStatus | null)[] = [
  null,
  'placed',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

export function getOrderStatusStyle(
  status: OrderStatus,
  palette: ThemeColors = COLORS,
  isDark = false,
): {
  bg: string;
  fg: string;
} {
  switch (status) {
    case 'delivered':
      return { bg: palette.successLight, fg: palette.success };
    case 'cancelled':
      return { bg: palette.errorLight, fg: palette.errorDark };
    case 'placed':
      return { bg: palette.warningLight, fg: palette.warning };
    case 'confirmed':
    case 'packed':
    case 'out_for_delivery':
    default:
      return {
        bg: palette.primaryLight,
        fg: isDark ? palette.textPrimary : palette.primaryDark,
      };
  }
}

export function OrderStatusBadge({
  status,
  label,
}: {
  status: OrderStatus;
  label: string;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const palette = getOrderStatusStyle(status, colors, isDark);

  return (
    <View style={[styles.statusBadge, { backgroundColor: palette.bg }]}>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.35}
        style={[styles.statusBadgeText, { color: palette.fg }]}
      >
        {label}
      </Text>
    </View>
  );
}

export interface OrderPaymentBadgeLabels {
  cod: string;
  esewa: string;
  khalti: string;
  paid: string;
  pending: string;
  failed: string;
  refunded: string;
  payOnDelivery: string;
}

export function OrderPaymentBadge({
  paymentMethod,
  paymentStatus,
  isPaid,
  labels,
}: {
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  isPaid: boolean;
  labels: OrderPaymentBadgeLabels;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const method: PaymentMethod =
    paymentMethod === 'esewa' || paymentMethod === 'khalti'
      ? paymentMethod
      : 'cod';
  const normalizedStatus: PaymentStatus = isPaid
    ? 'paid'
    : paymentStatus || 'pending';

  const methodLabel =
    method === 'esewa'
      ? labels.esewa
      : method === 'khalti'
        ? labels.khalti
        : labels.cod;

  const statusLabel =
    normalizedStatus === 'paid'
      ? labels.paid
      : normalizedStatus === 'failed'
        ? labels.failed
        : normalizedStatus === 'refunded'
          ? labels.refunded
          : method === 'cod'
            ? labels.payOnDelivery
            : labels.pending;

  let bg: string = colors.surfaceElevated;
  let fg: string = colors.textSecondary;
  let icon: AppIconName = method === 'cod' ? 'cash' : 'info';

  if (normalizedStatus === 'paid') {
    bg = colors.successLight;
    fg = colors.success;
    icon = 'check-circle';
  } else if (normalizedStatus === 'failed') {
    bg = colors.errorLight;
    fg = colors.errorDark;
    icon = 'alert';
  } else if (normalizedStatus === 'pending' && method !== 'cod') {
    bg = colors.warningLight;
    fg = colors.warning;
    icon = 'clock';
  }

  return (
    <View style={[styles.paymentBadge, { backgroundColor: bg }]}>
      <AppIcon name={icon} size={ICON_SIZES.xs} color={fg} />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.35}
        style={[styles.paymentBadgeText, { color: fg }]}
      >
        {methodLabel} · {statusLabel}
      </Text>
    </View>
  );
}

export function OrderProgressTracker({
  order,
  statusLabels,
  labels,
}: {
  order: Pick<OrderDetail, 'status' | 'fulfillment_type' | 'assigned_at' | 'picked_up_at'>;
  statusLabels: Record<OrderStatus, string>;
  labels: {
    riderAssigned: string;
    riderPickupConfirmed: string;
    pickupCompleted: string;
    readyForPickup: string;
    current: string;
    completed: string;
    upcoming: string;
  };
}) {
  const { status, fulfillment_type, assigned_at, picked_up_at } = order;
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  if (status === 'cancelled') {
    return (
      <View style={styles.cancelledTrackerBanner}>
        <AppIcon name="alert" size={ICON_SIZES.sm} color={colors.errorDark} />
        <Text style={styles.cancelledTrackerText}>
          {statusLabels.cancelled}
        </Text>
      </View>
    );
  }

  const isShopPickup = fulfillment_type === 'pickup';
  const delivered = status === 'delivered';
  const outForDelivery = status === 'out_for_delivery';
  const packed = status === 'packed' || outForDelivery || delivered;
  const steps = [
    { key: 'placed', label: statusLabels.placed, reached: true },
    { key: 'confirmed', label: statusLabels.confirmed, reached: status === 'confirmed' || packed },
    { key: 'packed', label: isShopPickup ? labels.readyForPickup : statusLabels.packed, reached: packed },
  ];

  if (!isShopPickup) {
    // Older records can lack assignment or pickup evidence. Omit past steps with no evidence.
    if (assigned_at || (!outForDelivery && !delivered)) {
      steps.push({ key: 'assigned', label: labels.riderAssigned, reached: Boolean(assigned_at) });
    }
    if (picked_up_at || (!outForDelivery && !delivered)) {
      steps.push({ key: 'picked_up', label: labels.riderPickupConfirmed, reached: Boolean(picked_up_at) });
    }
    if (!delivered || picked_up_at) {
      steps.push({ key: 'out_for_delivery', label: statusLabels.out_for_delivery, reached: outForDelivery || delivered });
    }
  }

  steps.push({
    key: 'delivered',
    label: isShopPickup ? labels.pickupCompleted : statusLabels.delivered,
    reached: delivered,
  });
  const currentIdx = steps.map(({ reached }) => reached).lastIndexOf(true);

  return (
    <View style={styles.trackerWrap}>
      {steps.map(({ key, label, reached }, index) => {
        const isCurrent = index === currentIdx;
        const stateLabel = isCurrent ? labels.current : reached ? labels.completed : labels.upcoming;
        return (
          <View key={key} style={styles.stepPill} accessible accessibilityLabel={`${label}, ${stateLabel}`}>
            <View
              style={[
                styles.stepDot,
                reached ? styles.stepDotCompleted : styles.stepDotPending,
              ]}
            >
              {reached ? (
                <AppIcon
                  name="check"
                  size={ICON_SIZES.xs}
                  color={isDark ? colors.textOnSecondary : colors.textOnPrimary}
                />
              ) : null}
            </View>
            <Text
              style={[
                styles.stepLabel,
                reached && styles.stepLabelCompleted,
                isCurrent && styles.stepLabelCurrent,
              ]}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function OrderItemsSummary({
  items,
  currencyPrefix,
  language = 'en',
}: {
  items: OrderItem[];
  currencyPrefix: string;
  language?: string;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  if (!items || items.length === 0) {
    return null;
  }

  return (
    <View style={styles.itemsList}>
      {items.map((item) => {
        const qtyDisplay =
          language === 'ne' ? toNepaliDigits(item.quantity) : String(item.quantity);
        return (
          <View key={item.id} style={styles.itemLineRow}>
            <Text numberOfLines={2} style={styles.itemLineName}>
              {qtyDisplay}x {item.product_name}
            </Text>
            <Text style={styles.itemLinePrice}>
              {formatCurrencyNPR(item.line_total, currencyPrefix, language)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export interface OrderDeliveryDetailsBoxProps {
  order: OrderDetail;
  language?: string;
  recipientLabel: string;
  deliverToLabel: string;
  pickupLabel: string;
  fulfillmentDeliveryLabel: string;
  fulfillmentPickupLabel: string;
  homeLabel: string;
  officeLabel: string;
  noteLabel: string;
}

export function OrderDeliveryDetailsBox({
  order,
  language = 'en',
  recipientLabel,
  deliverToLabel,
  pickupLabel,
  fulfillmentDeliveryLabel,
  fulfillmentPickupLabel,
  homeLabel,
  officeLabel,
  noteLabel,
}: OrderDeliveryDetailsBoxProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const fulfillmentFg = isDark ? colors.textPrimary : colors.primaryDark;

  const isPickup = order.fulfillment_type === 'pickup';
  const recipient = (order.recipient_name || order.customer_name || '').trim();
  const structuredAddress = [order.delivery_area, order.delivery_landmark]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(', ');
  const streetLine = structuredAddress || (order.delivery_address || '').trim();
  const displayCity = localizeCity(order.delivery_city, language);
  const displayProvince = localizeCity(order.delivery_province, language);
  const regionLine = [displayCity, displayProvince]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(', ');
  const fullAddress = [streetLine, regionLine].filter(Boolean).join(', ');
  const addressTypeText = order.address_label === 'office' ? officeLabel : homeLabel;
  const phoneDisplay =
    language === 'ne' ? toNepaliDigits(order.delivery_phone) : order.delivery_phone;

  return (
    <View style={styles.deliveryBox}>
      <View style={styles.deliveryBadgeRow}>
        <View style={styles.fulfillmentChip}>
          <AppIcon
            name={isPickup ? 'storefront' : 'truck'}
            size={ICON_SIZES.xs}
            color={fulfillmentFg}
          />
          <Text style={styles.fulfillmentChipText}>
            {isPickup ? fulfillmentPickupLabel : fulfillmentDeliveryLabel}
          </Text>
        </View>

        {!isPickup ? (
          <View style={styles.addrLabelChip}>
            <AppIcon
              name={order.address_label === 'office' ? 'briefcase' : 'home'}
              size={ICON_SIZES.xs}
              color={colors.statusUpcomingText}
            />
            <Text style={styles.addrLabelChipText}>{addressTypeText}</Text>
          </View>
        ) : null}
      </View>

      {recipient ? (
        <View style={styles.metaRow}>
          <AppIcon name="user" size={ICON_SIZES.xs} color={colors.textSecondary} />
          <Text style={styles.metaText}>
            {recipientLabel}: {recipient}
          </Text>
        </View>
      ) : null}

      <View style={styles.metaRow}>
        <AppIcon
          name={isPickup ? 'storefront' : 'pin'}
          size={ICON_SIZES.xs}
          color={colors.textSecondary}
        />
        <Text style={styles.metaText}>
          {isPickup
            ? `${pickupLabel}: ${order.shop_name} (${displayCity})`
            : `${deliverToLabel}: ${fullAddress}`}
        </Text>
      </View>

      <View style={styles.metaRow}>
        <AppIcon name="phone" size={ICON_SIZES.xs} color={colors.textSecondary} />
        <Text style={styles.metaText}>
          {language === 'ne' ? '+९७७' : '+977'} {phoneDisplay}
        </Text>
      </View>

      {order.customer_note?.trim() ? (
        <View style={styles.metaRow}>
          <AppIcon name="info" size={ICON_SIZES.xs} color={colors.textSecondary} />
          <Text style={styles.metaText}>
            {noteLabel}: {order.customer_note.trim()}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  return StyleSheet.create({
    statusBadge: {
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      flexShrink: 0,
    },
    statusBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    paymentBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      flexShrink: 1,
    },
    paymentBadgeText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    cancelledTrackerBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.errorLight,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      marginTop: SPACING.sm,
    },
    cancelledTrackerText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.errorDark,
    },
    trackerWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginTop: SPACING.sm,
      paddingTop: SPACING.sm,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    stepPill: {
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    stepDot: {
      flexShrink: 0,
      width: COMPONENT_SIZES.checkboxSize - SPACING.xs,
      height: COMPONENT_SIZES.checkboxSize - SPACING.xs,
      borderRadius: BORDER_RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepDotCompleted: {
      backgroundColor: colors.success,
    },
    stepDotPending: {
      backgroundColor: colors.border,
    },
    stepLabel: {
      flexShrink: 1,
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    stepLabelCompleted: {
      color: colors.textPrimary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    stepLabelCurrent: {
      fontWeight: FONT_WEIGHTS.bold,
    },
    itemsList: {
      gap: SPACING.xs,
      marginTop: SPACING.sm,
      paddingTop: SPACING.sm,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    itemLineRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    itemLineName: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textPrimary,
    },
    itemLinePrice: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
      flexShrink: 0,
    },
    deliveryBox: {
      gap: SPACING.xs,
      marginTop: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surfaceElevated,
    },
    deliveryBadgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
      marginBottom: SPACING.xxs,
    },
    fulfillmentChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    fulfillmentChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    addrLabelChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.medallionBg,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xxs,
    },
    addrLabelChipText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.statusUpcomingText,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.xs,
    },
    metaText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
  });
}
