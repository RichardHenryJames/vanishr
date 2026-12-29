import { useState } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { radius, space, type as typeScale } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFor } from '@/theme/fonts';
import { useLang } from '@/state/prefs';
import { Text } from './Text';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
  inputStyle?: TextInputProps['style'];
}

export function TextField({ label, error, style, inputStyle, onFocus, onBlur, ...rest }: TextFieldProps) {
  const { colors } = useTheme();
  const lang = useLang();
  const [focused, setFocused] = useState(false);
  return (
    <View style={style}>
      <Text variant="meta" tone="secondary" style={styles.label}>
        {label}
      </Text>
      <TextInput
        {...rest}
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.violet}
        cursorColor={colors.violet}
        maxFontSizeMultiplier={1.6}
        style={[
          styles.input,
          {
            fontFamily: fontFor(lang, 600),
            fontSize: typeScale.body.size,
            color: colors.text,
            backgroundColor: colors.surfaceRaised,
            borderColor: error ? colors.danger : focused ? colors.violet : colors.border,
          },
          inputStyle,
        ]}
      />
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: space[1] + 2 },
  input: { minHeight: 52, borderRadius: radius.md, borderWidth: 1.5, paddingHorizontal: space[4], paddingVertical: space[3] },
  error: { marginTop: space[1] },
});
