'use client';

import type { PlanPreview } from '@irl/shared';
import { Clock, Lock, ShieldCheck, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { useCity } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { useApiErrorText } from '../lib/errors';
import { planWhen } from './logic';

/** What a friend sees from a shared link: the ballot and the head count, never the member list. */
export function SharedPlanView({ token, preview }: { token: string; preview: PlanPreview }) {
  const { t, tn, locale } = useI18n();
  const { city } = useCity();
  const { status } = useSession();
  const gate = useAuthGate();
  const router = useRouter();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState(false);
  const when = planWhen(preview, preview.timeZone ?? city.timezone, locale);
  const open = preview.status === 'voting' || preview.status === 'finalized';
  const full = preview.memberCount >= preview.maxMembers;

  const join = async () => {
    if (!gate.require(t('social.preview.signInToJoin'))) return;
    setBusy(true);
    try {
      const plan = await browserApi().plans.joinShared(token);
      haptic('success');
      track('plan_joined', { entityType: 'plan', entityId: plan.id });
      router.push(`/plans/${plan.id}`);
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
      setBusy(false);
    }
  };

  return (
    <article className="mx-auto flex max-w-lg flex-col gap-5">
      <header className="flex flex-col items-center gap-3 text-center">
        <Avatar user={preview.host} size={72} />
        <p className="text-body font-bold text-fg-2">{t('social.preview.invited', { name: preview.host.displayName })}</p>
        <h1 className="text-headline md:text-display">{preview.title}</h1>
        {when ? (
          <p className="flex items-center gap-2 text-body font-extrabold">
            <Clock size={18} aria-hidden="true" />
            <span suppressHydrationWarning>{when}</span>
          </p>
        ) : null}
        <Badge tone={preview.status === 'voting' ? 'violet' : preview.status === 'finalized' ? 'success' : 'neutral'}>{t(`cards.planStatus.${preview.status}`)}</Badge>
      </header>

      {preview.options.length > 0 ? (
        <section aria-labelledby="ballot">
          <h2 id="ballot" className="mb-2 text-subsection">
            {t('social.preview.ballot')}
          </h2>
          <ul className="stagger grid grid-cols-2 gap-3">
            {preview.options.map((option, i) => (
              <li key={`${option.title}-${i}`} className="overflow-hidden rounded-card bg-raised shadow-card">
                <div className="relative aspect-[4/3] bg-sunken">
                  {option.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- CDN rendition
                    <img src={option.coverUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <PlaceArt seed={`${token}-${i}`} icon="sparkles" className="absolute inset-0" />
                  )}
                </div>
                <p className="line-clamp-2 p-3 text-secondary font-extrabold">{option.title}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="rounded-card bg-sunken p-4">
        <p className="flex items-center gap-2 text-body font-extrabold">
          <Users size={18} aria-hidden="true" />
          {tn('social.preview.peopleIn', preview.memberCount)}
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={preview.maxMembers} aria-valuenow={preview.memberCount} aria-label={t('social.preview.spots', { count: preview.memberCount, max: preview.maxMembers })}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-700 [transition-timing-function:var(--ease-bouncy)]" style={{ width: `${Math.min(100, (preview.memberCount / preview.maxMembers) * 100)}%` }} />
        </div>
        <p className="mt-2 flex items-center gap-2 text-caption text-fg-2">
          <ShieldCheck size={14} aria-hidden="true" />
          {t('social.preview.privacy')}
        </p>
      </div>

      {preview.joinable ? (
        <div className="flex flex-col gap-2">
          <Button size="lg" full loading={busy} onClick={() => void join()}>
            {t('social.preview.join')}
          </Button>
          {status === 'anonymous' ? <p className="text-center text-caption text-fg-2">{t('social.preview.signInToJoin')}</p> : null}
        </div>
      ) : (
        <p className="flex items-center justify-center gap-2 rounded-card bg-raised p-4 text-center text-body font-extrabold shadow-card">
          <Lock size={18} aria-hidden="true" />
          {!open ? t('social.preview.closed') : full ? t('social.preview.full') : t('social.preview.inviteOnly', { name: preview.host.displayName })}
        </p>
      )}
      {/* Already a member: the same join call simply opens the plan. */}
      {!preview.joinable && status === 'authenticated' && open ? (
        <Button variant="ghost" loading={busy} onClick={() => void join()}>
          {t('social.preview.alreadyIn')}
        </Button>
      ) : null}
      <LinkButton href="/" variant="ghost">
        {t('social.preview.explore')}
      </LinkButton>
    </article>
  );
}
