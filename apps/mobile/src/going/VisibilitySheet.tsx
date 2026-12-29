import { StyleSheet, View } from 'react-native';
import { radius, space, type Visibility3 } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';

export const VISIBILITY_ICONS: Record<Visibility3, IconName> = { followers: 'people', public: 'globe-outline', private: 'lock-closed' };
const ORDER: Visibility3[] = ['followers', 'public', 'private'];

/** Plain-language audience chooser. Followers is the safe default. */
export function VisibilitySheet({ visible, value, onChange, onClose }: { visible: boolean; value: Visibility3; onChange: (v: Visibility3) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('visibility.sheetTitle')}>
      <View accessibilityRole="radiogroup" style={styles.list}>
        {ORDER.map((option) => {
          const selected = option === value;
          return (
            <PressableScale
              key={option}
              kind="card"
              haptic="selection"
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${t(`visibility.${option}`)}. ${t(`visibility.${option}Body`)}`}
              onPress={() => {
                onChange(option);
                onClose();
              }}
              style={[styles.option, { backgroundColor: selected ? colors.accentSoft : colors.surface, borderColor: selected ? colors.accent : colors.border }]}>
              <Icon name={VISIBILITY_ICONS[option]} size={22} />
              <View style={styles.text}>
                <Text variant="bodyStrong">{t(`visibility.${option}`)}</Text>
                <Text variant="secondary" tone="secondary">
                  {t(`visibility.${option}Body`)}
                </Text>
              </View>
              <Icon name={selected ? 'radio-button-on' : 'radio-button-off'} color={selected ? colors.violet : colors.textTertiary} />
            </PressableScale>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2], paddingTop: space[1] },
  option: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, borderWidth: 1.5, padding: space[3], minHeight: 64 },
  text: { flex: 1 },
});
