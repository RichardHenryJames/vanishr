import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/** Six boxes over one real (nearly invisible) text field, so autofill, paste and screen readers work as usual. */
export function CodeInput({ value, onChange, label, error, length = 6, testID }: { value: string; onChange: (value: string) => void; label: string; error?: string | null; length?: number; testID?: string }) {
  const { colors } = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);

  return (
    <View>
      <Pressable accessible={false} onPress={() => input.current?.focus()} style={styles.row}>
        {Array.from({ length }, (_, i) => (
          <View
            key={i}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[
              styles.box,
              { backgroundColor: colors.surfaceRaised, borderColor: error ? colors.danger : focused && i === active ? colors.violet : value[i] ? colors.borderStrong : colors.border },
            ]}>
            <Text variant="section" maxFontSizeMultiplier={1.3}>
              {value[i] ?? ''}
            </Text>
          </View>
        ))}
        <TextInput
          ref={input}
          testID={testID}
          value={value}
          onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus
          caretHidden
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={length}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          style={styles.hidden}
        />
      </Pressable>
      {error ? (
        <Text variant="caption" tone="danger" align="center" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space[2], justifyContent: 'center' },
  box: { flex: 1, maxWidth: 56, height: 60, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  hidden: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, color: 'transparent', fontSize: 1 },
  error: { marginTop: space[2] },
});
