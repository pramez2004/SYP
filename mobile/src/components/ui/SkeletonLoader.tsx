import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  DimensionValue,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import {
  BORDER_RADIUS,
  MOTION,
  OPACITY,
  SPACING,
  ThemeColors,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from './useReducedMotion';

export interface SkeletonLoaderProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function SkeletonLoader({
  width = '100%',
  height = SPACING.md,
  borderRadius = BORDER_RADIUS.sm,
  style,
  testID,
}: SkeletonLoaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReducedMotion();
  const pulseAnim = useRef(new Animated.Value(OPACITY.skeletonMin)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(OPACITY.skeletonReduced);
      return;
    }

    const halfCycle = MOTION.skeletonDurationMs / 2;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: OPACITY.skeletonMax,
          duration: halfCycle,
          easing: MOTION.linear,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: OPACITY.skeletonMin,
          duration: halfCycle,
          easing: MOTION.linear,
          useNativeDriver: true,
        }),
      ]),
    );

    loop.start();
    return () => {
      loop.stop();
    };
  }, [pulseAnim, reduceMotion]);

  return (
    <Animated.View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.block,
        {
          width,
          height,
          borderRadius,
          opacity: pulseAnim,
        },
        style,
      ]}
    />
  );
}

export interface SkeletonCardProps {
  style?: StyleProp<ViewStyle>;
}

/**
 * Convenience preset skeleton block matching a festival list card shape.
 */
export function SkeletonCard({ style }: SkeletonCardProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View
      style={[styles.card, style]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <SkeletonLoader
        width={SPACING.xxl}
        height={SPACING.xxl}
        borderRadius={BORDER_RADIUS.md}
      />
      <View style={styles.cardLines}>
        <SkeletonLoader width="70%" height={SPACING.md} />
        <SkeletonLoader
          width="50%"
          height={SPACING.sm + SPACING.xs}
          style={styles.lineGap}
        />
        <SkeletonLoader
          width="35%"
          height={SPACING.sm + SPACING.xs}
          style={styles.lineGap}
        />
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    block: {
      backgroundColor: colors.divider,
    },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      gap: SPACING.md,
    },
    cardLines: {
      flex: 1,
    },
    lineGap: {
      marginTop: SPACING.sm,
    },
  });
}
