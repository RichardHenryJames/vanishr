import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '@irl/shared';
import { queryClient } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Portal } from '@/ui/overlay';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/IconButton';

/** Portals render outside the screen tree; give them the query client again wherever the host is mounted. */
export function QueryScope({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

/**
 * A full screen layer for search pickers and the map: it slides up, keeps the search field above the keyboard and closes on
 * Android back. Keep the picker's own state inside `children` so typing does not round-trip through the overlay host.
 */
export function FullScreen({ visible, onClose, title, children, right, testID }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; right?: ReactNode; testID?: string }) {
  if (!visible) return null;
  return (
    <Portal onRequestClose={onClose}>
      <QueryScope>
        <Layer title={title} onClose={onClose} right={right} testID={testID}>
          {children}
        </Layer>
      </QueryScope>
    </Portal>
  );
}

function Layer({ title, onClose, children, right, testID }: { title: string; onClose: () => void; children: ReactNode; right?: ReactNode; testID?: string }) {
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      testID={testID}
      entering={FadeInDown.springify().damping(22).stiffness(180)}
      exiting={FadeOutDown.duration(180)}
      style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <IconButton icon="close" label={t('common.close')} onPress={onClose} />
        <Text variant="subsection" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {right ?? <View style={styles.spacer} />}
      </View>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        {children}
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[2], minHeight: 56 },
  title: { flex: 1 },
  spacer: { width: 44 },
});
