import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** A titled card of rows with hairlines between them (settings and similar lists). */
export function Section({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const { colors } = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={styles.section}>
      {title ? (
        <Text variant="label" tone="tertiary" accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      ) : null}
      <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
        {rows.map((row, i) => (
          <View key={i}>
            {i > 0 ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
            {row}
          </View>
        ))}
      </View>
      {footer ? (
        <Text variant="caption" tone="tertiary" style={styles.title}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  value?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  danger?: boolean;
  testID?: string;
}

/** A 56 px row: icon, title and subtitle, then a value with a chevron (pressable) or a control. */
export function ListRow({ title, subtitle, icon, value, trailing, onPress, danger = false, testID }: ListRowProps) {
  const { colors } = useTheme();
  const tint = danger ? colors.danger : colors.text;
  const content = (
    <>
      {icon ? (
        <View style={[styles.icon, { backgroundColor: danger ? colors.dangerSoft : colors.surfaceSunken }]}>
          <Icon name={icon} size={18} color={tint} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text variant="body" weight={600} style={{ color: tint }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="secondary" tone="secondary" numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {onPress && !trailing ? <Icon name="chevron-forward" size={18} color={colors.textTertiary} /> : null}
    </>
  );

  if (!onPress) return <View testID={testID} style={styles.row}>{content}</View>;
  return (
    <PressableScale testID={testID} kind="card" haptic="selection" onPress={onPress} accessibilityLabel={[title, value, subtitle].filter(Boolean).join(', ')} style={styles.row}>
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2], marginTop: space[5] },
  title: { paddingHorizontal: space[2] },
  card: { borderRadius: radius.card, overflow: 'hidden' },
  line: { height: StyleSheet.hairlineWidth, marginLeft: space[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 56, paddingHorizontal: space[4], paddingVertical: space[2] },
  icon: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  value: { maxWidth: '45%' },
});
