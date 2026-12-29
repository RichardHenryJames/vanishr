import type { Metadata } from 'next';
import { SettingsView } from '@/components/settings/SettingsView';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { pageAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('settings.title'), robots: { index: false, follow: false } };
}

export default async function SettingsPage() {
  const [{ locale }, auth] = await Promise.all([getI18n(), pageAuth('/settings')]);
  const preferences = auth.kind === 'signed-in' ? await load(() => serverApi({ token: auth.session.accessToken, lang: locale }).me.preferences()) : null;
  return <SettingsView user={auth.kind === 'signed-in' ? auth.session.user : null} preferences={preferences?.ok ? preferences.data : null} unavailable={auth.kind === 'unavailable'} />;
}
