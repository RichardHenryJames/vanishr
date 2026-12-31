import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { radius, space, type CommunitySummary } from '@irl/shared';
import { api } from '@/api/client';
import { useCityOptions, useMeta, useShownImage } from '@/api/meta';
import { useSession } from '@/auth/session';
import { requireSignIn } from '@/auth/gate';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { cityName } from '@/state/cities';
import { CommunityCard } from '@/cards/cards';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Chip } from '@/ui/Chip';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { keys } from '@/features/social/kit/keys';
import { useDebounced, useInfinitePage } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText } from '@/features/social/kit/errors';
import { categoryIcon } from '@/features/social/kit/categories';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { SearchInput } from '@/features/social/kit/SearchInput';
import { CardsSkeleton } from '@/features/social/kit/states';
import { usePickerCity } from '@/features/social/kit/pickers';

function YourCommunities({ communities }: { communities: CommunitySummary[] }) {
  const { colors } = useTheme();
  const { t } = useT();
  const shown = useShownImage();
  return (
    <View style={styles.yours}>
      <Text variant="subsection" style={styles.pad} accessibilityRole="header">
        {t('social.community.yours')}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        {communities.map((c, i) => {
          const cover = shown(c.cover);
          return (
            <Entrance key={c.id} index={i} from="right">
              <PressableScale kind="card" onPress={() => go(paths.community(c.citySlug, c.slug))} accessibilityLabel={c.name} style={styles.mine}>
                <View style={[styles.round, { borderColor: c.me?.status === 'pending' ? colors.borderStrong : colors.accent }]}>
                  <View style={styles.roundInner}>
                    {cover ? <Img image={cover} size="sm" style={StyleSheet.absoluteFill} /> : <PlaceArt seed={c.id} categoryId={c.category?.id} style={StyleSheet.absoluteFill} />}
                  </View>
                </View>
                <Text variant="caption" align="center" numberOfLines={2}>
                  {c.name}
                </Text>
                {c.me?.status === 'pending' ? (
                  <Text variant="caption" tone="tertiary" align="center" numberOfLines={1}>
                    {t('social.community.requested')}
                  </Text>
                ) : null}
              </PressableScale>
            </Entrance>
          );
        })}
      </ScrollView>
    </View>
  );
}

export default function Communities() {
  const params = useLocalSearchParams<{ category?: string }>();
  const { t, lang } = useT();
  const signedIn = useSession().status === 'signedIn';
  const meta = useMeta();
  const city = usePickerCity();
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string | null>(params.category ?? null);
  const q = useDebounced(text.trim());
  const citySlug = city?.slug ?? null;
  const { categories } = useCityOptions(citySlug, [category]);

  const list = useInfinitePage(keys.communities(citySlug, q, category), (cursor) => api.communities.list({ city: citySlug ?? undefined, q: q || undefined, category: category ?? undefined, cursor }), {
    enabled: Boolean(citySlug) || meta.isError,
  });
  const mine = useQuery({ queryKey: keys.myCommunities, queryFn: () => api.me.communities(), enabled: signedIn });
  const cityLabel = city ? cityName(city, lang) : '';
  const create = () => requireSignIn('create', () => go('/create/community'));

  const header = (
    <View style={styles.header}>
      {!q && !category && mine.data && mine.data.length > 0 ? <YourCommunities communities={mine.data} /> : null}
      <Text variant="subsection" style={styles.pad} accessibilityRole="header">
        {t('social.community.discover')}
        {cityLabel ? ` · ${cityLabel}` : ''}
      </Text>
    </View>
  );

  return (
    <Screen title={t('social.community.listTitle')} back testID="communities" right={<IconButton icon="add" testID="communities-new" label={t('social.community.new')} onPress={create} />}>
      <SearchInput testID="community-search" value={text} onChange={setText} placeholder={t('social.community.search')} style={styles.search} />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
          <Chip label={t('common.all')} selected={!category} onPress={() => setCategory(null)} />
          {categories.map((c) => (
            <Chip key={c.id} label={c.names[lang]} icon={categoryIcon(c.icon)} selected={category === c.id} onPress={() => setCategory(category === c.id ? null : c.id)} />
          ))}
        </ScrollView>
      </View>
      {list.isPending ? (
        <CardsSkeleton />
      ) : list.isError && !list.items.length ? (
        <ErrorState title={t('social.common.errorTitle')} body={errorText(list.error)} onRetry={() => void list.refetch()} />
      ) : (
        <RefreshList
          data={list.items}
          keyExtractor={(c) => c.id}
          ListHeaderComponent={header}
          onRefresh={() => Promise.all([list.refetch(), mine.refetch()])}
          onEndReached={list.loadMore}
          loadingMore={list.isFetchingNextPage}
          ListEmptyComponent={
            q || category ? (
              <EmptyState compact illustration="no-results" title={t('social.community.searchEmptyTitle')} body={t('social.community.searchEmptyBody')} />
            ) : (
              <EmptyState illustration="no-communities" title={t('social.community.emptyTitle')} body={t('social.community.emptyBody', { city: cityLabel })} actionLabel={t('social.community.new')} onAction={create} />
            )
          }
          ListFooterComponent={
            list.items.length > 0 ? (
              <PressableScale onPress={create} accessibilityLabel={t('social.community.new')} style={styles.startRow}>
                <Icon name="add-circle" size={22} />
                <Text variant="bodyStrong">{t('social.community.new')}</Text>
              </PressableScale>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <Entrance index={index} style={styles.item}>
              <CommunityCard testID={`community-${index}`} community={item} onPress={() => go(paths.community(item.citySlug, item.slug))} />
            </Entrance>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { marginHorizontal: space[4] },
  chips: { gap: space[2], paddingHorizontal: space[4], paddingVertical: space[3] },
  header: { gap: space[3], paddingBottom: space[3] },
  pad: { paddingHorizontal: space[4] },
  yours: { gap: space[2] },
  rail: { gap: space[3], paddingHorizontal: space[4] },
  mine: { width: 84, alignItems: 'center', gap: space[1] },
  round: { width: 72, height: 72, borderRadius: 36, borderWidth: 2.5, padding: 2 },
  roundInner: { flex: 1, borderRadius: radius.pill, overflow: 'hidden' },
  item: { paddingHorizontal: space[4], paddingBottom: space[4] },
  startRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], minHeight: 56 },
});
