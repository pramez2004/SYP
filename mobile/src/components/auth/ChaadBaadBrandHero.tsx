import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  FONT_WEIGHTS,
  SHADOWS,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from '../ui/useReducedMotion';

const CHAAD_BAAD_LOGO = require('../../../assets/chaadbaad-logo.png');

export interface ChaadBaadBrandHeroProps {
  variant?: 'full' | 'compact';
  subtitle?: string;
}

interface FloatingMoteConfig {
  id: string;
  leftPct: `${number}%`;
  bottomOffset: number;
  size: number;
  duration: number;
  delay: number;
}

const FESTIVE_MOTES: FloatingMoteConfig[] = [
  { id: 'm1', leftPct: '16%', bottomOffset: 16, size: 5, duration: 4200, delay: 0 },
  { id: 'm2', leftPct: '30%', bottomOffset: 8, size: 4, duration: 4800, delay: 900 },
  { id: 'm3', leftPct: '52%', bottomOffset: 4, size: 6, duration: 3900, delay: 450 },
  { id: 'm4', leftPct: '70%', bottomOffset: 12, size: 4, duration: 4600, delay: 1400 },
  { id: 'm5', leftPct: '83%', bottomOffset: 22, size: 5, duration: 5100, delay: 700 },
];

export function ChaadBaadBrandHero({
  variant = 'full',
  subtitle,
}: ChaadBaadBrandHeroProps) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const isFull = variant === 'full';
  const styles = useMemo(
    () => createStyles(colors, isDark, isFull),
    [colors, isDark, isFull],
  );

  const outerSpin = useRef(new Animated.Value(0)).current;
  const innerSpin = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0)).current;
  const moteProgress = useRef(
    FESTIVE_MOTES.map(() => new Animated.Value(0)),
  ).current;

  useEffect(() => {
    if (reduceMotion) {
      outerSpin.setValue(0);
      innerSpin.setValue(0);
      glowPulse.setValue(0.35);
      moteProgress.forEach((m) => m.setValue(0));
      return;
    }

    outerSpin.setValue(0);
    const outerLoop = Animated.loop(
      Animated.timing(outerSpin, {
        toValue: 1,
        duration: 28000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    innerSpin.setValue(0);
    const innerLoop = Animated.loop(
      Animated.timing(innerSpin, {
        toValue: 1,
        duration: 42000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    glowPulse.setValue(0);
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(glowPulse, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    outerLoop.start();
    innerLoop.start();
    pulseLoop.start();

    const moteLoops = isFull
      ? moteProgress.map((animVal, idx) => {
          const cfg = FESTIVE_MOTES[idx];
          animVal.setValue(0);
          const loop = Animated.loop(
            Animated.sequence([
              Animated.delay(cfg.delay),
              Animated.timing(animVal, {
                toValue: 1,
                duration: cfg.duration,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
            ]),
          );
          loop.start();
          return loop;
        })
      : [];

    return () => {
      outerLoop.stop();
      innerLoop.stop();
      pulseLoop.stop();
      moteLoops.forEach((l) => l.stop());
    };
  }, [glowPulse, innerSpin, isFull, moteProgress, outerSpin, reduceMotion]);

  const outerRotate = outerSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const innerRotate = innerSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });
  const glowScale = glowPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1.12],
  });
  const glowOpacity = glowPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.22, 0.48],
  });

  const resolvedSubtitle = subtitle ?? t.app.tagline;

  return (
    <View style={styles.wrapper}>
      <View style={styles.stage} pointerEvents="none">
        {isFull && !reduceMotion
          ? FESTIVE_MOTES.map((mote, idx) => {
              const anim = moteProgress[idx];
              const translateY = anim.interpolate({
                inputRange: [0, 1],
                outputRange: [14, -30],
              });
              const opacity = anim.interpolate({
                inputRange: [0, 0.25, 0.75, 1],
                outputRange: [0, 0.65, 0.45, 0],
              });
              const scale = anim.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0.7, 1.15, 0.8],
              });
              return (
                <Animated.View
                  key={mote.id}
                  style={[
                    styles.moteDot,
                    {
                      left: mote.leftPct,
                      bottom: mote.bottomOffset,
                      width: mote.size,
                      height: mote.size,
                      borderRadius: mote.size / 2,
                      opacity,
                      transform: [{ translateY }, { scale }],
                    },
                  ]}
                />
              );
            })
          : null}

        {/* Breathing Diyo Glow Halo */}
        <Animated.View
          style={[
            styles.breathingHalo,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        />

        {/* Rotating Outer 8-Point Mandala Aura */}
        <Animated.View
          style={[
            styles.outerMandalaWrap,
            { transform: [{ rotate: outerRotate }] },
          ]}
        >
          <View style={styles.mandalaSquareA} />
          <View style={styles.mandalaSquareB} />
        </Animated.View>

        {/* Counter-Rotating Inner Dashed Ring */}
        <Animated.View
          style={[
            styles.innerDashedRing,
            { transform: [{ rotate: innerRotate }] },
          ]}
        />

        {/* Framed Himalayan Diyo Emblem */}
        <View style={styles.logoFrame}>
          <Image
            source={CHAAD_BAAD_LOGO}
            resizeMode="cover"
            accessibilityLabel={t.app.logoAlt}
            style={styles.logoImage}
          />
        </View>
      </View>

      {/* Bilingual Brand Lockup */}
      <View style={styles.lockupWrap}>
        <View style={styles.titleLockupRow}>
          <Text style={styles.brandEnglish}>{t.app.brandEnglish}</Text>
          <View style={styles.brandNepaliPill}>
            <Text maxFontSizeMultiplier={1.25} style={styles.brandNepaliText}>
              {t.app.brandNepali}
            </Text>
          </View>
        </View>

        {resolvedSubtitle ? (
          <Text style={styles.tagline}>{resolvedSubtitle}</Text>
        ) : null}
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean, isFull: boolean) {
  const stageSize = isFull ? 152 : 106;
  const haloSize = isFull ? 116 : 82;
  const mandalaSize = isFull ? 132 : 92;
  const mandalaRadius = isFull ? 28 : 20;
  const innerRingSize = isFull ? 112 : 78;
  const emblemSize = isFull ? 88 : 64;
  const emblemRadius = isFull ? 24 : 18;

  return StyleSheet.create({
    wrapper: {
      alignItems: 'center',
      marginBottom: isFull ? SPACING.lg : SPACING.md,
    },
    stage: {
      width: stageSize,
      height: stageSize,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    moteDot: {
      position: 'absolute',
      backgroundColor: colors.secondary,
    },
    breathingHalo: {
      position: 'absolute',
      width: haloSize,
      height: haloSize,
      borderRadius: haloSize / 2,
      backgroundColor: colors.medallionRing,
    },
    outerMandalaWrap: {
      position: 'absolute',
      width: mandalaSize,
      height: mandalaSize,
      alignItems: 'center',
      justifyContent: 'center',
    },
    mandalaSquareA: {
      position: 'absolute',
      width: mandalaSize - 10,
      height: mandalaSize - 10,
      borderRadius: mandalaRadius,
      borderWidth: 1.5,
      borderColor: colors.medallionRing,
      opacity: isDark ? 0.36 : 0.32,
    },
    mandalaSquareB: {
      position: 'absolute',
      width: mandalaSize - 10,
      height: mandalaSize - 10,
      borderRadius: mandalaRadius,
      borderWidth: 1.5,
      borderColor: colors.secondary,
      opacity: isDark ? 0.3 : 0.25,
      transform: [{ rotate: '45deg' }],
    },
    innerDashedRing: {
      position: 'absolute',
      width: innerRingSize,
      height: innerRingSize,
      borderRadius: innerRingSize / 2,
      borderWidth: 1.25,
      borderStyle: 'dashed',
      borderColor: colors.medallionRing,
      opacity: isDark ? 0.55 : 0.45,
    },
    logoFrame: {
      width: emblemSize,
      height: emblemSize,
      borderRadius: emblemRadius,
      borderWidth: 1.5,
      borderColor: colors.medallionRing,
      backgroundColor: colors.primaryDark,
      overflow: 'hidden',
      ...SHADOWS.lg,
    },
    logoImage: {
      width: '100%',
      height: '100%',
    },
    lockupWrap: {
      alignItems: 'center',
      marginTop: isFull ? SPACING.xs : SPACING.xxs,
    },
    titleLockupRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    brandEnglish: {
      ...(isFull ? TYPOGRAPHY.heading : TYPOGRAPHY.title),
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.textPrimary : colors.primary,
      textAlign: 'center',
    },
    brandNepaliPill: {
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
    },
    brandNepaliText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: isDark ? colors.accent : colors.secondary,
    },
    tagline: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
      textAlign: 'center',
    },
  });
}
