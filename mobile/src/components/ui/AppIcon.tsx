import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { COLORS, ICON_SIZES } from '../../constants/theme';

export type AppIconName =
  | 'check'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-up'
  | 'chevron-down'
  | 'alert'
  | 'info'
  | 'calendar'
  | 'flame'
  | 'user'
  | 'storefront'
  | 'shield'
  | 'lock'
  | 'pin'
  | 'globe'
  | 'book'
  | 'flag'
  | 'star'
  | 'logout'
  | 'eye'
  | 'eye-off';

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

const STROKE_RATIO = 0.095;
const MIN_STROKE = 1.6;
const HALF = 0.5;
const QUARTER = 0.25;
const FULL_CIRCLE_RATIO = 0.5;

/**
 * Zero-dependency pure React Native geometric icon renderer.
 * Avoids emoji rendering inconsistencies across Android versions while keeping
 * package.json free of extra icon dependencies.
 */
export function AppIcon({
  name,
  size = ICON_SIZES.md,
  color = COLORS.textPrimary,
  style,
}: AppIconProps) {
  const stroke = Math.max(MIN_STROKE, Math.round(size * STROKE_RATIO * 10) / 10);
  const boxStyle: ViewStyle = {
    width: size,
    height: size,
    justifyContent: 'center',
    alignItems: 'center',
  };

  const renderShape = () => {
    switch (name) {
      case 'check': {
        const w = size * 0.58;
        const h = size * 0.3;
        return (
          <View
            style={{
              width: w,
              height: h,
              borderLeftWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              transform: [{ rotate: '-45deg' }, { translateY: -size * 0.06 }],
            }}
          />
        );
      }

      case 'chevron-left':
      case 'chevron-right':
      case 'chevron-up':
      case 'chevron-down': {
        const arm = size * 0.36;
        const rotationMap = {
          'chevron-left': '45deg',
          'chevron-right': '-135deg',
          'chevron-up': '135deg',
          'chevron-down': '-45deg',
        } as const;
        const offsetX =
          name === 'chevron-left' ? size * 0.06 : name === 'chevron-right' ? -size * 0.06 : 0;
        const offsetY =
          name === 'chevron-up' ? size * 0.06 : name === 'chevron-down' ? -size * 0.06 : 0;

        return (
          <View
            style={{
              width: arm,
              height: arm,
              borderLeftWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              transform: [
                { translateX: offsetX },
                { translateY: offsetY },
                { rotate: rotationMap[name] },
              ],
            }}
          />
        );
      }

      case 'alert': {
        const ring = size * 0.82;
        return (
          <View
            style={{
              width: ring,
              height: ring,
              borderRadius: ring * FULL_CIRCLE_RATIO,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: stroke,
                height: ring * 0.34,
                backgroundColor: color,
                borderRadius: stroke * HALF,
                marginBottom: ring * 0.09,
              }}
            />
            <View
              style={{
                width: stroke * 1.15,
                height: stroke * 1.15,
                borderRadius: stroke,
                backgroundColor: color,
              }}
            />
          </View>
        );
      }

      case 'info': {
        const ring = size * 0.82;
        return (
          <View
            style={{
              width: ring,
              height: ring,
              borderRadius: ring * FULL_CIRCLE_RATIO,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: stroke * 1.15,
                height: stroke * 1.15,
                borderRadius: stroke,
                backgroundColor: color,
                marginBottom: ring * 0.09,
              }}
            />
            <View
              style={{
                width: stroke,
                height: ring * 0.32,
                backgroundColor: color,
                borderRadius: stroke * HALF,
              }}
            />
          </View>
        );
      }

      case 'calendar': {
        const frameW = size * 0.78;
        const frameH = size * 0.72;
        const dotSize = Math.max(2, size * 0.1);
        return (
          <View style={{ width: frameW, height: frameH + size * 0.1, alignItems: 'center' }}>
            <View
              style={{
                width: frameW * 0.6,
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: -stroke * 0.5,
                zIndex: 1,
              }}
            >
              <View
                style={{
                  width: stroke,
                  height: size * 0.16,
                  backgroundColor: color,
                  borderRadius: stroke * HALF,
                }}
              />
              <View
                style={{
                  width: stroke,
                  height: size * 0.16,
                  backgroundColor: color,
                  borderRadius: stroke * HALF,
                }}
              />
            </View>
            <View
              style={{
                width: frameW,
                height: frameH,
                borderWidth: stroke,
                borderColor: color,
                borderRadius: size * 0.14,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: frameH * 0.28,
                  borderBottomWidth: stroke,
                  borderBottomColor: color,
                }}
              />
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  justifyContent: 'space-evenly',
                  alignItems: 'center',
                }}
              >
                <View style={{ width: dotSize, height: dotSize, borderRadius: dotSize, backgroundColor: color }} />
                <View style={{ width: dotSize, height: dotSize, borderRadius: dotSize, backgroundColor: color }} />
                <View style={{ width: dotSize, height: dotSize, borderRadius: dotSize, backgroundColor: color }} />
              </View>
            </View>
          </View>
        );
      }

      case 'flame': {
        const flameSize = size * 0.44;
        const bowlW = size * 0.68;
        const bowlH = size * 0.26;
        return (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: flameSize,
                height: flameSize,
                borderTopLeftRadius: 0,
                borderTopRightRadius: flameSize * HALF,
                borderBottomLeftRadius: flameSize * HALF,
                borderBottomRightRadius: flameSize * HALF,
                borderWidth: stroke,
                borderColor: color,
                transform: [{ rotate: '45deg' }, { translateY: size * 0.04 }],
                marginBottom: size * 0.08,
              }}
            />
            <View
              style={{
                width: bowlW,
                height: bowlH,
                borderBottomLeftRadius: bowlW * HALF,
                borderBottomRightRadius: bowlW * HALF,
                borderWidth: stroke,
                borderColor: color,
              }}
            />
          </View>
        );
      }

      case 'user': {
        const head = size * 0.34;
        const shouldersW = size * 0.68;
        const shouldersH = size * 0.32;
        return (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: head,
                height: head,
                borderRadius: head * HALF,
                borderWidth: stroke,
                borderColor: color,
                marginBottom: size * 0.07,
              }}
            />
            <View
              style={{
                width: shouldersW,
                height: shouldersH,
                borderTopLeftRadius: shouldersW * HALF,
                borderTopRightRadius: shouldersW * HALF,
                borderWidth: stroke,
                borderBottomWidth: 0,
                borderColor: color,
              }}
            />
          </View>
        );
      }

      case 'storefront': {
        const w = size * 0.78;
        const h = size * 0.72;
        return (
          <View style={{ width: w, height: h, alignItems: 'center' }}>
            <View
              style={{
                width: w,
                height: h * 0.34,
                borderWidth: stroke,
                borderColor: color,
                borderTopLeftRadius: size * 0.1,
                borderTopRightRadius: size * 0.1,
                borderBottomLeftRadius: size * 0.08,
                borderBottomRightRadius: size * 0.08,
              }}
            />
            <View
              style={{
                width: w * 0.84,
                height: h * 0.66,
                borderLeftWidth: stroke,
                borderRightWidth: stroke,
                borderBottomWidth: stroke,
                borderColor: color,
                alignItems: 'center',
                justifyContent: 'flex-end',
              }}
            >
              <View
                style={{
                  width: w * 0.32,
                  height: h * 0.36,
                  borderTopLeftRadius: size * 0.06,
                  borderTopRightRadius: size * 0.06,
                  borderLeftWidth: stroke,
                  borderRightWidth: stroke,
                  borderTopWidth: stroke,
                  borderColor: color,
                }}
              />
            </View>
          </View>
        );
      }

      case 'shield': {
        const w = size * 0.68;
        const h = size * 0.76;
        return (
          <View
            style={{
              width: w,
              height: h,
              borderWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: size * 0.08,
              borderTopRightRadius: size * 0.08,
              borderBottomLeftRadius: w * HALF,
              borderBottomRightRadius: w * HALF,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: w * 0.36,
                height: stroke,
                backgroundColor: color,
              }}
            />
          </View>
        );
      }

      case 'lock': {
        const shackleW = size * 0.42;
        const shackleH = size * 0.3;
        const bodyW = size * 0.68;
        const bodyH = size * 0.46;
        return (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: shackleW,
                height: shackleH,
                borderTopLeftRadius: shackleW * HALF,
                borderTopRightRadius: shackleW * HALF,
                borderWidth: stroke,
                borderBottomWidth: 0,
                borderColor: color,
              }}
            />
            <View
              style={{
                width: bodyW,
                height: bodyH,
                borderWidth: stroke,
                borderColor: color,
                borderRadius: size * 0.12,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: stroke * 1.2,
                  height: bodyH * 0.34,
                  borderRadius: stroke,
                  backgroundColor: color,
                }}
              />
            </View>
          </View>
        );
      }

      case 'pin': {
        const head = size * 0.56;
        const inner = size * 0.2;
        return (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: head,
                height: head,
                borderTopLeftRadius: head * HALF,
                borderTopRightRadius: head * HALF,
                borderBottomLeftRadius: head * HALF,
                borderBottomRightRadius: 0,
                borderWidth: stroke,
                borderColor: color,
                transform: [{ rotate: '45deg' }, { translateY: -size * 0.04 }],
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: inner,
                  height: inner,
                  borderRadius: inner * HALF,
                  borderWidth: stroke * 0.85,
                  borderColor: color,
                }}
              />
            </View>
          </View>
        );
      }

      case 'globe': {
        const circle = size * 0.78;
        return (
          <View
            style={{
              width: circle,
              height: circle,
              borderRadius: circle * HALF,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                position: 'absolute',
                width: circle * 0.46,
                height: circle,
                borderRadius: circle * QUARTER,
                borderWidth: stroke * 0.85,
                borderColor: color,
              }}
            />
            <View
              style={{
                width: circle - stroke,
                height: stroke * 0.85,
                backgroundColor: color,
              }}
            />
          </View>
        );
      }

      case 'book': {
        const w = size * 0.76;
        const h = size * 0.62;
        return (
          <View
            style={{
              width: w,
              height: h,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.08,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View style={{ flex: 1, height: '100%' }} />
            <View style={{ width: stroke, height: '100%', backgroundColor: color }} />
            <View style={{ flex: 1, height: '100%' }} />
          </View>
        );
      }

      case 'flag': {
        const h = size * 0.76;
        const flagW = size * 0.5;
        const flagH = size * 0.4;
        return (
          <View style={{ width: flagW + stroke, height: h, flexDirection: 'row', alignItems: 'flex-start' }}>
            <View
              style={{
                width: stroke,
                height: h,
                backgroundColor: color,
                borderRadius: stroke * HALF,
              }}
            />
            <View
              style={{
                width: flagW,
                height: flagH,
                borderTopWidth: stroke,
                borderRightWidth: stroke,
                borderBottomWidth: stroke,
                borderColor: color,
                borderTopRightRadius: size * 0.06,
                borderBottomRightRadius: size * 0.06,
              }}
            />
          </View>
        );
      }

      case 'star': {
        const diamond = size * 0.54;
        return (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: diamond,
                height: diamond,
                borderWidth: stroke,
                borderColor: color,
                transform: [{ rotate: '45deg' }],
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: diamond * 0.42,
                  height: diamond * 0.42,
                  borderRadius: diamond * 0.21,
                  backgroundColor: color,
                }}
              />
            </View>
          </View>
        );
      }

      case 'logout': {
        const frameW = size * 0.44;
        const frameH = size * 0.74;
        const arrowW = size * 0.42;
        const head = size * 0.22;
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: frameW,
                height: frameH,
                borderLeftWidth: stroke,
                borderTopWidth: stroke,
                borderBottomWidth: stroke,
                borderColor: color,
                borderTopLeftRadius: size * 0.1,
                borderBottomLeftRadius: size * 0.1,
              }}
            />
            <View
              style={{
                width: arrowW,
                height: stroke,
                backgroundColor: color,
                marginLeft: -size * 0.16,
              }}
            />
            <View
              style={{
                width: head,
                height: head,
                borderTopWidth: stroke,
                borderRightWidth: stroke,
                borderColor: color,
                transform: [{ rotate: '45deg' }, { translateX: -size * 0.1 }],
              }}
            />
          </View>
        );
      }

      case 'eye':
      case 'eye-off': {
        const eyeW = size * 0.8;
        const eyeH = size * 0.48;
        const pupil = size * 0.22;
        return (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: eyeW,
                height: eyeH,
                borderRadius: eyeW * HALF,
                borderWidth: stroke,
                borderColor: color,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: pupil,
                  height: pupil,
                  borderRadius: pupil * HALF,
                  backgroundColor: color,
                }}
              />
            </View>
            {name === 'eye-off' ? (
              <View
                style={{
                  position: 'absolute',
                  width: eyeW * 0.95,
                  height: stroke,
                  backgroundColor: color,
                  transform: [{ rotate: '-35deg' }],
                }}
              />
            ) : null}
          </View>
        );
      }
    }
  };

  return (
    <View
      style={[boxStyle, style]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {renderShape()}
    </View>
  );
}
