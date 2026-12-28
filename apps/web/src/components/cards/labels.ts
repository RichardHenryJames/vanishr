import type { Friends, Lang } from '@irl/shared';
import type { Translate, TranslatePlural } from '@/i18n/translate';

const LOCALES: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };

const firstName = (displayName: string) => displayName.trim().split(/\s+/)[0] ?? displayName;

/**
 * "Aanya is going", "Aanya and Rohan are going", "Aanya, Rohan and 3 more are going". Names use the locale's own list
 * formatting; empty when nobody the viewer follows is going.
 */
export function friendsLabel(friends: Friends | null | undefined, locale: Lang, t: Translate, tn: TranslatePlural): string {
  if (!friends || friends.count <= 0 || friends.sample.length === 0) return '';
  const names = friends.sample.map((u) => firstName(u.displayName));
  const list = new Intl.ListFormat(LOCALES[locale], { style: 'long', type: 'conjunction' });
  if (friends.count <= names.length) return tn('cards.friendsGoing', friends.count, { names: list.format(names) });
  const shown = names.slice(0, 2);
  const more = t('cards.friendsMore', { names: shown.join(', '), count: friends.count - shown.length });
  return tn('cards.friendsGoing', friends.count, { names: more });
}
