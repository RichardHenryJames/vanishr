'use client';

import { ApiError, type City } from '@irl/shared';
import { ArrowLeft, Check, MapPin } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { haptic } from '@/components/motion/haptics';
import { cityDisplayName, useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ErrorState } from '@/components/ui/EmptyState';
import { Checkbox } from '@/components/ui/Form';
import { ApiIcon } from '@/components/ui/Icon';
import { Waitlist } from '@/components/shell/CitySelector';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { COOKIE, writePreferenceCookie } from '@/lib/cookies';
import { isFallbackCity } from '@/lib/meta';

export const MIN_INTERESTS = 3;
const MAX_INTERESTS = 20;

type Step = 'age' | 'city' | 'interests';

/** Age (only when the account has not confirmed it), city (live first, waitlist for the rest), then at least three interests. */
export function OnboardingFlow({ next }: { next: string }) {
  const { t, tn, locale } = useI18n();
  const router = useRouter();
  const { user, setUser } = useSession();
  const { meta, cities, category, degraded } = useMeta();
  const localName = useLocalName();

  const steps = useMemo<Step[]>(() => (user && !user.adultConfirmed ? ['age', 'city', 'interests'] : ['city', 'interests']), [user]);
  const [index, setIndex] = useState(0);
  const [adult, setAdult] = useState(false);
  const [adultError, setAdultError] = useState<string | null>(null);
  const [citySlug, setCitySlug] = useState<string | null>(user?.citySlug ?? null);
  const [waitlist, setWaitlist] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(user?.interestIds ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const step = steps[index] ?? 'city';
  const groups = useMemo(() => {
    const byCategory = new Map<string, typeof meta.interests>();
    for (const interest of meta.interests) {
      const key = interest.categoryId ?? 'other';
      byCategory.set(key, [...(byCategory.get(key) ?? []), interest]);
    }
    return [...byCategory.entries()];
  }, [meta]);

  if (degraded || cities.every(isFallbackCity)) return <ErrorState offline action={<Button variant="secondary" onClick={() => router.refresh()}>{t('common.retry')}</Button>} />;

  const need = Math.max(0, MIN_INTERESTS - picked.length);
  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length >= MAX_INTERESTS ? list : [...list, id]));

  const advance = () => {
    setError(null);
    if (step === 'age' && !adult) return setAdultError(t('auth.adultRequired'));
    haptic('light');
    setIndex((i) => Math.min(steps.length - 1, i + 1));
  };

  const finish = async () => {
    const city = cities.find((c) => c.slug === citySlug);
    if (!city || need > 0) return;
    setSaving(true);
    setError(null);
    try {
      await browserApi().me.setInterests(picked);
      const me = await browserApi().me.update({ cityId: city.id, locale, onboardingDone: true });
      writePreferenceCookie(COOKIE.city, city.slug);
      setUser(me);
      haptic('success');
      track('interests_selected', { props: { count: picked.length } });
      track('onboarding_completed');
      router.replace(next);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? t('auth.rateLimited') : t('onboarding.error'));
      setSaving(false);
    }
  };

  const live = cities.filter((c) => c.status === 'live');
  const soon = cities.filter((c) => c.status === 'coming_soon');

  const cityTile = (c: City, enabled: boolean) => {
    const active = enabled && c.slug === citySlug;
    const name = cityDisplayName(c, locale);
    return (
      <button
        key={c.id}
        type="button"
        aria-pressed={enabled ? active : undefined}
        aria-expanded={enabled ? undefined : waitlist === c.slug}
        onClick={() => {
          if (enabled) {
            haptic('light');
            setCitySlug(c.slug);
          } else setWaitlist((w) => (w === c.slug ? null : c.slug));
        }}
        className={cn(
          'press relative flex min-h-[88px] flex-col items-start justify-between gap-2 rounded-card p-3 text-start shadow-card transition-colors',
          active ? 'bg-accent text-on-accent' : enabled ? 'bg-raised hover:bg-sunken' : 'bg-surface text-fg-2',
        )}
      >
        <span className="flex w-full items-center justify-between">
          <MapPin size={18} aria-hidden="true" />
          {active ? (
            <span className="pop inline-flex">
              <Check size={18} strokeWidth={3} aria-hidden="true" />
            </span>
          ) : null}
        </span>
        <span>
          <span className="block text-body font-extrabold leading-tight">{name}</span>
          <span className="block text-caption opacity-80">{enabled ? (locale === 'en' && c.nameLocal !== name ? c.nameLocal : ' ') : t('onboarding.cityComing')}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <div>
        <div className="flex items-center gap-2">
          {index > 0 ? (
            <IconButton label={t('common.back')} onClick={() => setIndex((i) => i - 1)}>
              <ArrowLeft size={20} aria-hidden="true" />
            </IconButton>
          ) : null}
          <p className="text-label uppercase text-fg-2">{t('onboarding.step', { step: index + 1, total: steps.length })}</p>
        </div>
        <div className="mt-2 flex gap-1.5" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <span className={cn('block h-full origin-left rounded-full bg-accent transition-transform duration-[520ms] [transition-timing-function:var(--ease-gentle)]', i <= index ? 'scale-x-100' : 'scale-x-0')} />
            </span>
          ))}
        </div>
      </div>

      <div key={step} className="reveal">
        {step === 'age' ? (
          <section aria-labelledby="ob-age">
            <h1 id="ob-age" className="text-headline">{t('onboarding.ageTitle')}</h1>
            <p className="mt-2 text-body text-fg-2">{t('onboarding.ageBody')}</p>
            <Checkbox className="mt-4" checked={adult} onCheckedChange={(v) => { setAdult(v); if (v) setAdultError(null); }} error={adultError}>
              {t('onboarding.ageConfirm')}
            </Checkbox>
          </section>
        ) : null}

        {step === 'city' ? (
          <section aria-labelledby="ob-city">
            <h1 id="ob-city" className="text-headline">{t('onboarding.cityTitle')}</h1>
            <p className="mt-2 text-body text-fg-2">{t('onboarding.cityBody')}</p>
            <div className="stagger mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{live.map((c) => cityTile(c, true))}</div>
            {soon.length > 0 ? (
              <>
                <p className="mt-5 text-label uppercase text-fg-3">{t('city.comingSoon')}</p>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">{soon.map((c) => cityTile(c, false))}</div>
                {soon.map((c) => (waitlist === c.slug ? <Waitlist key={c.id} city={c} onDone={() => setWaitlist(null)} /> : null))}
              </>
            ) : null}
          </section>
        ) : null}

        {step === 'interests' ? (
          <section aria-labelledby="ob-interests">
            <h1 id="ob-interests" className="text-headline">{t('onboarding.interestsTitle')}</h1>
            <p className="mt-2 text-body text-fg-2">{t('onboarding.interestsBody', { min: MIN_INTERESTS })}</p>
            <div className="mt-5 flex flex-col gap-5">
              {groups.map(([categoryId, interests]) => {
                const cat = category(categoryId);
                return (
                  <fieldset key={categoryId}>
                    <legend className="mb-2 flex items-center gap-2 text-meta font-extrabold text-fg-2">
                      <ApiIcon name={cat?.icon} size={16} />
                      {localName(cat?.names)}
                    </legend>
                    <div className="stagger flex flex-wrap gap-2">
                      {interests.map((i) => (
                        <Chip key={i.id} selected={picked.includes(i.id)} onSelectedChange={() => toggle(i.id)}>
                          {localName(i.names)}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      <div className="glass sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-line/60 px-4 py-3 [--glass-tint:var(--irl-background)] safe-bottom md:mx-0 md:rounded-card md:border md:px-4">
        {error ? <p role="alert" className="text-secondary font-bold text-danger">{error}</p> : null}
        {step === 'interests' ? (
          <p className="text-secondary font-bold text-fg-2" aria-live="polite">
            {need > 0 ? t('onboarding.pickMore', { count: need }) : tn('onboarding.picked', picked.length)}
          </p>
        ) : null}
        {step === 'interests' ? (
          <Button size="lg" full onClick={finish} disabled={need > 0} loading={saving} loadingLabel={t('onboarding.saving')}>
            {t('onboarding.finish')}
          </Button>
        ) : (
          <Button size="lg" full onClick={advance} disabled={step === 'city' && !citySlug}>
            {t('common.continue')}
          </Button>
        )}
      </div>
    </div>
  );
}
