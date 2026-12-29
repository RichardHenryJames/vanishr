import { useEffect, type ReactNode, type Ref } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { haptics } from '@/util/haptics';

/** Back header, a keyboard aware scroll body and a footer that rides above the keyboard. */
export function FormScreen({ title, children, footer, right, header, scrollRef, testID }: { title: string; children: ReactNode; footer: ReactNode; right?: ReactNode; header?: ReactNode; scrollRef?: Ref<KeyboardAwareScrollViewRef>; testID?: string }) {
  return (
    <Screen title={title} back right={right} testID={testID}>
      {header}
      <KeyboardAwareScrollView
        ref={scrollRef}
        bottomOffset={96}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
        style={styles.flex}>
        {children}
      </KeyboardAwareScrollView>
      <StickyFooter>{footer}</StickyFooter>
    </Screen>
  );
}

export function StickyFooter({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
      <View style={[styles.footer, { backgroundColor: colors.background, borderTopColor: colors.border, paddingBottom: insets.bottom + space[2] }, style]}>
        {children}
      </View>
    </KeyboardStickyView>
  );
}

/** A labelled group of a form with its server or client error underneath. */
export function Field({ label, hint, error, children, style }: { label?: string; hint?: string; error?: string | null; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      {label ? (
        <Text variant="meta" tone="secondary" style={styles.label}>
          {label}
        </Text>
      ) : null}
      {hint ? (
        <Text variant="caption" tone="tertiary" style={styles.hint}>
          {hint}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export interface Choice<T extends string> {
  value: T;
  title: string;
  body?: string;
  icon?: IconName;
}

export function ChoiceCards<T extends string>({ options, value, onChange }: { options: Choice<T>[]; value: T; onChange: (value: T) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <PressableScale
            key={o.value}
            kind="card"
            haptic="selection"
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.body ? `${o.title}. ${o.body}` : o.title}
            onPress={() => onChange(o.value)}
            style={[styles.choice, { backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised, borderColor: selected ? colors.accent : colors.border }]}>
            {o.icon ? <Icon name={o.icon} size={22} /> : null}
            <View style={styles.flex}>
              <Text variant="bodyStrong">{o.title}</Text>
              {o.body ? (
                <Text variant="caption" tone="secondary">
                  {o.body}
                </Text>
              ) : null}
            </View>
            <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} color={selected ? colors.violet : colors.textTertiary} />
          </PressableScale>
        );
      })}
    </View>
  );
}

export function Stepper({ value, min, max, onChange, decreaseLabel, increaseLabel }: { value: number; min: number; max: number; onChange: (v: number) => void; decreaseLabel: string; increaseLabel: string }) {
  const { colors } = useTheme();
  const button = (delta: number, icon: IconName, label: string) => {
    const next = Math.min(max, Math.max(min, value + delta));
    return (
      <PressableScale
        haptic="tick"
        disabled={next === value}
        onPress={() => onChange(next)}
        accessibilityLabel={label}
        style={[styles.stepButton, { backgroundColor: colors.surfaceSunken }]}>
        <Icon name={icon} />
      </PressableScale>
    );
  };
  return (
    <View style={styles.stepper} accessibilityValue={{ now: value, min, max }}>
      {button(-1, 'remove', decreaseLabel)}
      <Text variant="section" style={styles.stepValue} accessibilityLiveRegion="polite">
        {value}
      </Text>
      {button(1, 'add', increaseLabel)}
    </View>
  );
}

function ProgressBar({ filled }: { filled: boolean }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const fill = useSharedValue(filled ? 1 : 0);
  useEffect(() => {
    fill.set(reduced ? (filled ? 1 : 0) : withSpring(filled ? 1 : 0, spring.gentle));
  }, [filled, reduced, fill]);
  const style = useAnimatedStyle(() => ({ width: `${Math.min(1, Math.max(0, fill.value)) * 100}%` }));
  return (
    <View style={[styles.track, { backgroundColor: colors.surfaceSunken }]}>
      <Animated.View style={[styles.trackFill, { backgroundColor: colors.violet }, style]} />
    </View>
  );
}

/** Morphing progress bars of a multi-step form. */
export function ProgressSteps({ step, total, label }: { step: number; total: number; label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ now: step + 1, min: 1, max: total }} style={styles.progress}>
      {Array.from({ length: total }, (_, i) => (
        <ProgressBar key={i} filled={i <= step} />
      ))}
    </View>
  );
}

/** A tappable row that shows the current value of a picker. */
export function PickerRow({ icon, label, value, placeholder, onPress, onClear, clearLabel, testID }: { icon: IconName; label: string; value: string | null; placeholder: string; onPress: () => void; onClear?: () => void; clearLabel?: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.picker, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
      <PressableScale
        testID={testID}
        kind="card"
        onPress={() => {
          haptics.tick();
          onPress();
        }}
        accessibilityLabel={`${label}, ${value ?? placeholder}`}
        style={styles.pickerPress}>
        <Icon name={icon} size={20} color={value ? colors.violet : colors.textTertiary} />
        <Text variant="body" weight={600} tone={value ? 'primary' : 'tertiary'} numberOfLines={2} style={styles.flex}>
          {value ?? placeholder}
        </Text>
        {!value || !onClear ? <Icon name="chevron-forward" size={18} color={colors.textTertiary} /> : null}
      </PressableScale>
      {value && onClear ? (
        <PressableScale haptic="tick" onPress={onClear} accessibilityLabel={clearLabel ?? label} style={styles.clear}>
          <Icon name="close-circle" size={20} color={colors.textTertiary} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { paddingHorizontal: space[4], paddingBottom: space[7], gap: space[5] },
  footer: { paddingHorizontal: space[4], paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth, gap: space[2] },
  label: { marginBottom: space[1] + 2 },
  hint: { marginBottom: space[2] },
  error: { marginTop: space[1] },
  choices: { gap: space[2] },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, borderWidth: 1.5, padding: space[3], minHeight: 56 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  stepButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 48, textAlign: 'center' },
  progress: { flexDirection: 'row', gap: space[1], paddingHorizontal: space[4], paddingBottom: space[3] },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  trackFill: { height: 6, borderRadius: 3 },
  picker: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, borderWidth: 1.5, minHeight: 52 },
  pickerPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], minHeight: 52, paddingVertical: space[2] },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
