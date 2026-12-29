import { useEffect, useMemo, useState, type ComponentRef, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { radius, space, type CategoryChip, type SearchResults, type Suggestion } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { queryClient } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFor } from '@/theme/fonts';
import { useT } from '@/i18n/useT';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useNearMe } from '@/location/useNearMe';
import { useOffline } from '@/hooks/useOffline';
import { parseLink } from '@/linking/parse';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { SectionHeader } from '@/ui/SectionHeader';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { EventCard } from '@/cards/EventCard';
import { UserRow, VenueRow } from '@/cards/cards';
import { CategoryStrip } from '@/features/discovery/CategoryStrip';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { CardSkeletons, PageFooter } from '@/features/discovery/listBits';
import { openCommunity, openEvent, openExplore, openMap, openOrganizer, openUser, openVenue } from '@/features/discovery/nav';
import { CommunityRow, OrganizerRow, SuggestionRow } from '@/features/discovery/searchRows';
import { useRecentSearches } from '@/features/discovery/useRecentSearches';

const TABS = ['all', 'events', 'places', 'communities', 'people', 'organizers'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL = {
  all: 'discovery.search.tabAll', events: 'discovery.search.tabEvents', places: 'discovery.search.tabPlaces',
  communities: 'discovery.search.tabCommunities', people: 'discovery.search.tabPeople', organizers: 'discovery.search.tabOrganizers',
} as const;

export default function SearchScreen() {
  const params = useLocalSearchParams<{ q?: string; tab?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const { slug, city } = useCurrentCity();
  const [input, setInput] = useState(params.q ?? '');
  const [submitted, setSubmitted] = useState((params.q ?? '').trim());
  const [debounced, setDebounced] = useState(input.trim());
  const [tab, setTab] = useState<Tab>(TABS.includes(params.tab as Tab) ? (params.tab as Tab) : 'all');
  const recent = useRecentSearches();
  const [ref, setRef] = useState<ComponentRef<typeof TextInput> | null>(null);
  const text = input.trim();

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const submit = (query: string, nextTab: Tab = tab) => {
    const q = query.trim();
    if (!q) return;
    Keyboard.dismiss();
    setInput(q);
    setSubmitted(q);
    setTab(nextTab);
    recent.add(q);
    track('search_performed', { surface: 'search', props: { length: q.length, tab: nextTab } });
  };

  const suggesting = text.length > 0 && text !== submitted;
  const browsingCommunities = !text && tab === 'communities';

  const onSuggestion = (s: Suggestion) => {
    Keyboard.dismiss();
    if (s.type === 'query') return submit(s.label, 'all');
    if (s.type === 'location') return submit(s.label, 'places');
    if (s.type === 'category') {
      const category = /category=([^&]+)/.exec(s.path ?? '')?.[1];
      return openExplore({ category: category ? decodeURIComponent(category) : undefined, segment: 'events' });
    }
    const route = s.path ? parseLink(s.path) : null;
    recent.add(s.label);
    if (route) router.push(route as Href);
    else submit(s.label, 'all');
  };

  const back = () => {
    // Communities browsing opened from the start view goes back to it first.
    if (browsingCommunities && params.tab !== 'communities') setTab('all');
    else if (router.canGoBack()) router.back();
    else router.replace('/home' as Href);
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <IconButton icon="arrow-back" label={t('common.back')} onPress={back} />
        <View style={[styles.field, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          <Icon name="search" size={18} color={colors.textSecondary} />
          <TextInput
            ref={setRef}
            testID="search-input"
            value={input}
            onChangeText={(value) => {
              setInput(value);
              if (!value.trim()) setSubmitted('');
            }}
            onSubmitEditing={() => submit(input, 'all')}
            autoFocus={!params.q && params.tab !== 'communities'}
            returnKeyType="search"
            autoCorrect={false}
            placeholder={t('discovery.search.placeholder')}
            placeholderTextColor={colors.textTertiary}
            cursorColor={colors.violet}
            selectionColor={colors.violet}
            accessibilityLabel={t('discovery.search.placeholder')}
            maxFontSizeMultiplier={1.4}
            maxLength={100}
            style={[styles.input, { color: colors.text, fontFamily: fontFor(lang, 600) }]}
          />
          {input ? (
            <IconButton
              icon="close-circle"
              label={t('discovery.search.clear')}
              color={colors.textTertiary}
              onPress={() => {
                setInput('');
                setSubmitted('');
                ref?.focus();
              }}
            />
          ) : null}
        </View>
      </View>

      {suggesting ? (
        <Suggestions query={debounced} city={slug} lang={lang} typed={text} onSearch={() => submit(text, 'all')} onPick={onSuggestion} />
      ) : submitted || browsingCommunities ? (
        <View style={styles.fill}>
          {submitted ? <Tabs value={tab} onChange={setTab} /> : null}
          <Results query={submitted} tab={tab} city={slug} cityName={cityDisplayName(city, lang)} onTab={setTab} />
        </View>
      ) : (
        <Start recent={recent} onSearch={(q) => submit(q, 'all')} onCommunities={() => setTab('communities')} />
      )}
    </View>
  );
}

function Tabs({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  const { t } = useT();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.chips} accessibilityRole="tablist">
      {TABS.map((tab) => (
        <Chip key={tab} testID={`search-tab-${tab}`} label={t(TAB_LABEL[tab])} selected={value === tab} onPress={() => onChange(tab)} />
      ))}
    </ScrollView>
  );
}

function Suggestions({ query, city, lang, typed, onSearch, onPick }: { query: string; city: string | null; lang: string; typed: string; onSearch: () => void; onPick: (s: Suggestion) => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const suggest = useQuery({
    queryKey: ['suggest', query, city, lang],
    queryFn: () => api.search.suggest(query, city ?? undefined),
    enabled: query.length > 0,
    placeholderData: (previous) => previous,
  });
  return (
    <FlatList
      keyboardShouldPersistTaps="always"
      data={suggest.data ?? []}
      keyExtractor={(s, i) => `${s.type}-${s.label}-${i}`}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <PressableScale testID="search-submit" kind="card" haptic="tick" onPress={onSearch} accessibilityLabel={t('discovery.search.searchFor', { query: typed })} style={styles.searchFor}>
          <Icon name="search" size={20} color={colors.violet} />
          <Text variant="bodyStrong" tone="violet" numberOfLines={1} style={styles.flex}>
            {t('discovery.search.searchFor', { query: typed })}
          </Text>
          {suggest.isFetching ? <ActivityIndicator size="small" color={colors.violet} /> : null}
        </PressableScale>
      }
      renderItem={({ item }) => (
        <Animated.View entering={FadeIn.duration(120)}>
          <SuggestionRow suggestion={item} onPress={() => onPick(item)} />
        </Animated.View>
      )}
    />
  );
}

function Start({ recent, onSearch, onCommunities }: { recent: ReturnType<typeof useRecentSearches>; onSearch: (q: string) => void; onCommunities: () => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const meta = useMeta();
  const insets = useSafeAreaInsets();
  const categories: CategoryChip[] = (meta.data?.categories ?? []).map((c) => ({ id: c.id, name: c.names[lang], color: c.color, icon: c.icon }));
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.start, { paddingBottom: insets.bottom + space[8] }]}>
      {recent.items.length > 0 ? (
        <View>
          <View style={styles.recentHead}>
            <Text variant="subsection" accessibilityRole="header" style={styles.flex}>
              {t('discovery.search.recent')}
            </Text>
            <PressableScale haptic="tick" onPress={recent.clear} accessibilityLabel={t('discovery.search.clearAll')} style={styles.textButton}>
              <Text variant="meta" tone="violet">
                {t('discovery.search.clearAll')}
              </Text>
            </PressableScale>
          </View>
          {recent.items.map((q, i) => (
            <Animated.View key={q} entering={FadeInDown.delay(Math.min(i, 8) * 30)} style={styles.recentRow}>
              <PressableScale kind="card" haptic="tick" onPress={() => onSearch(q)} accessibilityLabel={q} style={styles.recentPress}>
                <Icon name="time-outline" size={18} color={colors.textSecondary} />
                <Text numberOfLines={1} style={styles.flex}>
                  {q}
                </Text>
              </PressableScale>
              <IconButton icon="close" size={18} color={colors.textTertiary} label={t('discovery.search.removeRecent', { query: q })} onPress={() => recent.remove(q)} />
            </Animated.View>
          ))}
        </View>
      ) : (
        <View style={styles.intro}>
          <Icon name="sparkles" size={28} color={colors.violet} />
          <Text variant="section" accessibilityRole="header" align="center">
            {t('discovery.search.startTitle')}
          </Text>
          <Text tone="secondary" align="center" variant="secondary">
            {t('discovery.search.startBody')}
          </Text>
        </View>
      )}
      {categories.length ? (
        <View style={styles.bleed}>
          <SectionHeader title={t('discovery.search.browse')} />
          <CategoryStrip rows={2} categories={categories} onPress={(category) => openExplore({ category, segment: 'events' })} />
        </View>
      ) : null}
      <View style={styles.row}>
        <Chip icon="people-outline" label={t('discovery.search.tabCommunities')} onPress={onCommunities} />
        <Chip icon="map-outline" label={t('discovery.home.map')} onPress={() => openMap()} />
      </View>
    </ScrollView>
  );
}

function Results({ query, tab, city, cityName, onTab }: { query: string; tab: Tab; city: string | null; cityName: string; onTab: (t: Tab) => void }) {
  const { t, tp, lang } = useT();
  const insets = useSafeAreaInsets();
  const userId = useSession().user?.id ?? '';
  const near = useNearMe();
  const offline = useOffline();
  const coords = near.coords;
  const effective: Tab = query ? tab : 'communities';
  const overviewTypes = effective === 'people' ? (['users'] as const) : effective === 'organizers' ? (['organizers'] as const) : undefined;

  const overview = useQuery({
    queryKey: ['search', query, city, lang, userId, effective === 'all' ? 'all' : effective, coords?.lat ?? null, coords?.lng ?? null],
    queryFn: async () => {
      const result = await api.search.all({
        q: query,
        city: city ?? undefined,
        types: overviewTypes ? [...overviewTypes] : undefined,
        limit: overviewTypes ? 20 : 5,
        ...(coords ?? {}),
      });
      void queryClient.invalidateQueries({ queryKey: ['searchHistory'] });
      return result;
    },
    enabled: Boolean(query) && (effective === 'all' || effective === 'people' || effective === 'organizers'),
  });

  const events = useInfiniteQuery({
    queryKey: ['search-events', query, city, lang, userId, coords],
    queryFn: ({ pageParam }) => api.events.list({ q: query, city: city ?? undefined, cursor: pageParam, ...(coords ?? {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: effective === 'events',
  });
  const places = useInfiniteQuery({
    queryKey: ['search-places', query, city, lang, coords],
    queryFn: ({ pageParam }) => api.venues.list({ q: query, city: city ?? undefined, cursor: pageParam, ...(coords ?? {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: effective === 'places',
  });
  const communities = useInfiniteQuery({
    queryKey: ['search-communities', query, city, lang, userId],
    queryFn: ({ pageParam }) => api.communities.list({ q: query || undefined, city: city ?? undefined, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: effective === 'communities',
  });

  const paged = effective === 'events' ? events : effective === 'places' ? places : effective === 'communities' ? communities : null;
  const active = paged ?? overview;
  const bottom = { paddingBottom: insets.bottom + space[8] };

  const rows = useMemo<{ key: string; node: ReactElement }[]>(() => {
    if (effective === 'events') {
      return (events.data?.pages.flatMap((p) => p.items) ?? []).map((e) => ({
        key: e.id,
        node: <EventCard event={e} variant="compact" surface="search" onPress={() => openEvent(e, 'search')} />,
      }));
    }
    if (effective === 'places') {
      return (places.data?.pages.flatMap((p) => p.items) ?? []).map((v) => ({
        key: v.id,
        node: <VenueRow venue={v} surface="search" onPress={() => openVenue(v, 'search')} />,
      }));
    }
    if (effective === 'communities') {
      return (communities.data?.pages.flatMap((p) => p.items) ?? []).map((c) => ({
        key: c.id,
        node: <CommunityRow community={c} onPress={() => openCommunity(c.citySlug, c.slug)} />,
      }));
    }
    if (effective === 'people') {
      return (overview.data?.users ?? []).map((u) => ({ key: u.id, node: <UserRow user={u} onPress={() => openUser(u.username)} /> }));
    }
    if (effective === 'organizers') {
      return (overview.data?.organizers ?? []).map((o) => ({ key: o.id, node: <OrganizerRow organizer={o} onPress={() => openOrganizer(o.slug)} /> }));
    }
    return [];
  }, [effective, events.data, places.data, communities.data, overview.data]);

  const count = effective === 'all' ? resultCount(overview.data) : rows.length;

  const status =
    active.isPending && !offline ? (
      <CardSkeletons compact count={5} />
    ) : active.isError || (active.isPending && offline) ? (
      offline ? (
        <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={() => void active.refetch()} />
      ) : (
        <ErrorState title={t('discovery.search.errorTitle')} onRetry={() => void active.refetch()} />
      )
    ) : count === 0 ? (
      query ? (
        <EmptyState illustration="no-results" title={t('discovery.search.noResultsTitle', { query })} body={t('discovery.search.noResultsBody')} />
      ) : (
        <EmptyState illustration="no-communities" title={t('explore.emptyTitle')} body={t('discovery.search.startBody')} />
      )
    ) : null;

  if (effective === 'all') {
    return (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.all, bottom]}>
        {status ?? <Overview results={overview.data!} onTab={onTab} />}
      </ScrollView>
    );
  }

  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={status ? [] : rows}
      keyExtractor={(row) => row.key}
      renderItem={({ item }) => <View style={styles.resultRow}>{item.node}</View>}
      ListHeaderComponent={
        !query ? (
          <Text variant="section" accessibilityRole="header" style={styles.browseTitle}>
            {t('discovery.search.communities', { city: cityName })}
          </Text>
        ) : !status && !paged?.hasNextPage ? (
          <Text variant="caption" tone="tertiary" style={styles.count} accessibilityLiveRegion="polite">
            {tp('discovery.search.results', count)}
          </Text>
        ) : undefined
      }
      ListEmptyComponent={status ?? undefined}
      ListFooterComponent={
        paged ? (
          <PageFooter
            show={rows.length > 0}
            loading={paged.isFetchingNextPage}
            failed={paged.isFetchNextPageError}
            hasMore={Boolean(paged.hasNextPage)}
            onRetry={() => void paged.fetchNextPage()}
          />
        ) : undefined
      }
      onEndReached={() => {
        if (paged?.hasNextPage && !paged.isFetchingNextPage && !paged.isFetchNextPageError) void paged.fetchNextPage();
      }}
      onEndReachedThreshold={0.6}
      contentContainerStyle={[styles.list, bottom]}
    />
  );
}

function resultCount(r: SearchResults | undefined): number {
  if (!r) return 0;
  return r.events.length + r.venues.length + r.communities.length + r.users.length + r.organizers.length + r.locations.length;
}

function Overview({ results, onTab }: { results: SearchResults; onTab: (t: Tab) => void }) {
  const { t, tp } = useT();
  const section = (title: string, tab: Tab, children: ReactElement[]) =>
    children.length ? (
      <Animated.View entering={FadeIn.duration(220)} style={styles.overviewSection}>
        <View style={styles.bleed}>
          <SectionHeader title={title} onSeeAll={() => onTab(tab)} />
        </View>
        {children}
      </Animated.View>
    ) : null;
  return (
    <>
      {results.locations.length ? (
        <View style={styles.overviewSection}>
          <Text variant="section" accessibilityRole="header">
            {t('discovery.search.areas')}
          </Text>
          <View style={styles.row}>
            {results.locations.map((l) => (
              <Chip
                key={`${l.citySlug}-${l.name}`}
                icon="location-outline"
                label={`${l.name} · ${tp('discovery.search.placesCount', l.venueCount)}`}
                onPress={() => openMap({ mode: 'places', lat: l.center.lat, lng: l.center.lng })}
              />
            ))}
          </View>
        </View>
      ) : null}
      {section(
        t('discovery.search.tabEvents'),
        'events',
        results.events.map((e) => <EventCard key={e.id} event={e} variant="compact" surface="search" onPress={() => openEvent(e, 'search')} />),
      )}
      {section(
        t('discovery.search.tabPlaces'),
        'places',
        results.venues.map((v) => <VenueRow key={v.id} venue={v} surface="search" onPress={() => openVenue(v, 'search')} />),
      )}
      {section(
        t('discovery.search.tabCommunities'),
        'communities',
        results.communities.map((c) => <CommunityRow key={c.id} community={c} onPress={() => openCommunity(c.citySlug, c.slug)} />),
      )}
      {section(
        t('discovery.search.tabPeople'),
        'people',
        results.users.map((u) => <UserRow key={u.id} user={u} onPress={() => openUser(u.username)} />),
      )}
      {section(
        t('discovery.search.tabOrganizers'),
        'organizers',
        results.organizers.map((o) => <OrganizerRow key={o.id} organizer={o} onPress={() => openOrganizer(o.slug)} />),
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[2], paddingVertical: space[2] },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.pill, borderWidth: 1, paddingLeft: space[4], minHeight: 48 },
  input: { flex: 1, minHeight: 46, fontSize: 16, paddingVertical: 0 },
  tabs: { flexGrow: 0 },
  chips: { paddingHorizontal: space[4], gap: space[2], paddingBottom: space[2] },
  list: { paddingHorizontal: space[4] },
  searchFor: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 52 },
  start: { paddingHorizontal: space[4], gap: space[6], paddingTop: space[2] },
  bleed: { marginHorizontal: -space[4] },
  recentHead: { flexDirection: 'row', alignItems: 'center' },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space[2] },
  recentRow: { flexDirection: 'row', alignItems: 'center' },
  recentPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 },
  intro: { alignItems: 'center', gap: space[2], paddingVertical: space[5] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  all: { paddingHorizontal: space[4], gap: space[6], paddingTop: space[2] },
  overviewSection: { gap: space[2] },
  resultRow: { paddingVertical: space[2] },
  browseTitle: { paddingVertical: space[2] },
  count: { paddingVertical: space[1] },
});
