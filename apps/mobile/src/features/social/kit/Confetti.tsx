import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Canvas, Group, Rect } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { brand } from '@irl/shared';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Portal } from '@/ui/overlay';
import { haptics } from '@/util/haptics';

const COUNT = 80;
const DURATION = 2000;
const COLORS = [brand.lime, brand.violet, '#F59E0B', '#EF6F6C', '#3B82F6', brand.lime, brand.violet];

/** Deterministic pseudo random in [0, 1) so rendering stays pure. */
const noise = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  w: number;
  h: number;
  color: string;
}

function pieces(width: number, height: number, seed: number): Piece[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? -8 : width + 8,
      y: height * (0.45 + noise(i, seed) * 0.15),
      vx: (fromLeft ? 1 : -1) * width * (0.25 + noise(i, seed + 1) * 0.85),
      vy: -height * (0.45 + noise(i, seed + 2) * 0.55),
      spin: (noise(i, seed + 3) - 0.5) * 18,
      w: 7 + noise(i, seed + 4) * 6,
      h: 4 + noise(i, seed + 5) * 6,
      color: COLORS[i % COLORS.length]!,
    };
  });
}

function Confetto({ piece, t, gravity }: { piece: Piece; t: SharedValue<number>; gravity: number }) {
  const transform = useDerivedValue(() => {
    const s = t.value * (DURATION / 1000);
    const drag = 1 - 0.18 * s;
    return [
      { translateX: piece.x + piece.vx * s * drag },
      { translateY: piece.y + piece.vy * s + 0.5 * gravity * s * s },
      { rotate: piece.spin * s },
      { scaleY: Math.cos(s * piece.spin * 0.7) },
    ];
  });
  const opacity = useDerivedValue(() => (t.value < 0.7 ? 1 : Math.max(0, 1 - (t.value - 0.7) / 0.3)));
  return (
    <Group transform={transform} opacity={opacity}>
      <Rect x={-piece.w / 2} y={-piece.h / 2} width={piece.w} height={piece.h} color={piece.color} />
    </Group>
  );
}

function ConfettiBurst({ seed, onDone }: { seed: number; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const t = useSharedValue(0);
  const list = pieces(width, height, seed);
  useEffect(() => {
    t.set(withTiming(1, { duration: DURATION, easing: Easing.linear }));
    const timer = setTimeout(onDone, DURATION + 60);
    return () => clearTimeout(timer);
  }, [t, onDone]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Canvas style={{ width, height }}>
        {list.map((p, i) => (
          <Confetto key={i} piece={p} t={t} gravity={height * 0.9} />
        ))}
      </Canvas>
    </View>
  );
}

/** `celebrate()` fires a success haptic and, unless motion is reduced, one confetti burst above everything. */
export function useConfetti(): { celebrate: () => void; confetti: ReactNode } {
  const reduced = useReducedMotionPref();
  const [burst, setBurst] = useState(0);
  const [running, setRunning] = useState(false);
  const stop = useCallback(() => setRunning(false), []);
  const celebrate = useCallback(() => {
    haptics.success();
    if (reduced) return;
    setBurst((n) => n + 1);
    setRunning(true);
  }, [reduced]);
  const confetti = running ? (
    <Portal modal={false}>
      <ConfettiBurst key={burst} seed={burst} onDone={stop} />
    </Portal>
  ) : null;
  return { celebrate, confetti };
}
