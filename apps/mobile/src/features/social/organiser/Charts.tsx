import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import { space, compactCount } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { PressableScale } from '@/motion/PressableScale';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

function Bar({ ratio, color, track, height, index }: { ratio: number; color: string; track: string; height: number; index: number }) {
  const reduced = useReducedMotionPref();
  const [width, setWidth] = useState(0);
  const value = useSharedValue(0);
  useEffect(() => {
    const target = width * Math.max(0, Math.min(1, ratio));
    value.set(reduced ? target : withDelay(index * 60, withSpring(target, spring.gentle)));
  }, [ratio, width, reduced, index, value]);
  const props = useAnimatedProps(() => ({ width: Math.max(0, value.value) }));
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Rect x={0} y={0} width={width} height={height} rx={height / 2} fill={track} />
          <AnimatedRect x={0} y={0} height={height} rx={height / 2} fill={color} animatedProps={props} />
        </Svg>
      ) : null}
    </View>
  );
}

export interface FunnelStep {
  label: string;
  value: number;
}

/** Horizontal bars from seen to going, each relative to the largest step. */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const { colors } = useTheme();
  const { t } = useT();
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <View style={styles.list}>
      {steps.map((s, i) => (
        <View key={s.label} accessible accessibilityLabel={t('social.analytics.chartLabel', { label: s.label, value: s.value })} style={styles.step}>
          <View style={styles.line}>
            <Text variant="caption" tone="secondary" style={styles.flex}>
              {s.label}
            </Text>
            <Text variant="meta">{compactCount(s.value)}</Text>
          </View>
          <Bar ratio={s.value / max} color={i === steps.length - 1 ? colors.accent : colors.violet} track={colors.surfaceSunken} height={14} index={i} />
        </View>
      ))}
    </View>
  );
}

/** Opened (violet) against going (lime) for one event; tappable when the event has a public page. */
export function EventBars({ title, views, going, max, index, onPress }: { title: string; views: number; going: number; max: number; index: number; onPress?: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const label = `${title}. ${t('social.analytics.views')}: ${views}. ${t('social.analytics.going')}: ${going}`;
  const content = (
    <>
      <View style={styles.pair}>
        <Text variant="meta" numberOfLines={2} style={styles.flex}>
          {title}
        </Text>
        {onPress ? <Icon name="chevron-forward" size={16} color={colors.textTertiary} /> : null}
      </View>
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Bar ratio={views / max} color={colors.violet} track={colors.surfaceSunken} height={10} index={index} />
        </View>
        <Text variant="caption" tone="secondary" style={styles.value}>
          {compactCount(views)}
        </Text>
      </View>
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Bar ratio={going / max} color={colors.accent} track={colors.surfaceSunken} height={10} index={index} />
        </View>
        <Text variant="caption" tone="secondary" style={styles.value}>
          {compactCount(going)}
        </Text>
      </View>
    </>
  );
  return onPress ? (
    <PressableScale kind="card" onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={styles.event}>
      {content}
    </PressableScale>
  ) : (
    <View accessible accessibilityLabel={label} style={styles.event}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: space[3] },
  step: { gap: 4 },
  event: { gap: 4, minHeight: 44, justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center' },
  pair: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  value: { width: 40, textAlign: 'right' },
});
