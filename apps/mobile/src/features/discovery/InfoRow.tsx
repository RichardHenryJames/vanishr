import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';

/** One fact in the detail card: icon, main line, optional second line and a trailing control. */
export function InfoRow({ icon, title, subtitle, onPress, trailing, accessibilityLabel }: { icon: IconName; title: string; subtitle?: string | null; onPress?: () => void; trailing?: ReactNode; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const body = (
    <>
      <View style={[styles.icon, { backgroundColor: colors.violetSoft }]}>
        <Icon name={icon} size={20} color={colors.violet} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong">{title}</Text>
        {subtitle ? (
          <Text variant="secondary" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {onPress ? <Icon name="chevron-forward" size={18} color={colors.textTertiary} /> : null}
    </>
  );
  return (
    <View style={styles.wrap}>
      {onPress ? (
        <PressableScale kind="card" haptic="tick" onPress={onPress} accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')} style={styles.row}>
          {body}
        </PressableScale>
      ) : (
        <View style={styles.row} accessible accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')}>
          {body}
        </View>
      )}
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

/** A rounded group of facts. */
export function InfoCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>{children}</View>;
}

/** A banner for states like cancelled, ended or sample data. */
export function Notice({ tone = 'violet', icon, text }: { tone?: 'violet' | 'danger' | 'neutral'; icon: IconName; text: string }) {
  const { colors } = useTheme();
  const bg = tone === 'danger' ? colors.dangerSoft : tone === 'violet' ? colors.violetSoft : colors.surfaceSunken;
  const fg = tone === 'danger' ? colors.danger : tone === 'violet' ? colors.violet : colors.textSecondary;
  return (
    <View style={[styles.notice, { backgroundColor: bg }]} accessible accessibilityLabel={text}>
      <Icon name={icon} size={20} color={fg} />
      <Text variant="secondary" style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, paddingHorizontal: space[3], paddingVertical: space[1] },
  wrap: { paddingVertical: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  trailing: { paddingLeft: 40 + space[3], alignItems: 'flex-start' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[3] },
});
