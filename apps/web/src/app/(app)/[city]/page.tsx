import type { Metadata } from 'next';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { requirePageCity } from '@/features/discovery/city';
import { fallbackCityIntro } from '@/features/discovery/content/landing';
import { cityLabel } from '@/features/discovery/content/names';
import { HomeScreen } from '@/features/discovery/home/HomeScreen';
import { itemListLd } from '@/features/discovery/seo';
import { CityRoute } from '@/features/discovery/shared/CityRoute';
import { ComingSoon } from '@/features/discovery/shared/ComingSoon';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import { freshVariant } from '@/lib/fresh';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';

type Params = Promise<{ city: string }>;

const feedFor = async (slug: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  return load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 60, tags: [`home-${slug}`] }).home(slug, undefined, freshVariant()));
};

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city: slug } = await params;
  const [{ city }, { t, locale }] = await Promise.all([requirePageCity(slug), getI18n()]);
  const name = cityLabel(city, locale);
  const title = t('discovery.city.heading', { city: name });
  const live = city.status === 'live';
  const feed = live ? await feedFor(city.slug) : null;
  const description = (feed?.ok && feed.data.city.intro) || fallbackCityIntro(locale, name);
  // A city with nothing to show yet is a thin page.
  const thin = !live || (feed?.ok === true && feed.data.sections.every((s) => s.kind === 'categories' || s.items.length === 0));
  return {
    title,
    description,
    alternates: { canonical: `/${city.slug}` },
    robots: thin ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: `/${city.slug}` },
  };
}

export default async function CityPage({ params }: { params: Params }) {
  const { city: slug } = await params;
  const [{ city }, { t, locale }] = await Promise.all([requirePageCity(slug), getI18n()]);
  if (city.status !== 'live') return <ComingSoon city={city} />;
  const feed = await feedFor(city.slug);
  if (!feed.ok) return <ErrorState offline={feed.unavailable} action={<RetryButton />} />;

  const name = cityLabel(city, locale);
  const site = serverEnv().siteUrl;
  const events = feed.data.sections.flatMap((s) => (s.kind === 'events' ? s.items : []));
  const listed = [...new Map(events.filter((e) => e.confidence === 'confirmed').map((e) => [e.id, e])).values()];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(site, [
            { name: t('nav.home'), path: '/' },
            { name, path: `/${city.slug}` },
          ]),
          itemListLd(site, t('discovery.city.heading', { city: name }), listed.map((e) => ({ name: e.title, path: `/${e.citySlug}/events/${e.slug}` }))),
        ]}
      />
      <CityRoute slug={city.slug} pathFor="/{city}" />
      <HomeScreen key={city.slug} initial={feed.data} variant="city" rotation={freshVariant()} intro={feed.data.city.intro || fallbackCityIntro(locale, name)} />
    </>
  );
}
