import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, type View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { useIsFocused } from 'expo-router';
import { createStore } from '@/state/createStore';
import type { GlassTarget } from '@/ui/Glass';

const store = createStore<{ target: GlassTarget | null }>({ target: null });
export const useTabGlassTarget = () => store.use((s) => s.target);

/** A tab's content, published as what the floating tab bar blurs while the tab is showing. */
export function GlassScene({ children }: { children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) store.set({ target: ref });
  }, [focused]);
  return (
    <BlurTargetView ref={ref} style={styles.fill}>
      {children}
    </BlurTargetView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
