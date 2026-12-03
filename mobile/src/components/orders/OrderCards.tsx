import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  TYPOGRAPHY,
} from '../../constants/theme';
import { OrderItem, OrderStatus } from '../../types/api';
import { formatCurrencyNPR } from '../../utils/marketplaceUtils';

export const ORDER_PROGRESS_STEPS: OrderStatus[] = [
  'placed',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
];

export const ALL_ORDER_STATUS_FILTERS: (OrderStatus | null)[] = [
  null,
  'placed',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

export function getOrderStatusStyle(status: OrderStatus): {
  bg: string;
  fg: string;
} {
  switch (status) {
    case 'delivered':
      return { bg: COLORS.successLight, fg: COLORS.success };
    case 'cancelled':
      return { bg: COLORS.errorLight, fg: COLORS.errorDark };
    case 'placed':
      return { bg: COLORS.warningLight, fg: COLORS.warning };
    case 'confirmed':
    case 'packed':
    case 'out_for_delivery':
    default:
      return { bg: COLORS.primaryLight, fg: COLORS.primaryDark };
  }
}

export function OrderStatusBadge({
  status,
  label,
}: {
  status: OrderStatus;
  label: string;
}) {
  const palette = getOrderStatusStyle(status);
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

export function OrderProgressTracker({
  currentStatus,
  statusLabels,
}: {
  currentStatus: OrderStatus;
  statusLabels: Record<OrderStatus, string>;
}) {
  if (currentStatus === 'cancelled') {
    return (
      <View style={styles.cancelledTrackerBanner}>
        <AppIcon name="alert" size={ICON_SIZES.sm} color={COLORS.errorDark} />
        <Text style={styles.cancelledTrackerText}>
          {statusLabels.cancelled}
        </Text>
      </View>
    );
  }

  const currentIdx = ORDER_PROGRESS_STEPS.indexOf(currentStatus);

  return (
    <View style={styles.trackerWrap}>
      {ORDER_PROGRESS_STEPS.map((step, index) => {
        const completed = index <= currentIdx;
        const isCurrent = index === currentIdx;
        return (
          <View key={step} style={styles.stepPill}>
            <View
              style={[
                styles.stepDot,
                completed ? styles.stepDotCompleted : styles.stepDotPending,
              ]}
            >
              {completed ? (
                <AppIcon
                  name="check"
                  size={ICON_SIZES.xs}
                  color={COLORS.textOnPrimary}
                />
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={[
                styles.stepLabel,
                completed && styles.stepLabelCompleted,
                isCurrent && styles.stepLabelCurrent,
              ]}
            >
              {statusLabels[step]}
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
}: {
  items: OrderItem[];
  currencyPrefix: string;
}) {
  if (!items || items.length === 0) {
    return null;
  }

  return (
    <View style={styles.itemsList}>
      {items.map((item) => (
        <View key={item.id} style={styles.itemLineRow}>
          <Text numberOfLines={2} style={styles.itemLineName}>
            {item.quantity}x {item.product_name}
          </Text>
          <Text style={styles.itemLinePrice}>
            {formatCurrencyNPR(item.line_total, currencyPrefix)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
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
  cancelledTrackerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.errorLight,
    borderRadius: BORDER_RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginTop: SPACING.sm,
  },
  cancelledTrackerText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.errorDark,
  },
  trackerWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: BORDER_WIDTH.hairline,
    borderTopColor: COLORS.divider,
  },
  stepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
  },
  stepDot: {
    width: COMPONENT_SIZES.checkboxSize - SPACING.xs,
    height: COMPONENT_SIZES.checkboxSize - SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotCompleted: {
    backgroundColor: COLORS.success,
  },
  stepDotPending: {
    backgroundColor: COLORS.border,
  },
  stepLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  stepLabelCompleted: {
    color: COLORS.success,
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
    borderTopColor: COLORS.divider,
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
    color: COLORS.textPrimary,
  },
  itemLinePrice: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textSecondary,
    flexShrink: 0,
  },
});
