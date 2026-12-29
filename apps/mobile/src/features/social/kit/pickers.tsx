import { useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { radius, space, type City, type EventCard as Event, type Page, type UserSummary, type VenueSummary } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta, useVenueTypeName } from '@/api/meta';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { prefs } from '@/state/prefs';
import { cityName } from '@/state/cities';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { EventCover } from '@/cards/EventCard';
import { eventWhen } from '@/util/dates';
import { haptics } from '@/util/haptics';
import { useDebounced } from './data';
import { errorText } from './errors';
import { FullScreen } from './FullScreen';
import { SearchInput } from './SearchInput';
import { RowsSkeleton } from './states';

/** The city a picker searches: the given one, else the person's city from preferences. */
export function usePickerCity(cityId?: string | null): City | null {
  const meta = useMeta();
  const slug = prefs.use((s) => s.citySlug);
  const user = useSession().user;
  const cities = meta.data?.cities ?? [];
  return cities.find((c) => (cityId ? c.id === cityId : c.slug === (slug ?? user?.citySlug))) ?? cities.find((c) => c.status === 'live') ?? null;
}

function Results<T>({ query, empty, keyFor, render }: { query: { data?: Page<T>; isPending: boolean; isError: boolean; error: unknown; isFetching: boolean; refetch: () => void }; empty: string; keyFor: (item: T) => string; render: (item: T) => ReactNode }) {
  const { t } = useT();
  if (query.isPending) return <RowsSkeleton />;
  if (query.isError) {
    return (
      <View style={styles.message}>
        <Text tone="secondary" align="center">
          {errorText(query.error, t('social.picker.loadFailed'))}
        </Text>
        <Button label={t('common.retry')} variant="secondary" size="md" onPress={() => query.refetch()} />
      </View>
    );
  }
  return (
    <FlatList
      data={query.data?.items ?? []}
      keyExtractor={keyFor}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      renderItem={({ item, index }) => <Entrance index={index}>{render(item)}</Entrance>}
      ListHeaderComponent={query.isFetching ? <ActivityIndicator style={styles.spinner} /> : undefined}
      ListEmptyComponent={
        <Text tone="secondary" align="center" style={styles.message}>
          {empty}
        </Text>
      }
    />
  );
}

function VenueSearch({ city, onPick }: { city: City; onPick: (venue: VenueSummary) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const typeName = useVenueTypeName();
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  const query = useQuery({ queryKey: ['pickVenue', city.slug, q], queryFn: () => api.venues.list({ city: city.slug, q: q || undefined }), placeholderData: keepPreviousData });
  return (
    <View style={styles.fill}>
      <SearchInput testID="picker-search" value={text} onChange={setText} placeholder={t('social.picker.venueSearch', { city: cityName(city, lang) })} autoFocus style={styles.search} />
      <Results
        query={query}
        empty={t('social.picker.venueEmpty')}
        keyFor={(v) => v.id}
        render={(v) => {
          const line = [typeName(v.venueType), v.locality].filter(Boolean).join(' · ');
          return (
            <PressableScale
              kind="card"
              haptic="selection"
              onPress={() => onPick(v)}
              accessibilityLabel={`${v.name}, ${line}`}
              style={styles.row}>
              <View style={styles.thumb}>
                {v.cover ? <Img image={v.cover} size="sm" style={StyleSheet.absoluteFill} showCredit={false} /> : <PlaceArt seed={v.id} venueType={v.venueType} style={StyleSheet.absoluteFill} />}
              </View>
              <View style={styles.fill}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {v.name}
                </Text>
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  {line}
                </Text>
                {v.attribution ? (
                  <Text variant="caption" tone="tertiary" numberOfLines={1}>
                    {v.attribution}
                  </Text>
                ) : null}
              </View>
              <Icon name="add-circle-outline" color={colors.violet} />
            </PressableScale>
          );
        }}
      />
    </View>
  );
}

export function VenuePicker({ visible, onClose, onPick, cityId }: { visible: boolean; onClose: () => void; onPick: (venue: VenueSummary) => void; cityId?: string | null }) {
  const { t } = useT();
  const city = usePickerCity(cityId);
  return (
    <FullScreen visible={visible} onClose={onClose} title={t('social.picker.venueTitle')} testID="venue-picker">
      {city ? (
        <VenueSearch
          city={city}
          onPick={(v) => {
            onPick(v);
            onClose();
          }}
        />
      ) : (
        <RowsSkeleton />
      )}
    </FullScreen>
  );
}

function EventSearch({ city, onPick }: { city: City; onPick: (event: Event) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  const query = useQuery({ queryKey: ['pickEvent', city.slug, q], queryFn: () => api.events.list({ city: city.slug, q: q || undefined, sort: q ? 'relevance' : 'date' }), placeholderData: keepPreviousData });
  return (
    <View style={styles.fill}>
      <SearchInput testID="picker-search" value={text} onChange={setText} placeholder={t('social.picker.eventSearch', { city: cityName(city, lang) })} style={styles.search} />
      <Results
        query={query}
        empty={t('social.picker.eventEmpty')}
        keyFor={(e) => e.id}
        render={(event) => {
          const line = [eventWhen(event.startsAt, event.timezone, lang), event.venue?.name ?? event.locationName].filter(Boolean).join(' · ');
          return (
            <PressableScale kind="card" haptic="selection" onPress={() => onPick(event)} accessibilityLabel={`${event.title}, ${line}`} style={styles.row}>
              <View style={styles.thumb}>
                <EventCover event={event} size="sm" style={StyleSheet.absoluteFill} />
              </View>
              <View style={styles.fill}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {event.title}
                </Text>
                <Text variant="caption" tone="secondary" numberOfLines={2}>
                  {line}
                </Text>
              </View>
              <Icon name="add-circle-outline" color={colors.violet} />
            </PressableScale>
          );
        }}
      />
    </View>
  );
}

export function EventPicker({ visible, onClose, onPick, cityId }: { visible: boolean; onClose: () => void; onPick: (event: Event) => void; cityId?: string | null }) {
  const { t } = useT();
  const city = usePickerCity(cityId);
  return (
    <FullScreen visible={visible} onClose={onClose} title={t('social.picker.eventTitle')} testID="event-picker">
      {city ? (
        <EventSearch
          city={city}
          onPick={(e) => {
            onPick(e);
            onClose();
          }}
        />
      ) : (
        <RowsSkeleton />
      )}
    </FullScreen>
  );
}

const MAX_PICK = 20;

function PeopleSearch({ exclude, onSubmit }: { exclude: string[]; onSubmit: (ids: string[]) => Promise<void> }) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const me = useSession().user;
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const q = useDebounced(text.trim());
  const network = useQuery({
    queryKey: ['pickPeople', me?.id],
    enabled: Boolean(me),
    queryFn: async () => {
      const load = (kind: 'following' | 'followers') => api.request<Page<UserSummary>>('GET', `/v1/users/${encodeURIComponent(me!.id)}/${kind}`, { query: { limit: 50 } });
      const [following, followers] = await Promise.all([load('following'), load('followers')]);
      const byId = new Map<string, UserSummary>();
      [...following.items, ...followers.items].forEach((u) => byId.set(u.id, u));
      return [...byId.values()];
    },
  });
  const search = useQuery({ queryKey: ['pickPeopleSearch', q], enabled: q.length >= 2, queryFn: () => api.search.all({ q, types: ['users'], limit: 20 }), placeholderData: keepPreviousData });

  const needle = q.toLowerCase();
  const fromNetwork = (network.data ?? []).filter((u) => !needle || u.displayName.toLowerCase().includes(needle) || u.username.includes(needle));
  const found = q.length >= 2 ? (search.data?.users ?? []).filter((u) => !fromNetwork.some((n) => n.id === u.id)) : [];
  const people = [...fromNetwork, ...found].filter((u) => u.id !== me?.id && !exclude.includes(u.id));

  const toggle = (id: string) => {
    if (picked.includes(id)) setPicked(picked.filter((p) => p !== id));
    else if (picked.length < MAX_PICK) setPicked([...picked, id]);
    else haptics.warning();
  };

  return (
    <View style={styles.fill}>
      <SearchInput testID="picker-search" value={text} onChange={setText} placeholder={t('social.picker.peopleSearch')} style={styles.search} />
      {network.isPending && me ? (
        <RowsSkeleton />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(u) => u.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          extraData={picked}
          ListEmptyComponent={
            <Text tone="secondary" align="center" style={styles.message}>
              {search.isFetching ? t('common.loading') : t('social.picker.peopleEmpty')}
            </Text>
          }
          renderItem={({ item, index }) => {
            const selected = picked.includes(item.id);
            return (
              <Entrance index={index}>
                <PressableScale
                  haptic="selection"
                  onPress={() => toggle(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={`${item.displayName}, @${item.username}`}
                  style={styles.row}>
                  <Avatar user={item} size={44} />
                  <View style={styles.fill}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {item.displayName}
                    </Text>
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                      @{item.username}
                    </Text>
                  </View>
                  <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={selected ? colors.violet : colors.textTertiary} />
                </PressableScale>
              </Entrance>
            );
          }}
        />
      )}
      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <Text variant="caption" tone="secondary" align="center" accessibilityLiveRegion="polite">
          {picked.length >= MAX_PICK ? t('social.picker.limit', { max: MAX_PICK }) : tp('social.picker.selected', picked.length)}
        </Text>
        <Button
          testID="picker-submit"
          label={picked.length ? tp('social.picker.invite', picked.length) : t('social.plan.invite')}
          disabled={!picked.length}
          loading={sending}
          onPress={() => {
            setSending(true);
            void onSubmit(picked).finally(() => setSending(false));
          }}
        />
      </View>
    </View>
  );
}

export function PeoplePicker({ visible, onClose, title, exclude = [], onSubmit }: { visible: boolean; onClose: () => void; title?: string; exclude?: string[]; onSubmit: (ids: string[]) => Promise<void> }) {
  const { t } = useT();
  return (
    <FullScreen visible={visible} onClose={onClose} title={title ?? t('social.picker.peopleTitle')} testID="people-picker">
      <PeopleSearch exclude={exclude} onSubmit={onSubmit} />
    </FullScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  search: { marginHorizontal: space[4], marginBottom: space[2] },
  list: { paddingHorizontal: space[4], paddingBottom: space[7] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 68, paddingVertical: space[1] },
  thumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' },
  message: { padding: space[6], gap: space[3], alignItems: 'center' },
  spinner: { marginBottom: space[2] },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: space[4], gap: space[2] },
});
