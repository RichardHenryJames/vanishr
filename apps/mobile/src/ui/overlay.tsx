import { useEffect, useId, useRef, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { createStore } from '@/state/createStore';

interface Entry {
  id: string;
  node: ReactNode;
  modal: boolean;
  order: number;
  close: () => void;
}

const store = createStore<{ entries: Entry[] }>({ entries: [] });
let counter = 0;

/** Asks every open sheet and dialog to close (used before navigating somewhere that must not be covered). */
export function closeAllOverlays() {
  [...store.get().entries].reverse().forEach((e) => e.close());
}

/** The app content behind overlays; blur views on Android sample it. */
export const blurTargetRef = { current: null as ComponentRef<typeof View> | null };

/**
 * Renders children above the whole app (sheets, dialogs) without a native Modal, so gestures, blur and the keyboard behave. While a
 * modal overlay is open, the content behind it is hidden from screen readers and Android back closes the topmost overlay.
 */
export function Portal({ children, modal = true, onRequestClose }: { children: ReactNode; modal?: boolean; onRequestClose?: () => void }) {
  const id = useId();
  const order = useRef(0);
  const closeRef = useRef(onRequestClose);

  useEffect(() => {
    closeRef.current = onRequestClose;
  }, [onRequestClose]);

  useEffect(() => {
    store.set((s) => {
      const existing = s.entries.find((e) => e.id === id);
      if (!existing) order.current = ++counter;
      const entry: Entry = { id, node: children, modal, order: order.current, close: () => closeRef.current?.() };
      return { entries: existing ? s.entries.map((e) => (e.id === id ? entry : e)) : [...s.entries, entry] };
    });
  });

  useEffect(
    () => () => store.set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
    [id],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!closeRef.current) return false;
      closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  return null;
}

export function OverlayHost({ children }: { children: ReactNode }) {
  const entries = store.use((s) => s.entries);
  const modalOpen = entries.some((e) => e.modal);
  return (
    <View style={styles.fill}>
      <BlurTargetView
        ref={(node) => {
          blurTargetRef.current = node as ComponentRef<typeof View> | null;
        }}
        style={styles.fill}
        importantForAccessibility={modalOpen ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={modalOpen}>
        {children}
      </BlurTargetView>
      {entries.map((e) => (
        <View key={e.id} style={StyleSheet.absoluteFill} pointerEvents="box-none" accessibilityViewIsModal={e.modal}>
          {e.node}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
