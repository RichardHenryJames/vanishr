import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Text } from './Text';
import { IconButton } from './IconButton';
import { centred, maxWidths } from './layout';

/** Screen shell: themed background, safe top inset, optional large title and back button, centred column on wide screens. */
export function Screen({ title, back = false, right, children, style, testID }: { title?: string; back?: boolean; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View testID={testID} style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }, style]}>
      <View style={[styles.fill, centred(maxWidths.column)]}>
        {title || back || right ? <ScreenHeader title={title} back={back} right={right} /> : null}
        {children}
      </View>
    </View>
  );
}

export function ScreenHeader({ title, back, right }: { title?: string; back?: boolean; right?: ReactNode }) {
  const router = useRouter();
  const { t } = useT();
  return (
    <View style={styles.header}>
      {back ? <IconButton icon="arrow-back" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} /> : null}
      {title ? (
        <Text variant={back ? 'subsection' : 'headline'} accessibilityRole="header" style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      ) : (
        <View style={styles.title} />
      )}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[3], minHeight: 56 },
  title: { flex: 1, paddingHorizontal: space[1] },
});
