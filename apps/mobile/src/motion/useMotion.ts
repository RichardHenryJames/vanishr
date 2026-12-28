import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

let reducedNow = false;
const listeners = new Set<(v: boolean) => void>();
let started = false;

function start() {
  if (started) return;
  started = true;
  AccessibilityInfo.isReduceMotionEnabled().then((v) => {
    reducedNow = v;
    listeners.forEach((l) => l(v));
  }).catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
    reducedNow = v;
    listeners.forEach((l) => l(v));
  });
}

/** True when the system asks for reduced motion (on Android: the animator duration scale is 0). */
export function useReducedMotionPref(): boolean {
  const [reduced, setReduced] = useState(reducedNow);
  useEffect(() => {
    start();
    setReduced(reducedNow);
    listeners.add(setReduced);
    return () => {
      listeners.delete(setReduced);
    };
  }, []);
  return reduced;
}

export const isReducedMotion = () => reducedNow;
