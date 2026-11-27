import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { COLORS, SPACING, FONT_SIZES, BORDER_RADIUS, SHADOWS } from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { getFestivalDetail } from '../services/festivalService';
import { FestivalDetail } from '../types/api';

export default function FestivalDetailScreen({ route }: any) {
  const { slug } = route.params;
  const { t, language } = useLanguage();

  const [festival, setFestival] = useState<FestivalDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDetail();
  }, [slug]);

  const loadDetail = async () => {
    try {
      const data = await getFestivalDetail(slug);
      setFestival(data);
    } catch (e) {
      // Error handling refined in C2
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!festival) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>{t.common.error}</Text>
      </View>
    );
  }

  const name = language === 'ne' ? festival.name_ne : festival.name_en;
  const description = language === 'ne' ? festival.description_ne : festival.description_en;
  const significance = language === 'ne' ? festival.significance_ne : festival.significance_en;
  const bsDate = language === 'ne' ? festival.date_bs.ne : festival.date_bs.en;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Banner / Title Header */}
      <View style={styles.headerCard}>
        <Text style={styles.festivalName}>{name}</Text>
        <Text style={styles.nepaliDate}>
          📅 {bsDate} ({festival.date_ad})
        </Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>

      {/* Significance Section */}
      {significance ? (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>📖 {t.festivals.significance}</Text>
          <Text style={styles.sectionBody}>{significance}</Text>
        </View>
      ) : null}

      {/* Ritual Steps */}
      {festival.ritual_steps && festival.ritual_steps.length > 0 ? (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>🙏 {t.festivals.rituals}</Text>
          {festival.ritual_steps.map((step) => {
            const stepTitle = language === 'ne' ? step.title_ne : step.title_en;
            const stepDesc = language === 'ne' ? step.description_ne : step.description_en;
            return (
              <View key={step.id} style={styles.stepItem}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepBadgeText}>{step.order}</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>{stepTitle}</Text>
                  {stepDesc ? <Text style={styles.stepDesc}>{stepDesc}</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Puja Checklist */}
      {festival.puja_items && festival.puja_items.length > 0 ? (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>🪔 {t.festivals.checklist}</Text>
          {festival.puja_items.map((item) => {
            const itemName = language === 'ne' ? item.name_ne : item.name_en;

            return (
              <View key={item.id} style={styles.checklistItem}>
                <View style={styles.checkItemInfo}>
                  <View style={styles.checkItemHeader}>
                    <Text style={styles.checkItemName}>{itemName}</Text>
                    {item.is_essential ? (
                      <View style={styles.essentialChip}>
                        <Text style={styles.essentialText}>{t.festivals.essential}</Text>
                      </View>
                    ) : null}
                  </View>
                  {item.quantity ? (
                    <Text style={styles.checkItemQty}>{t.festivals.quantity}: {item.quantity}</Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  errorText: {
    color: COLORS.error,
    fontSize: FONT_SIZES.bodyLarge,
  },
  headerCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  festivalName: {
    fontSize: FONT_SIZES.heading,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  nepaliDate: {
    fontSize: FONT_SIZES.body,
    color: COLORS.secondary,
    fontWeight: '600',
    marginTop: SPACING.xs,
  },
  description: {
    fontSize: FONT_SIZES.bodyLarge,
    color: COLORS.textPrimary,
    marginTop: SPACING.sm,
    lineHeight: 22,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.subtitle,
    fontWeight: 'bold',
    color: COLORS.secondary,
    marginBottom: SPACING.md,
  },
  sectionBody: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textSecondary,
    lineHeight: 22,
  },
  stepItem: {
    flexDirection: 'row',
    marginBottom: SPACING.md,
    alignItems: 'flex-start',
  },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
    marginTop: 2,
  },
  stepBadgeText: {
    color: COLORS.textOnPrimary,
    fontWeight: 'bold',
    fontSize: FONT_SIZES.caption,
  },
  stepContent: {
    flex: 1,
  },
  stepTitle: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
  },
  stepDesc: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 20,
  },
  checklistItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  checkItemInfo: {
    flex: 1,
    marginRight: SPACING.sm,
  },
  checkItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  checkItemName: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  essentialChip: {
    backgroundColor: '#FFF0ED',
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.sm,
  },
  essentialText: {
    fontSize: 10,
    color: COLORS.primary,
    fontWeight: '700',
  },
  checkItemQty: {
    fontSize: FONT_SIZES.caption,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  productPriceText: {
    fontSize: FONT_SIZES.body,
    color: COLORS.secondary,
    fontWeight: 'bold',
    marginTop: 2,
  },
  addToCartBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
  },
  addedBtn: {
    backgroundColor: COLORS.success,
  },
  addToCartBtnText: {
    color: COLORS.textOnPrimary,
    fontSize: FONT_SIZES.caption,
    fontWeight: 'bold',
  },
});
