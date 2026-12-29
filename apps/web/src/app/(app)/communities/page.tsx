import type { Metadata } from 'next';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { CommunitiesView } from '@/features/social/communities/CommunitiesView';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity } from '@/lib/city';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const [{ t }, city] = await Promise.all([getI18n(), getCity()]);
  const title = `${t('social.communities.title')} · ${city.name}`;
  return { title, description: t('social.communities.subtitle', { city: city.name }), alternates: { canonical: '/communities' } };
}

export default async function CommunitiesPage() {
  const [{ locale }, city, session] = await Promise.all([getI18n(), getCity(), getSession()]);
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
  const [list, mine] = await Promise.all([load(() => api.communities.list({ city: city.slug })), session ? load(() => api.me.communities()) : null]);
  if (!list.ok && list.unavailable) return <ErrorState offline action={<RetryButton />} />;
  return <CommunitiesView key={city.slug} citySlug={city.slug} initial={list.ok ? list.data : null} mine={mine?.ok ? mine.data : null} />;
}
