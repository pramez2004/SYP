import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

let cachedReduceMotion = false;
let initialized = false;
let nativeSubscription: { remove: () => void } | null = null;
const listeners = new Set<(enabled: boolean) => void>();

function ensureSubscribed() {
  if (initialized) return;
  initialized = true;

  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      cachedReduceMotion = enabled;
      listeners.forEach((listener) => listener(enabled));
    })
    .catch(() => {
      // Keep default false if platform query is unavailable
    });

  nativeSubscription = AccessibilityInfo.addEventListener(
    'reduceMotionChanged',
    (enabled) => {
      cachedReduceMotion = enabled;
      listeners.forEach((listener) => listener(enabled));
    },
  );
}

/**
 * Subscribe to the OS reduced-motion preference via a shared singleton listener
 * so rendering 100+ animated rows does not spawn 100+ native bridge listeners.
 */
export function useReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(cachedReduceMotion);

  useEffect(() => {
    ensureSubscribed();
    listeners.add(setReduceMotion);
    setReduceMotion(cachedReduceMotion);

    return () => {
      listeners.delete(setReduceMotion);
      if (listeners.size === 0 && nativeSubscription) {
        nativeSubscription.remove();
        nativeSubscription = null;
        initialized = false;
      }
    };
  }, []);

  return reduceMotion;
}
