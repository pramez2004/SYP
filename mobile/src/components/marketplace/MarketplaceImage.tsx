import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageStyle,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { AppIcon, AppIconName } from '../ui/AppIcon';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  ICON_SIZES,
  ThemeColors,
} from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { resolveMediaUri } from '../../utils/marketplaceUtils';

export interface MarketplaceImageProps {
  uri?: string | null;
  fallbackUri?: string | null;
  categoryName?: string | null;
  fallbackIcon?: AppIconName;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
}

function inferCategoryIcon(
  categoryName?: string | null,
  explicit?: AppIconName,
): AppIconName {
  if (explicit) {
    return explicit;
  }
  const lower = (categoryName || '').toLowerCase();
  if (
    lower.includes('diyo') ||
    lower.includes('diya') ||
    lower.includes('lamp') ||
    lower.includes('incense') ||
    lower.includes('dhoop') ||
    lower.includes('agarbatti')
  ) {
    return 'flame';
  }
  if (
    lower.includes('flower') ||
    lower.includes('garland') ||
    lower.includes('festival') ||
    lower.includes('kit') ||
    lower.includes('ritual')
  ) {
    return 'sparkle';
  }
  if (lower.includes('shop') || lower.includes('store')) {
    return 'storefront';
  }
  return 'package';
}

export function MarketplaceImage({
  uri,
  fallbackUri,
  categoryName,
  fallbackIcon,
  iconSize = ICON_SIZES.lg,
  style,
  imageStyle,
  accessibilityLabel,
}: MarketplaceImageProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const finalUri = resolveMediaUri(uri) || resolveMediaUri(fallbackUri);
  const [loading, setLoading] = useState(Boolean(finalUri));
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
    setLoading(Boolean(finalUri));
  }, [finalUri]);

  const resolvedIcon = inferCategoryIcon(categoryName, fallbackIcon);
  const showFallback = !finalUri || errored;

  return (
    <View
      style={[styles.container, style]}
      accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      {showFallback ? (
        <View style={styles.fallbackWrap}>
          <View style={styles.medallion}>
            <AppIcon
              name={resolvedIcon}
              size={iconSize}
              color={colors.secondary}
            />
          </View>
        </View>
      ) : (
        <>
          <Image
            source={{ uri: finalUri }}
            resizeMode="cover"
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onError={() => {
              setErrored(true);
              setLoading(false);
            }}
            style={[StyleSheet.absoluteFill, styles.image, imageStyle]}
          />
          {loading ? (
            <View style={styles.loadingOverlay} pointerEvents="none">
              <ActivityIndicator size="small" color={colors.secondary} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: colors.surfaceElevated,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    image: {
      width: '100%',
      height: '100%',
    },
    loadingOverlay: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fallbackWrap: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
    },
    medallion: {
      width: 52,
      height: 52,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.medallionBg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.medallionRing,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
