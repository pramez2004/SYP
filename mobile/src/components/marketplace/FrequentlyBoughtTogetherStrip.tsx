import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppIcon, Card, SectionHeader } from '../ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Product } from '../../types/api';
import {
  formatCurrencyNPR,
  getLocalizedProductName,
  localizeCity,
} from '../../utils/marketplaceUtils';

interface FrequentlyBoughtTogetherStripProps {
  products: Product[];
  language: string;
  title: string;
  subtitle: string;
  currencyPrefix: string;
  addLabel: string;
  addingProductId: number | null;
  onPressProduct: (productId: number) => void;
  onAddProduct: (product: Product) => Promise<void> | void;
}

export function FrequentlyBoughtTogetherStrip({
  products,
  language,
  title,
  subtitle,
  currencyPrefix,
  addLabel,
  addingProductId,
  onPressProduct,
  onAddProduct,
}: FrequentlyBoughtTogetherStripProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [pressedId, setPressedId] = useState<number | null>(null);

  if (products.length === 0) {
    return null;
  }

  return (
    <Card variant="default" padding="lg" style={styles.container}>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        icon={<AppIcon name="sparkle" size={ICON_SIZES.md} color={colors.secondary} />}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {products.map((item) => {
          const itemName = getLocalizedProductName(item, language);
          const itemPrice = formatCurrencyNPR(
            item.effective_price,
            currencyPrefix,
            language,
          );
          const cityLabel = localizeCity(item.shop_city, language);
          const isAdding = addingProductId === item.id;
          const canAdd = item.is_available && item.stock > 0;

          return (
            <View key={item.id} style={styles.recCard}>
              <Pressable
                onPress={() => onPressProduct(item.id)}
                onPressIn={() => setPressedId(item.id)}
                onPressOut={() => setPressedId(null)}
                accessibilityRole="button"
                accessibilityLabel={`${itemName}, ${itemPrice}, ${item.shop_name}`}
                style={[
                  styles.recBodyPress,
                  pressedId === item.id && styles.pressedFade,
                ]}
              >
                <View style={styles.recHeaderRow}>
                  <View style={styles.recIconPill}>
                    <AppIcon
                      name="package"
                      size={ICON_SIZES.sm}
                      color={colors.secondary}
                    />
                  </View>
                  <Text numberOfLines={1} style={styles.recPrice}>
                    {itemPrice}
                  </Text>
                </View>

                <Text numberOfLines={2} style={styles.recName}>
                  {itemName}
                </Text>

                <Text numberOfLines={1} style={styles.recShop}>
                  {item.shop_name}
                  {cityLabel ? ` · ${cityLabel}` : ''}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => onAddProduct(item)}
                disabled={!canAdd || isAdding}
                accessibilityRole="button"
                accessibilityLabel={`${addLabel}: ${itemName}`}
                style={({ pressed }) => [
                  styles.addButton,
                  (!canAdd || isAdding) && styles.addButtonDisabled,
                  pressed && canAdd && styles.pressedFade,
                ]}
              >
                {isAdding ? (
                  <ActivityIndicator size="small" color={colors.textOnPrimary} />
                ) : (
                  <>
                    <AppIcon
                      name="plus"
                      size={ICON_SIZES.xs}
                      color={colors.textOnPrimary}
                    />
                    <Text numberOfLines={1} style={styles.addButtonText}>
                      {addLabel}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </Card>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      marginBottom: SPACING.md,
    },
    scrollContent: {
      paddingTop: SPACING.xs,
      gap: SPACING.sm,
    },
    recCard: {
      width: 184,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
      padding: SPACING.sm,
      justifyContent: 'space-between',
      gap: SPACING.sm,
      ...SHADOWS.sm,
    },
    recBodyPress: {
      gap: SPACING.xs,
    },
    recHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.xs,
    },
    recIconPill: {
      width: 30,
      height: 30,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    recPrice: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
      flexShrink: 0,
    },
    recName: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      minHeight: 40,
    },
    recShop: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    addButton: {
      minHeight: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
    },
    addButtonDisabled: {
      opacity: OPACITY.disabled,
    },
    addButtonText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textOnPrimary,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
