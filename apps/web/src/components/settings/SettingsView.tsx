'use client';

import type { Lang, Me, NotificationPrefKey, Preferences, Visibility3 } from '@irl/shared';
import { ChevronRight, Download, Eye, Lock, LogOut, RotateCcw, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { haptic } from '@/components/motion/haptics';
import { cityDisplayName, useCity } from '@/components/providers/MetaProvider';
import { usePreferences } from '@/components/providers/PreferencesProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Button, LinkButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorState } from '@/components/ui/EmptyState';
import { Field, Select, Switch, TextInput } from '@/components/ui/Form';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { Segmented } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { LOCALE_NAMES } from '@/i18n/config';
import { getConsent, resetAnonId, setConsent, subscribeConsent } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { THEMES } from '@/lib/cookies';
import { signInHref } from '@/lib/redirect';
import { VISIBILITIES } from '@/components/cards/goingLogic';
import { LEGAL_LINKS } from '@/features/discovery/shared/SiteFooter';

export const NOTIFICATION_KEYS: NotificationPrefKey[] = ['going', 'invites', 'plans', 'reminders', 'follows', 'community', 'organizer', 'messages', 'email'];

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-raised p-5 shadow-card sm:p-6">
      <h2 className="text-subsection">{title}</h2>
      {hint ? <p className="mt-1 text-secondary text-fg-2">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function useSaveError() {
  const { t } = useI18n();
  const toast = useToast();
  return (retry: () => void) => toast({ tone: 'error', title: t('settings.saveError'), action: { label: t('common.retry'), onClick: retry } });
}

function NotificationSettings({ initial }: { initial: Preferences }) {
  const { t } = useI18n();
  const [prefs, setPrefs] = useState(initial);
  const saveError = useSaveError();
  const toggle = async (key: NotificationPrefKey, value: boolean) => {
    haptic('medium');
    setPrefs((p) => ({ ...p, notifications: { ...p.notifications, [key]: value } }));
    try {
      await browserApi().me.setPreferences({ ...prefs, notifications: { ...prefs.notifications, [key]: value } });
    } catch {
      setPrefs((p) => ({ ...p, notifications: { ...p.notifications, [key]: !value } }));
      saveError(() => void toggle(key, value));
    }
  };
  const hints: Partial<Record<NotificationPrefKey, string>> = { going: t('settings.notificationHints.going'), email: t('settings.notificationHints.email') };
  return (
    <Card title={t('settings.notifications')} hint={t('settings.notificationsHint')}>
      <div className="divide-y divide-line">
        {NOTIFICATION_KEYS.map((key) => (
          <Switch key={key} label={t(`settings.notificationLabels.${key}`)} hint={hints[key]} checked={prefs.notifications[key]} onCheckedChange={(v) => void toggle(key, v)} />
        ))}
      </div>
    </Card>
  );
}

function GoingVisibilitySettings({ user }: { user: Me }) {
  const { t } = useI18n();
  const { setUser } = useSession();
  const [value, setValue] = useState<Visibility3>(user.profile.goingVisibility);
  const saveError = useSaveError();
  const choose = async (next: Visibility3) => {
    const before = value;
    if (next === before) return;
    haptic('medium');
    setValue(next);
    try {
      setUser(await browserApi().me.update({ goingVisibility: next }));
    } catch {
      setValue(before);
      saveError(() => void choose(next));
    }
  };
  return (
    <Card title={t('settings.goingVisibility')} hint={t('settings.goingVisibilityHint')}>
      <div role="radiogroup" aria-label={t('settings.goingVisibility')} className="flex flex-col gap-2">
        {VISIBILITIES.map((option) => {
          const Icon = option === 'public' ? Eye : option === 'private' ? Lock : Users;
          const active = value === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => void choose(option)}
              className={cn('press flex min-h-16 items-start gap-3 rounded-card border-2 p-3 text-start transition-colors', active ? 'border-fg bg-accent-soft' : 'border-line hover:bg-sunken')}
            >
              <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', active ? 'bg-accent text-on-accent' : 'bg-sunken text-fg-2')}>
                <Icon size={16} aria-hidden="true" />
              </span>
              <span>
                <span className="block text-body font-extrabold">{t(`going.visibility.${option}`)}</span>
                <span className="block text-secondary text-fg-2">{t(`going.visibility.${option}Hint`)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function PrivacySettings() {
  const { t } = useI18n();
  const toast = useToast();
  const consent = useSyncExternalStore(subscribeConsent, getConsent, () => null);
  return (
    <>
      <Switch label={t('settings.analytics')} hint={t('settings.analyticsHint')} checked={consent === 'granted'} onCheckedChange={(v) => setConsent(v ? 'granted' : 'denied')} />
      <Button
        variant="ghost"
        size="sm"
        leading={<RotateCcw size={16} aria-hidden="true" />}
        onClick={() => {
          resetAnonId();
          toast({ tone: 'success', title: t('settings.analyticsResetDone') });
        }}
      >
        {t('settings.analyticsReset')}
      </Button>
    </>
  );
}

function AccountData() {
  const { t } = useI18n();
  const toast = useToast();
  const { signOut } = useSession();
  const [exporting, setExporting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);

  const download = async () => {
    setExporting(true);
    try {
      const data = await browserApi().me.export();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'irl-around-data.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast({ tone: 'error', title: t('settings.exportError') });
    } finally {
      setExporting(false);
    }
  };

  const remove = async () => {
    if (typed.trim() !== t('settings.deleteWord')) return;
    setDeleting(true);
    try {
      await browserApi().me.deleteAccount();
      await signOut().catch(() => undefined);
    } catch {
      toast({ tone: 'error', title: t('settings.deleteError') });
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 py-1">
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold">{t('settings.exportTitle')}</p>
          <p className="text-caption text-fg-2">{t('settings.exportHint')}</p>
        </div>
        <Button variant="secondary" onClick={() => void download()} loading={exporting} loadingLabel={t('settings.exporting')} leading={<Download size={18} aria-hidden="true" />}>
          {t('settings.exportAction')}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold">{t('settings.deleteTitle')}</p>
          <p className="text-caption text-fg-2">{t('settings.deleteBody')}</p>
        </div>
        <Button variant="secondary" className="text-danger" onClick={() => setConfirmOpen(true)} leading={<Trash2 size={18} aria-hidden="true" />}>
          {t('settings.deleteAction')}
        </Button>
      </div>
      <Dialog
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setTyped('');
        }}
        title={t('settings.deleteTitle')}
        description={t('settings.deleteBody')}
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" disabled={typed.trim() !== t('settings.deleteWord')} loading={deleting} onClick={() => void remove()}>
              {t('settings.deleteAction')}
            </Button>
          </>
        }
      >
        <Field label={t('settings.deleteConfirmLabel', { word: t('settings.deleteWord') })}>
          <TextInput autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      </Dialog>
    </>
  );
}

/** Language, appearance and city work for everyone; the account sections appear when signed in. */
export function SettingsView({ user, preferences, unavailable }: { user: Me | null; preferences: Preferences | null; unavailable: boolean }) {
  const { t, locale } = useI18n();
  const { theme, setTheme, setLanguage } = usePreferences();
  const { city, cities, setCity } = useCity();
  const { signOut, user: live, setUser } = useSession();
  const me = user ? (live ?? user) : null;
  const saveError = useSaveError();

  const changeCity = (slug: string) => {
    const target = cities.find((c) => c.slug === slug);
    if (!target) return;
    setCity(slug);
    if (me) {
      const update = () =>
        browserApi()
          .me.update({ cityId: target.id })
          .then(setUser)
          .catch(() => saveError(() => void update()));
      void update();
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={t('settings.title')} subtitle={me ? undefined : t('settings.appearanceOnly')} className="mb-1" />

      <Card title={t('settings.language')} hint={t('settings.languageHint')}>
        <Segmented<Lang>
          label={t('settings.language')}
          value={locale}
          onChange={setLanguage}
          fullWidth
          items={(['en', 'hi'] as const).map((id) => ({ id, label: <span lang={id}>{LOCALE_NAMES[id]}</span> }))}
        />
      </Card>

      <Card title={t('settings.theme')} hint={t('settings.themeHint')}>
        <Segmented label={t('settings.theme')} value={theme} onChange={setTheme} fullWidth items={THEMES.map((id) => ({ id, label: t(`settings.themeOptions.${id}`) }))} />
      </Card>

      <Card title={t('settings.city')} hint={t('settings.cityHint')}>
        <Select aria-label={t('settings.city')} value={city.slug} onChange={(e) => changeCity(e.target.value)}>
          {cities
            .filter((c) => c.status === 'live')
            .map((c) => (
              <option key={c.slug} value={c.slug}>
                {cityDisplayName(c, locale)}
              </option>
            ))}
        </Select>
      </Card>

      {me ? (
        <>
          <GoingVisibilitySettings user={me} />
          {preferences ? <NotificationSettings initial={preferences} /> : <ErrorState compact action={<RetryButton />} />}
        </>
      ) : unavailable ? (
        <ErrorState compact offline action={<RetryButton />} />
      ) : (
        <Card title={t('settings.account')} hint={t('settings.signInPrompt')}>
          <LinkButton href={signInHref('/settings')}>{t('nav.signIn')}</LinkButton>
        </Card>
      )}

      <Card title={t('settings.privacy')}>
        <PrivacySettings />
        {me ? (
          <div className="mt-4 border-t border-line pt-3">
            <AccountData />
          </div>
        ) : null}
      </Card>

      <Card title={t('discovery.footer.about')}>
        <ul className="divide-y divide-line">
          {LEGAL_LINKS.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="press flex min-h-12 items-center justify-between gap-3 text-body font-bold">
                {t(item.key)}
                <ChevronRight size={18} aria-hidden="true" className="text-fg-3 rtl:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      {me ? (
        <Card title={t('settings.account')} hint={me.email ?? undefined}>
          <Button variant="secondary" onClick={() => void signOut()} leading={<LogOut size={18} aria-hidden="true" />}>
            {t('settings.signOut')}
          </Button>
          <p className="mt-2 text-caption text-fg-2">{t('settings.signOutAll')}</p>
        </Card>
      ) : null}
    </div>
  );
}
