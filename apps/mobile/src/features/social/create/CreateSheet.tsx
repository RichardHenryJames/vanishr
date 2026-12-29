import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { requireSignIn } from '@/auth/gate';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { go } from '../kit/nav';

export interface CreateSheetProps {
  visible: boolean;
  onClose: () => void;
}

const ACTIONS = [
  { key: 'event', path: '/create/event', icon: 'calendar', title: 'create.event', body: 'create.eventSub' },
  { key: 'plan', path: '/create/plan', icon: 'people', title: 'create.plan', body: 'create.planSub' },
  { key: 'community', path: '/create/community', icon: 'planet', title: 'create.community', body: 'create.communitySub' },
  { key: 'going', path: '/create/going', icon: 'walk', title: 'create.going', body: 'create.goingSub' },
] as const satisfies readonly { key: string; path: string; icon: IconName; title: string; body: string }[];

/** Quick actions behind the Create tab. The social screens fill it in; the tab bar only relies on these props. */
export function CreateSheet({ visible, onClose }: CreateSheetProps) {
  const { colors } = useTheme();
  const { t } = useT();
  const reduced = useReducedMotionPref();
  const tints = [colors.accentSoft, colors.violetSoft, colors.surfaceSunken, colors.accentSoft];
  return (
    <Sheet visible={visible} onClose={onClose} title={t('create.sheetTitle')}>
      <View style={styles.grid}>
        {ACTIONS.map((a, i) => (
          <Animated.View
            key={a.key}
            entering={reduced ? undefined : ZoomIn.delay(60 + i * 45).springify().damping(14).stiffness(190)}
            style={styles.cell}>
            <PressableScale
              testID={`create-${a.key}`}
              kind="card"
              haptic="toggle"
              onPress={() => {
                onClose();
                requireSignIn('create', () => go(a.path));
              }}
              accessibilityLabel={`${t(a.title)}. ${t(a.body)}`}
              style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.icon, { backgroundColor: a.key === 'going' ? colors.accent : tints[i] }]}>
                <Icon name={a.icon} size={24} color={a.key === 'going' ? colors.textOnAccent : colors.text} />
              </View>
              <Text variant="bodyStrong" numberOfLines={2}>
                {t(a.title)}
              </Text>
              <Text variant="caption" tone="secondary" numberOfLines={3}>
                {t(a.body)}
              </Text>
            </PressableScale>
          </Animated.View>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], paddingTop: space[1], paddingBottom: space[2] },
  cell: { flexBasis: '45%', flexGrow: 1 },
  tile: { flex: 1, borderRadius: radius.card, borderWidth: 1, padding: space[3], gap: space[1], minHeight: 132 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: space[1] },
});
