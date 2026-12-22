import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getKathmanduTodayIso, millisecondsToKathmanduMidnight } from '../utils/bsCalendar';

// One foreground timer shared by every mounted countdown and calendar.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let subscription: ReturnType<typeof AppState.addEventListener> | undefined;

function reconcile(state = AppState.currentState) {
  clearTimeout(timer);
  if (listeners.size === 0 || (state && state !== 'active')) return;
  timer = setTimeout(() => reconcile(), millisecondsToKathmanduMidnight(Date.now()));
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (!subscription) {
    subscription = AppState.addEventListener('change', reconcile);
    reconcile();
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) {
      clearTimeout(timer);
      subscription?.remove();
      subscription = undefined;
    }
  };
}

export function useKathmanduToday(): string {
  return useSyncExternalStore(subscribe, getKathmanduTodayIso, getKathmanduTodayIso);
}
