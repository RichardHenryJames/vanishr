import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, radius, space } from '@irl/shared';
import { createStore } from '@/state/createStore';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from './Text';
import { Icon, type IconName } from './Icon';

export interface ToastInput {
  message: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

const store = createStore<{ toast: (ToastInput & { key: number }) | null }>({ toast: null });
let timer: ReturnType<typeof setTimeout> | null = null;
let serial = 0;

export function showToast(input: ToastInput) {
  if (timer) clearTimeout(timer);
  const key = ++serial;
  store.set({ toast: { ...input, key } });
  AccessibilityInfo.announceForAccessibility(input.message);
  timer = setTimeout(() => store.set((s) => (s.toast?.key === key ? { toast: null } : s)), input.durationMs ?? (input.onAction ? 6000 : 3200));
}

export function hideToast() {
  store.set({ toast: null });
}

export function ToastHost() {
  const toast = store.use((s) => s.toast);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => () => hideToast(), []);
  if (!toast) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + layout.bottomNav + space[3] }]}>
      <Animated.View
        key={toast.key}
        entering={FadeInDown.springify().damping(22).stiffness(260)}
        exiting={FadeOutDown.duration(160)}
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: colors.inverse }]}>
        {toast.icon ? <Icon name={toast.icon} color={colors.accent} size={20} /> : null}
        <Text variant="secondary" tone="inverse" style={styles.message}>
          {toast.message}
        </Text>
        {toast.actionLabel && toast.onAction ? (
          <PressableScale
            onPress={() => {
              hideToast();
              toast.onAction?.();
            }}
            style={styles.action}
            accessibilityLabel={toast.actionLabel}>
            <Text variant="meta" style={{ color: colors.accent }}>
              {toast.actionLabel}
            </Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space[4], right: space[4], alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.md, paddingHorizontal: space[4], minHeight: 48, maxWidth: 520, alignSelf: 'stretch' },
  message: { flex: 1, paddingVertical: space[2] },
  action: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
});
