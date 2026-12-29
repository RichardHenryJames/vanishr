import { useEffect, useState } from 'react';
import { BackHandler, Image, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeInRight, useAnimatedStyle, useSharedValue, withSpring, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type City, type MetaResponse } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { track } from '@/analytics/track';
import { session, sessionStore } from '@/auth/session';
import { Aurora } from '@/features/shell/Aurora';
import { WaitlistDialog } from '@/features/shell/WaitlistDialog';
import { useT } from '@/i18n/useT';
import { Entrance } from '@/motion/Entrance';
import { PressableScale } from '@/motion/PressableScale';
import { useReducedMotionPref } from '@/motion/useMotion';
import { spring } from '@/motion/tokens';
import { cityName, sortCities } from '@/state/cities';
import { prefs } from '@/state/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { ErrorState } from '@/ui/EmptyState';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';

type Step = 'welcome' | 'age' | 'city' | 'interests';
const MIN_INTERESTS = 3;

/** First run: a fresh start, 18+, your city, what you're into. About a minute, and every choice can be changed later. */
export default function Onboarding() {
  const onboarded = prefs.use((s) => s.onboardingDone);
  const meta = useMeta();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t, tp } = useT();
  const [skipAge] = useState(() => prefs.get().ageConfirmed);
  const [step, setStep] = useState<Step>('welcome');
  const [blocked, setBlocked] = useState(false);
  const [citySlug, setCitySlug] = useState(() => prefs.get().citySlug);
  const [interests, setInterests] = useState<string[]>(() => prefs.get().interestIds);

  const order: Step[] = skipAge ? ['welcome', 'city', 'interests'] : ['welcome', 'age', 'city', 'interests'];
  const index = order.indexOf(step);
  const previous = index > 0 ? order[index - 1] : undefined;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!previous) return false;
      setStep(previous);
      return true;
    });
    return () => sub.remove();
  }, [previous]);

  if (onboarded) return <Redirect href="/home" />;

  const next = () => setStep(order[Math.min(order.length - 1, index + 1)]!);
  const needed = Math.max(0, Math.min(MIN_INTERESTS, meta.data?.interests.length ?? MIN_INTERESTS) - interests.length);
  const city = meta.data?.cities.find((c) => c.slug === citySlug && c.status === 'live') ?? null;

  const finish = () => {
    track('city_selected', { props: { city: citySlug ?? '' } });
    track('interests_selected', { props: { count: interests.length } });
    track('onboarding_completed');
    haptics.success();
    const signedIn = sessionStore.get().status === 'signedIn';
    // Marking onboarding done re-renders this screen into the redirect to Home.
    prefs.update({ onboardingDone: true, ageConfirmed: true, citySlug, interestIds: interests });
    if (signedIn) {
      api.me
        .setInterests(interests)
        .then(() => api.me.update({ onboardingDone: true, ...(city ? { cityId: city.id } : {}) }))
        .then(session.setUser)
        .catch(() => undefined);
    }
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Aurora />
      <View style={[styles.header, { paddingTop: insets.top + space[2] }]}>
        {previous && !blocked ? <IconButton icon="arrow-back" label={t('common.back')} onPress={() => setStep(previous)} /> : <View style={styles.spacer} />}
        {index > 0 ? <Progress value={index / (order.length - 1)} label={t('onboarding.step', { current: index, total: order.length - 1 })} /> : <View style={styles.fill} />}
        <View style={styles.spacer} />
      </View>

      {step === 'welcome' ? <Welcome onNext={next} /> : null}

      {step === 'age' ? (
        <Animated.View key="age" entering={FadeInRight.duration(280)} style={[styles.step, styles.center, { paddingBottom: insets.bottom + space[5] }]}>
          <Animated.View entering={ZoomIn.delay(80).springify().damping(14)} style={[styles.bigIcon, { backgroundColor: blocked ? colors.dangerSoft : colors.accent }]}>
            <Icon name={blocked ? 'hand-left' : 'shield-checkmark'} size={40} color={blocked ? colors.danger : colors.textOnAccent} />
          </Animated.View>
          <Text variant="headline" align="center" accessibilityRole="header">
            {t('onboarding.ageTitle')}
          </Text>
          <Text tone="secondary" align="center" accessibilityLiveRegion="polite">
            {blocked ? t('onboarding.ageBlocked') : t('onboarding.ageBody')}
          </Text>
          {blocked ? null : (
            <>
              <Text variant="caption" tone="tertiary" align="center">
                {t('onboarding.ageNote')}
              </Text>
              <View style={styles.actions}>
                <Button
                  testID="onboarding-adult"
                  label={t('onboarding.ageConfirm')}
                  onPress={() => {
                    haptics.success();
                    prefs.update({ ageConfirmed: true });
                    next();
                  }}
                />
                <Button
                  label={t('onboarding.ageDecline')}
                  variant="ghost"
                  onPress={() => {
                    haptics.warning();
                    setBlocked(true);
                  }}
                />
              </View>
            </>
          )}
        </Animated.View>
      ) : null}

      {step === 'city' ? (
        <Animated.View key="city" entering={FadeInRight.duration(280)} style={styles.step}>
          <CityStep
            meta={meta.data}
            loading={meta.isPending}
            failed={meta.isError}
            onRetry={() => void meta.refetch()}
            selected={citySlug}
            onSelect={(picked) => setCitySlug(picked.slug)}
          />
          <Footer>
            <Button
              testID="onboarding-city-next"
              label={t('common.continue')}
              disabled={!city}
              onPress={() => {
                prefs.update({ citySlug });
                next();
              }}
            />
          </Footer>
        </Animated.View>
      ) : null}

      {step === 'interests' ? (
        <Animated.View key="interests" entering={FadeInRight.duration(280)} style={styles.step}>
          <InterestStep
            meta={meta.data}
            loading={meta.isPending}
            failed={meta.isError}
            onRetry={() => void meta.refetch()}
            selected={interests}
            onToggle={(id) => setInterests((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(0, 20)))}
          />
          <Footer>
            <Text variant="meta" tone="secondary" align="center" accessibilityLiveRegion="polite">
              {needed > 0 ? tp('onboarding.pickMore', needed) : tp('onboarding.interestsCount', interests.length)}
            </Text>
            <Button testID="onboarding-finish" label={t('onboarding.start')} icon="sparkles" disabled={needed > 0 || !meta.data} onPress={finish} />
          </Footer>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const { t, lang } = useT();
  return (
    <ScrollView contentContainerStyle={[styles.welcome, { paddingBottom: insets.bottom + space[5] }]}>
      <SegmentedControl
        accessibilityLabel={t('onboarding.languageLabel')}
        segments={[
          { value: 'en', label: 'English' },
          { value: 'hi', label: 'हिन्दी' },
        ]}
        value={lang}
        onChange={(value) => prefs.update({ lang: value })}
        style={styles.language}
      />
      <View style={styles.hero}>
        <Animated.View entering={ZoomIn.springify().damping(12).stiffness(160)}>
          <Image
            source={isDark ? require('../../assets/brand/symbol-dark.png') : require('../../assets/brand/symbol-light.png')}
            style={styles.symbol}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(120).springify().damping(18)}>
          <Text variant="display" align="center" accessibilityRole="header">
            {t('onboarding.welcomeTitle')}
          </Text>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(200).springify().damping(18)}>
          <Text tone="secondary" align="center">
            {t('onboarding.welcomeBody')}
          </Text>
        </Animated.View>
        <Animated.View entering={FadeIn.delay(360)} style={styles.tagline}>
          <Text variant="meta" tone="violet" align="center">
            {t('auth.subtitle')}
          </Text>
        </Animated.View>
      </View>
      <View style={styles.actions}>
        <Button testID="onboarding-start" label={t('onboarding.welcomeCta')} onPress={onNext} />
        <Button label={t('onboarding.haveAccount')} variant="ghost" onPress={() => router.push({ pathname: '/auth', params: { reason: 'generic' } })} />
      </View>
    </ScrollView>
  );
}

function CityStep({ meta, loading, failed, onRetry, selected, onSelect }: { meta: MetaResponse | undefined; loading: boolean; failed: boolean; onRetry: () => void; selected: string | null; onSelect: (city: City) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const [waitlist, setWaitlist] = useState<City | null>(null);
  const cities = meta ? sortCities(meta.cities) : [];
  const live = cities.filter((c) => c.status === 'live');
  const soon = cities.filter((c) => c.status === 'coming_soon');

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text variant="headline" accessibilityRole="header">
        {t('onboarding.cityTitle')}
      </Text>
      <Text tone="secondary">{t('onboarding.cityBody')}</Text>
      {failed && !meta ? <ErrorState title={t('onboarding.cityError')} onRetry={onRetry} /> : null}
      {loading && !meta ? (
        <View style={styles.grid}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} height={92} radius={radius.card} style={styles.cell} />
          ))}
        </View>
      ) : null}
      {live.length > 0 ? (
        <>
          <Text variant="label" tone="tertiary" style={styles.group}>
            {t('onboarding.openNow')}
          </Text>
          <View style={styles.grid} accessibilityRole="radiogroup">
            {live.map((city, i) => {
              const active = city.slug === selected;
              const name = cityName(city, lang);
              return (
                <Entrance key={city.id} index={i} style={styles.cell}>
                  <PressableScale
                    testID={`onboarding-city-${city.slug}`}
                    kind="card"
                    haptic="selection"
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    accessibilityLabel={name}
                    onPress={() => onSelect(city)}
                    style={[styles.city, { backgroundColor: active ? colors.accent : colors.surfaceRaised, borderColor: active ? colors.accent : colors.border }]}>
                    <View style={styles.cityTop}>
                      <Icon name="location" size={18} color={active ? colors.textOnAccent : colors.violet} />
                      {active ? (
                        <Animated.View entering={ZoomIn.springify().damping(12)}>
                          <Icon name="checkmark-circle" size={22} color={colors.textOnAccent} />
                        </Animated.View>
                      ) : null}
                    </View>
                    <Text variant="subsection" tone={active ? 'onAccent' : 'primary'} numberOfLines={1} adjustsFontSizeToFit>
                      {name}
                    </Text>
                    {city.nameLocal && city.nameLocal !== name ? (
                      <Text variant="caption" tone={active ? 'onAccent' : 'tertiary'} numberOfLines={1}>
                        {city.nameLocal}
                      </Text>
                    ) : null}
                  </PressableScale>
                </Entrance>
              );
            })}
          </View>
        </>
      ) : null}
      {soon.length > 0 ? (
        <>
          <Text variant="label" tone="tertiary" style={styles.group}>
            {t('onboarding.comingSoon')}
          </Text>
          <View style={styles.chips}>
            {soon.map((city) => (
              <Chip key={city.id} label={cityName(city, lang)} icon="notifications-outline" onPress={() => setWaitlist(city)} />
            ))}
          </View>
        </>
      ) : null}
      {waitlist ? <WaitlistDialog city={waitlist} name={cityName(waitlist, lang)} onClose={() => setWaitlist(null)} /> : null}
    </ScrollView>
  );
}

function InterestStep({ meta, loading, failed, onRetry, selected, onToggle }: { meta: MetaResponse | undefined; loading: boolean; failed: boolean; onRetry: () => void; selected: string[]; onToggle: (id: string) => void }) {
  const { t, lang } = useT();
  const groups = meta
    ? [...meta.categories.map((c) => ({ id: c.id, name: c.names[lang], items: meta.interests.filter((i) => i.categoryId === c.id) })), { id: 'other', name: '', items: meta.interests.filter((i) => !meta.categories.some((c) => c.id === i.categoryId)) }].filter((g) => g.items.length > 0)
    : [];
  let order = 0;

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text variant="headline" accessibilityRole="header">
        {t('onboarding.interestsTitle')}
      </Text>
      <Text tone="secondary">{t('onboarding.interestsBody', { min: MIN_INTERESTS })}</Text>
      {failed && !meta ? <ErrorState title={t('onboarding.interestsError')} onRetry={onRetry} /> : null}
      {loading && !meta ? (
        <View style={styles.chips}>
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} height={44} width={90 + ((i * 37) % 60)} radius={radius.pill} />
          ))}
        </View>
      ) : null}
      {groups.map((group) => (
        <View key={group.id} style={styles.interestGroup}>
          {group.name ? (
            <Text variant="label" tone="tertiary">
              {group.name}
            </Text>
          ) : null}
          <View style={styles.chips}>
            {group.items.map((interest) => {
              const delay = Math.min(order++, 18) * 25;
              return (
                <Animated.View key={interest.id} entering={ZoomIn.delay(delay).springify().damping(14).stiffness(200)}>
                  <Chip testID={`interest-${interest.id}`} label={interest.names[lang]} selected={selected.includes(interest.id)} onPress={() => onToggle(interest.id)} />
                </Animated.View>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function Progress({ value, label }: { value: number; label: string }) {
  const { colors } = useTheme();
  const { t } = useT();
  const reduced = useReducedMotionPref();
  const [width, setWidth] = useState(0);
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.set(reduced ? value * width : withSpring(value * width, spring.gentle));
  }, [value, width, reduced, fill]);
  const style = useAnimatedStyle(() => ({ width: fill.value }));
  return (
    <View style={styles.progressWrap} accessible accessibilityRole="progressbar" accessibilityLabel={`${t('onboarding.progress')}: ${label}`}>
      <View style={[styles.track, { backgroundColor: colors.surfaceSunken }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Animated.View style={[styles.bar, { backgroundColor: colors.accent }, style]} />
      </View>
      <Text variant="caption" tone="tertiary" align="center">
        {label}
      </Text>
    </View>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return <View style={[styles.footer, { paddingBottom: insets.bottom + space[3], backgroundColor: colors.background, borderTopColor: colors.border }]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[3], minHeight: 56, gap: space[2] },
  spacer: { width: 44, height: 44 },
  progressWrap: { flex: 1, gap: 4 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  step: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5], gap: space[3] },
  bigIcon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: space[2] },
  actions: { alignSelf: 'stretch', gap: space[2], marginTop: space[4], maxWidth: 460, width: '100%' },
  welcome: { flexGrow: 1, paddingHorizontal: space[5], paddingTop: space[1] },
  language: { alignSelf: 'center', width: 220 },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[3], paddingVertical: space[6] },
  symbol: { width: 112, height: 112, marginBottom: space[2] },
  tagline: { marginTop: space[2] },
  scroll: { paddingHorizontal: space[5], paddingBottom: space[5], gap: space[2] },
  group: { marginTop: space[3] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], marginTop: space[1] },
  cell: { flexBasis: '45%', flexGrow: 1 },
  city: { borderRadius: radius.card, borderWidth: 1.5, padding: space[3], minHeight: 92, gap: 2 },
  cityTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 22, marginBottom: space[1] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[1] },
  interestGroup: { gap: space[1], marginTop: space[3] },
  footer: { paddingHorizontal: space[5], paddingTop: space[3], gap: space[2], borderTopWidth: StyleSheet.hairlineWidth },
});
