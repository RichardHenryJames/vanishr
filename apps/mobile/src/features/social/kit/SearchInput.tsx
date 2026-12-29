import { StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space, type as typeScale } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFor } from '@/theme/fonts';
import { useLang } from '@/state/prefs';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Icon } from '@/ui/Icon';

export function SearchInput({ value, onChange, placeholder, autoFocus, style, testID }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const { t } = useT();
  const lang = useLang();
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }, style]}>
      <Icon name="search" size={18} color={colors.textTertiary} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={colors.violet}
        cursorColor={colors.violet}
        maxFontSizeMultiplier={1.4}
        style={[styles.input, { fontFamily: fontFor(lang, 600), fontSize: typeScale.body.size, color: colors.text }]}
      />
      {value ? (
        <PressableScale onPress={() => onChange('')} accessibilityLabel={t('common.clear')} style={styles.clear}>
          <Icon name="close-circle" size={18} color={colors.textTertiary} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.md, borderWidth: 1.5, paddingLeft: space[3], minHeight: 48 },
  input: { flex: 1, minHeight: 44, paddingVertical: space[2] },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
