import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type as typeScale } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useLang } from '@/state/prefs';
import { fontFor } from '@/theme/fonts';
import { PressableScale } from '@/motion/PressableScale';
import { spring } from '@/motion/tokens';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';

/** Message box: keeps its own text so typing never re-renders the thread. */
export function ChatComposer({ onSend, notice }: { onSend: (text: string) => void; notice?: string | null }) {
  const { colors } = useTheme();
  const { t } = useT();
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const { progress } = useReanimatedKeyboardAnimation();
  const pop = useSharedValue(1);
  const bar = useAnimatedStyle(() => ({ paddingBottom: space[2] + (1 - progress.value) * insets.bottom }));
  const button = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const ready = text.trim().length > 0;

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    pop.set(0.7);
    pop.set(withSpring(1, spring.bouncy));
    onSend(body);
  };

  return (
    <Animated.View style={[styles.bar, { backgroundColor: colors.background, borderTopColor: colors.border }, bar]}>
      {notice ? (
        <Text variant="caption" tone="warning" align="center" accessibilityLiveRegion="polite" style={styles.notice}>
          {notice}
        </Text>
      ) : null}
      <View style={styles.row}>
        <TextInput
          testID="chat-input"
          value={text}
          onChangeText={setText}
          placeholder={t('social.chat.placeholder')}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={t('social.chat.placeholder')}
          multiline
          maxLength={2000}
          selectionColor={colors.violet}
          cursorColor={colors.violet}
          maxFontSizeMultiplier={1.4}
          style={[styles.input, { backgroundColor: colors.surfaceRaised, color: colors.text, fontFamily: fontFor(lang, 500), fontSize: typeScale.body.size }]}
        />
        <Animated.View style={button}>
          <PressableScale
            testID="chat-send"
            disabled={!ready}
            onPress={submit}
            accessibilityLabel={t('social.chat.send')}
            style={[styles.send, { backgroundColor: ready ? colors.accent : colors.surfaceSunken }]}>
            <Icon name="arrow-up" size={22} color={ready ? colors.textOnAccent : colors.textTertiary} />
          </PressableScale>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: space[3], paddingTop: space[2], gap: space[1] },
  notice: { paddingBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  input: { flex: 1, minHeight: 44, maxHeight: 128, borderRadius: radius.lg, paddingHorizontal: space[4], paddingVertical: space[2] },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
