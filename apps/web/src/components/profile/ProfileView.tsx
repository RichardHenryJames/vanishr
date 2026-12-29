'use client';

import type { GoingPlan, Me, ReferralInfo } from '@irl/shared';
import { Copy, Gift, MapPin, Settings } from 'lucide-react';
import { GoingPlanCard } from '@/components/cards/PlaceCards';
import { cityDisplayName, useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { RetryButton } from '@/components/ui/RetryButton';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { NAV } from '@/lib/routes';

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center sm:items-start">
      <dd className="order-1 text-section tabular">{value}</dd>
      <dt className="order-2 text-caption font-bold text-fg-2">{label}</dt>
    </div>
  );
}

export function ProfileView({ initialUser, going, referral }: { initialUser: Me; going: GoingPlan[] | null; referral: ReferralInfo | null }) {
  const { t, tn, locale } = useI18n();
  const { user: live } = useSession();
  const user = live ?? initialUser;
  const { meta, cities, category } = useMeta();
  const localName = useLocalName();
  const toast = useToast();
  const city = cities.find((c) => c.slug === user.citySlug);
  const interests = user.interestIds.map((id) => meta.interests.find((i) => i.id === id)).filter((i) => i !== undefined);

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ tone: 'success', title: t('common.copied') });
    } catch {
      toast({ tone: 'error', title: t('event.shareFailed') });
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col items-center gap-4 rounded-xl bg-raised p-6 text-center shadow-card sm:flex-row sm:text-start">
        <Avatar user={user} size={96} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-headline">{user.displayName}</h1>
          <p className="truncate text-secondary text-fg-2">@{user.username}</p>
          {user.profile.bio ? <p className="mt-2 text-body">{user.profile.bio}</p> : null}
          {city ? (
            <p className="mt-1 flex items-center justify-center gap-1 text-secondary font-bold text-fg-2 sm:justify-start">
              <MapPin size={14} aria-hidden="true" />
              {cityDisplayName(city, locale)}
            </p>
          ) : null}
        </div>
        <dl className="flex gap-8">
          <Stat value={user.counts.followers} label={t('profile.followers')} />
          <Stat value={user.counts.following} label={t('profile.following')} />
        </dl>
        <LinkButton href={NAV.settings} variant="secondary" leading={<Settings size={18} aria-hidden="true" />}>
          {t('profile.settings')}
        </LinkButton>
      </header>

      <section>
        <SectionHeader title={t('profile.interests')} />
        {interests.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {interests.map((i) => (
              <li key={i.id} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-meta font-extrabold">
                {i.categoryId && category(i.categoryId) ? <ApiIcon name={category(i.categoryId)!.icon} size={14} /> : null}
                {localName(i.names)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-secondary text-fg-2">{t('profile.noInterests')}</p>
        )}
      </section>

      <section>
        <SectionHeader title={t('profile.goingTitle')} />
        {going === null ? (
          <ErrorState compact action={<RetryButton />} />
        ) : going.length === 0 ? (
          <EmptyState compact art="nobody-going" title={t('profile.goingEmpty')} body={t('profile.goingEmptyBody')} action={<LinkButton href="/create?type=going">{t('cards.imGoing')}</LinkButton>} />
        ) : (
          <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {going.map((g) => (
              <li key={`${g.venue.id}-${g.entry.date}`}>
                <GoingPlanCard plan={g} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {referral ? (
        <section className="flex flex-col gap-3 rounded-xl bg-inverse p-6 text-inverse-fg sm:flex-row sm:items-center">
          <Gift size={28} aria-hidden="true" className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="text-subsection">{t('profile.referral')}</h2>
            <p className="text-secondary opacity-80">
              {t('profile.referralBody', { code: referral.code })}
              {referral.signups > 0 ? ` ${tn('profile.joined', referral.signups)}` : ''}
            </p>
          </div>
          <Button onClick={() => void copy(referral.link)} leading={<Copy size={18} aria-hidden="true" />}>
            {t('profile.copyLink')}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
