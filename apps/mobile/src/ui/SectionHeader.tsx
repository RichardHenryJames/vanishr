import { StyleSheet, View } from 'react-native';
import { space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { useT } from '@/i18n/useT';
import { Text } from './Text';
import { Icon } from './Icon';

export function SectionHeader({ title, subtitle, onSeeAll }: { title: string; subtitle?: string | null; onSeeAll?: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text variant="section" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="secondary" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {onSeeAll ? (
        <PressableScale haptic="tick" onPress={onSeeAll} accessibilityLabel={`${t('common.seeAll')}: ${title}`} style={styles.seeAll}>
          <Text variant="meta" tone="violet">
            {t('common.seeAll')}
          </Text>
          <Icon name="arrow-forward" size={16} color={colors.violet} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: space[4], gap: space[3], marginBottom: space[3] },
  text: { flex: 1 },
  seeAll: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center' },
});
