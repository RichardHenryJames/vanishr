'use client';

import type { CommunitySummary, Page } from '@irl/shared';
import { Plus, Search } from 'lucide-react';
import { useId, useState } from 'react';
import { CommunityCard } from '@/components/cards/SocialCards';
import { cityDisplayName, useCityOptions, useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Badge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { TextInput } from '@/components/ui/Form';
import { ApiIcon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { usePaged } from '../lib/paged';
import { useDebounced } from '../ui/EntitySearch';
import { CardsSkeleton, LoadMore } from '../ui/Layout';

export function CommunitiesView({ initial, mine, citySlug }: { initial: Page<CommunitySummary> | null; mine: CommunitySummary[] | null; citySlug: string }) {
  const { t, locale } = useI18n();
  const { city } = useMeta();
  const { status } = useSession();
  const localName = useLocalName();
  const searchId = useId();
  const [value, setValue] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const { categories } = useCityOptions(citySlug, [category ?? undefined]);
  const q = useDebounced(value.trim());
  const filtered = q !== '' || category !== null;
  const list = usePaged({
    queryKey: ['communities', citySlug, q, category, status],
    fetch: (cursor) => browserApi().communities.list({ city: citySlug, q: q || undefined, category: category ?? undefined, cursor }),
    initial: filtered ? null : initial,
  });
  const myIds = new Set((mine ?? []).map((c) => c.id));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t('social.communities.title')}
        subtitle={t('social.communities.subtitle', { city: cityDisplayName(city, locale) })}
        actions={
          <LinkButton href="/create?type=community" leading={<Plus size={18} aria-hidden="true" />}>
            {t('social.communities.new')}
          </LinkButton>
        }
      />

      {mine && mine.length > 0 && !filtered ? (
        <section>
          <SectionHeader title={t('social.communities.yours')} />
          <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((community) => (
              <li key={community.id} className="relative">
                <CommunityCard community={community} />
                {community.me?.status === 'pending' ? (
                  <Badge tone="violet" className="absolute end-2 top-2">
                    {t('social.communities.requested')}
                  </Badge>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <SectionHeader title={t('social.communities.discover', { city: cityDisplayName(city, locale) })} className="mb-0" />
        <div className="relative">
          <label htmlFor={searchId} className="sr-only">
            {t('social.communities.search')}
          </label>
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-fg-3" />
          <TextInput id={searchId} type="search" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('social.communities.search')} className="ps-11" />
        </div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0">
          <Chip mode="single" selected={category === null} onSelectedChange={() => setCategory(null)} className="shrink-0">
            {t('social.communities.all')}
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} mode="single" selected={category === c.id} onSelectedChange={(on) => setCategory(on ? c.id : null)} icon={<ApiIcon name={c.icon} size={16} />} className="shrink-0">
              {localName(c.names)}
            </Chip>
          ))}
        </div>
        <div aria-live="polite">
          {list.isPending ? (
            <CardsSkeleton />
          ) : list.isError && list.items.length === 0 ? (
            <ErrorState compact onRetry={() => void list.refetch()} />
          ) : list.items.length === 0 ? (
            filtered ? (
              <EmptyState art="no-results" title={t('social.communities.noMatch')} body={t('social.communities.noMatchBody')} />
            ) : (
              <EmptyState art="no-communities" title={t('social.communities.emptyTitle')} body={t('social.communities.emptyBody')} action={<LinkButton href="/create?type=community">{t('social.communities.new')}</LinkButton>} />
            )
          ) : (
            <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.items
                .filter((c) => filtered || !myIds.has(c.id))
                .map((community) => (
                  <li key={community.id}>
                    <CommunityCard community={community} />
                  </li>
                ))}
            </ul>
          )}
        </div>
        <LoadMore hasMore={list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
      </section>
    </div>
  );
}
