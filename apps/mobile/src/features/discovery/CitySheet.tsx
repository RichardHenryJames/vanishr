import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { radius, space, type City } from '@irl/shared';
import { api } from '@/api/client';
import { errorMessage } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/EmptyState';
import { haptics } from '@/util/haptics';
import { cityDisplayName, selectCity, useCurrentCity } from './city';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** City picker: live cities switch the app; coming-soon cities take an email for the waitlist. */
export function CitySheet({ visible, onClose, onPicked }: { visible: boolean; onClose: () => void; onPicked?: (city: City) => void }) {
  const { t } = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('discovery.city.title')} snapPoints={[0.75]}>
      <CityList
        onPick={(city) => {
          selectCity(city);
          onPicked?.(city);
          onClose();
        }}
      />
    </Sheet>
  );
}

function CityList({ onPick }: { onPick: (city: City) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const { slug, meta } = useCurrentCity();
  const [waitlist, setWaitlist] = useState<string | null>(null);

  if (meta.isPending && !meta.isPaused) {
    return (
      <View style={styles.list}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} height={52} />
        ))}
      </View>
    );
  }
  if (!meta.data) return <ErrorState title={t('onboarding.cityError')} onRetry={() => void meta.refetch()} />;

  const cities = [...meta.data.cities].filter((c) => c.status !== 'hidden').sort((a, b) => Number(b.status === 'live') - Number(a.status === 'live'));

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
      {cities.map((city) => {
        const selected = city.slug === slug;
        const soon = city.status === 'coming_soon';
        const name = cityDisplayName(city, lang);
        return (
          <View key={city.id}>
            <PressableScale
              testID={`city-${city.slug}`}
              kind="card"
              haptic="selection"
              accessibilityLabel={[name, soon ? t('discovery.city.soonBadge') : null, selected ? t('discovery.city.selected') : null].filter(Boolean).join(', ')}
              accessibilityState={{ selected, expanded: soon ? waitlist === city.slug : undefined }}
              onPress={() => (soon ? setWaitlist(waitlist === city.slug ? null : city.slug) : onPick(city))}
              style={[styles.row, { backgroundColor: selected ? colors.accentSoft : colors.surface, borderColor: selected ? colors.accent : colors.border }]}>
              <Icon name={soon ? 'time-outline' : 'location'} size={20} color={selected ? colors.text : colors.textSecondary} />
              <Text variant="bodyStrong" style={styles.name}>
                {name}
              </Text>
              {soon ? <Badge tone="violet" label={t('discovery.city.soonBadge')} /> : null}
              {selected ? <Icon name="checkmark-circle" size={22} color={colors.violet} /> : null}
            </PressableScale>
            {soon && waitlist === city.slug ? <Waitlist city={city} name={name} /> : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

function Waitlist({ city, name }: { city: City; name: string }) {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!EMAIL.test(email.trim())) {
      setError(t('auth.emailInvalid'));
      return;
    }
    setState('sending');
    setError(null);
    try {
      await api.meta.joinWaitlist(city.slug, email.trim());
      haptics.success();
      setState('done');
    } catch (e) {
      haptics.error();
      setError(errorMessage(e, t('errors.network')));
      setState('idle');
    }
  };

  if (state === 'done') {
    return (
      <Text variant="secondary" tone="success" style={styles.waitlist} accessibilityLiveRegion="polite">
        {t('onboarding.waitlistDone')}
      </Text>
    );
  }
  return (
    <View style={styles.waitlist}>
      <Text variant="bodyStrong" accessibilityRole="header">
        {t('onboarding.waitlistTitle', { city: name })}
      </Text>
      <Text variant="secondary" tone="secondary">
        {t('onboarding.waitlistBody')}
      </Text>
      <TextField
        label={t('onboarding.waitlistEmail')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        error={error}
      />
      <Button size="md" label={t('onboarding.waitlistCta')} loading={state === 'sending'} onPress={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2], paddingBottom: space[6] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 56, borderRadius: radius.card, borderWidth: 1.5, paddingHorizontal: space[4] },
  name: { flex: 1 },
  waitlist: { paddingHorizontal: space[2], paddingTop: space[2], gap: space[2] },
});
