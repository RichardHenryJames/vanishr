import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

let reducedNow = false;
const listeners = new Set<() => void>();
let started = false;

function publish(value: boolean) {
  reducedNow = value;
  listeners.forEach((l) => l());
}

function start() {
  if (started) return;
  started = true;
  AccessibilityInfo.isReduceMotionEnabled().then(publish).catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', publish);
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when the system asks for reduced motion (on Android: the animator duration scale is 0). */
export const useReducedMotionPref = (): boolean => useSyncExternalStore(subscribe, isReducedMotion);

export function isReducedMotion() {
  return reducedNow;
}
