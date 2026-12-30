import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { layout, space } from '@irl/shared';
import { api } from '@/api/client';
import { sessionStore } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import type { TKey } from '@/i18n';
import { PressableScale } from '@/motion/PressableScale';
import { useReducedMotionPref } from '@/motion/useMotion';
import { spring } from '@/motion/tokens';
import { haptics } from '@/util/haptics';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar } from '@/ui/Avatar';
import { GlassFill } from '@/ui/Glass';
import { useTabGlassTarget } from './GlassScene';
import { maxWidths, useSideInset } from '@/ui/layout';

const PILL_WIDTH = 56;
const TABS: Record<string, { icon: IconName; active: IconName; label: TKey }> = {
  home: { icon: 'home-outline', active: 'home', label: 'tabs.home' },
  explore: { icon: 'compass-outline', active: 'compass', label: 'tabs.explore' },
  create: { icon: 'add', active: 'add', label: 'tabs.create' },
  activity: { icon: 'notifications-outline', active: 'notifications', label: 'tabs.activity' },
  profile: { icon: 'person-circle-outline', active: 'person-circle', label: 'tabs.profile' },
};

function useUnreadCount(): number {
  const signedIn = sessionStore.use((s) => s.status === 'signedIn');
  const query = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.notifications.unreadCount(),
    enabled: signedIn,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  return signedIn ? (query.data?.count ?? 0) : 0;
}

/** Room tab screens leave at the end of their scroll so the last item clears the floating bar. */
export function useTabBarSpace(): number {
  return useSafeAreaInsets().bottom + layout.bottomNav + space[2];
}

/**
 * A floating glass bar: five tabs with a pill that slides to the active one, icons that fill when selected, and a lime Create
 * button that rotates into a cross while the quick-action sheet is open.
 */
export function TabBar({ state, emitter, navigateToTab, createOpen, onCreate }: BottomTabBarProps & { createOpen: boolean; onCreate: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotionPref();
  const unread = useUnreadCount();
  const user = sessionStore.use((s) => s.user);
  const [width, setWidth] = useState(0);
  const slot = width / Math.max(1, state.routes.length);
  const x = useSharedValue(0);
  const placed = useRef(false);

  useEffect(() => {
    if (slot <= 0) return;
    const target = state.index * slot + (slot - PILL_WIDTH) / 2;
    if (!placed.current || reduced) x.set(target);
    else x.set(withSpring(target, spring.snappy));
    placed.current = true;
  }, [state.index, slot, reduced, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const glassTarget = useTabGlassTarget();
  const side = useSideInset(maxWidths.bar, space[3]);

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { left: side, right: side, bottom: insets.bottom + space[2], borderColor: colors.border }, glassTarget ? null : { backgroundColor: colors.surfaceRaised }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2 * StyleSheet.hairlineWidth)}>
      {glassTarget ? <GlassFill target={glassTarget} radius={layout.bottomNav / 2} /> : null}
      {slot > 0 ? <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: colors.accentSoft }, pill]} /> : null}
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        if (route.name === 'create') return <CreateButton key={route.key} open={createOpen} onPress={onCreate} />;

        const badge = route.name === 'activity' && unread > 0 ? unread : 0;
        const label = t(tab.label);
        return (
          <PressableScale
            key={route.key}
            testID={`tab-${route.name}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${label}, ${t('shell.unreadBadge', { count: badge })}` : label}
            onPress={() => {
              haptics.tick();
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            style={styles.item}>
            <View style={styles.iconBox}>
              {route.name === 'profile' && user?.avatar ? (
                <View style={[styles.avatarRing, { borderColor: focused ? colors.violet : 'transparent' }]}>
                  <Avatar user={user} size={22} />
                </View>
              ) : (
                <TabIcon focused={focused} icon={tab.icon} active={tab.active} />
              )}
              {badge ? (
                <View style={[styles.badge, { backgroundColor: colors.violet, borderColor: colors.surfaceRaised }]}>
                  <Text variant="caption" weight={800} maxFontSizeMultiplier={1} style={styles.badgeText}>
                    {badge > 9 ? '9+' : badge}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text variant="caption" weight={focused ? 800 : 600} tone={focused ? 'primary' : 'tertiary'} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Outline cross-fades to the filled icon with a small bounce. */
function TabIcon({ focused, icon, active }: { focused: boolean; icon: IconName; active: IconName }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const fill = useSharedValue(focused ? 1 : 0);
  const scale = useSharedValue(1);

  useEffect(() => {
    fill.set(withTiming(focused ? 1 : 0, { duration: reduced ? 0 : 160 }));
    if (focused && !reduced) scale.set(withSequence(withTiming(0.8, { duration: 70 }), withSpring(1, spring.bouncy)));
  }, [focused, reduced, fill, scale]);

  const outline = useAnimatedStyle(() => ({ opacity: 1 - fill.value }));
  const filled = useAnimatedStyle(() => ({ opacity: fill.value }));
  const bounce = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={bounce}>
      <Animated.View style={outline}>
        <Icon name={icon} size={24} color={colors.textTertiary} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, filled]}>
        <Icon name={active} size={24} color={colors.text} />
      </Animated.View>
    </Animated.View>
  );
}

function CreateButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const reduced = useReducedMotionPref();
  const turn = useSharedValue(open ? 1 : 0);
  const bloom = useSharedValue(0);

  useEffect(() => {
    turn.set(reduced ? (open ? 1 : 0) : withSpring(open ? 1 : 0, spring.bouncy));
    if (open && !reduced) {
      bloom.set(0);
      bloom.set(withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }));
    }
  }, [open, reduced, turn, bloom]);

  const rotate = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 135}deg` }] }));
  const ring = useAnimatedStyle(() => ({ opacity: bloom.value === 0 ? 0 : (1 - bloom.value) * 0.7, transform: [{ scale: 1 + bloom.value * 0.7 }] }));

  return (
    <View style={styles.item}>
      <Animated.View pointerEvents="none" style={[styles.bloom, { borderColor: colors.accent }, ring]} />
      <PressableScale
        testID="tab-create"
        haptic="toggle"
        onPress={onPress}
        accessibilityLabel={open ? t('create.closeMenu') : t('create.open')}
        accessibilityState={{ expanded: open }}
        style={[styles.create, { backgroundColor: colors.accent, shadowColor: colors.accent }]}>
        <Animated.View style={rotate}>
          <Icon name="add" size={30} color={colors.textOnAccent} />
        </Animated.View>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', height: layout.bottomNav, borderRadius: layout.bottomNav / 2, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row' },
  pill: { position: 'absolute', left: 0, top: space[2] - 2, width: PILL_WIDTH, height: 32, borderRadius: 16 },
  item: { flex: 1, height: layout.bottomNav, alignItems: 'center', justifyContent: 'center', gap: 2 },
  iconBox: { height: 28, width: 40, alignItems: 'center', justifyContent: 'center' },
  avatarRing: { borderWidth: 2, borderRadius: 16, padding: 1 },
  badge: { position: 'absolute', top: -2, right: 2, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#FFFFFF', fontSize: 10, lineHeight: 13 },
  create: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  bloom: { position: 'absolute', width: 52, height: 52, borderRadius: 26, borderWidth: 3 },
});
