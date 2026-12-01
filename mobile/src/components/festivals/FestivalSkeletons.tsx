import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BORDER_RADIUS, COMPONENT_SIZES, SPACING } from '../../constants/theme';
import { Card, SkeletonCard, SkeletonLoader } from '../ui';

export function FestivalListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.listWrap}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} style={styles.listCard} />
      ))}
    </View>
  );
}

export function HomeSkeleton() {
  return (
    <View style={styles.homeWrap}>
      <View style={styles.heroSkeletonWrap}>
        <SkeletonLoader
          width="100%"
          height={COMPONENT_SIZES.skeletonHeroHeight}
          borderRadius={BORDER_RADIUS.xl}
        />
      </View>
      <SkeletonLoader
        width="55%"
        height={SPACING.lg}
        style={styles.sectionSkeleton}
      />
      <FestivalListSkeleton count={3} />
    </View>
  );
}

export function FestivalDetailSkeleton() {
  return (
    <View style={styles.detailWrap}>
      <Card variant="default" padding="lg" style={styles.detailCard}>
        <SkeletonLoader width="72%" height={SPACING.lg} />
        <SkeletonLoader
          width="45%"
          height={COMPONENT_SIZES.skeletonLineHeight}
          style={styles.lineGap}
        />
        <SkeletonLoader
          width="38%"
          height={COMPONENT_SIZES.skeletonLineHeight}
          style={styles.smallGap}
        />
        <SkeletonLoader
          width="100%"
          height={SPACING.md}
          style={styles.blockGap}
        />
        <SkeletonLoader
          width="85%"
          height={SPACING.md}
          style={styles.smallGap}
        />
      </Card>

      <Card variant="default" padding="lg" style={styles.detailCard}>
        <SkeletonLoader width="50%" height={SPACING.lg} />
        <SkeletonLoader
          width="100%"
          height={SPACING.md}
          style={styles.lineGap}
        />
        <SkeletonLoader
          width="90%"
          height={SPACING.md}
          style={styles.smallGap}
        />
      </Card>

      <Card variant="default" padding="lg" style={styles.detailCard}>
        <SkeletonLoader width="46%" height={SPACING.lg} />
        <SkeletonLoader
          width="100%"
          height={SPACING.xl}
          style={styles.lineGap}
        />
        <SkeletonLoader
          width="100%"
          height={SPACING.xl}
          style={styles.lineGap}
        />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  listWrap: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
  },
  listCard: {
    marginBottom: 0,
  },
  homeWrap: {
    paddingTop: SPACING.sm,
  },
  heroSkeletonWrap: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  sectionSkeleton: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  detailWrap: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  detailCard: {
    marginBottom: 0,
  },
  lineGap: {
    marginTop: SPACING.md,
  },
  smallGap: {
    marginTop: SPACING.sm,
  },
  blockGap: {
    marginTop: SPACING.lg,
  },
});
