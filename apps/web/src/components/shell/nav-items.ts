import { Bell, Compass, Home, Plus, User, type LucideIcon } from 'lucide-react';
import { NAV } from '@/lib/routes';
import type { MessageKey } from '@/i18n/messages';

export interface NavItem {
  id: 'home' | 'explore' | 'create' | 'activity' | 'profile';
  href: string;
  icon: LucideIcon;
  label: MessageKey;
}

/** Exactly five destinations, in bottom-bar order. Create sits in the middle and opens the quick-action sheet. */
export const NAV_ITEMS: NavItem[] = [
  { id: 'home', href: NAV.home, icon: Home, label: 'nav.home' },
  { id: 'explore', href: NAV.explore, icon: Compass, label: 'nav.explore' },
  { id: 'create', href: NAV.create, icon: Plus, label: 'nav.create' },
  { id: 'activity', href: NAV.activity, icon: Bell, label: 'nav.activity' },
  { id: 'profile', href: NAV.profile, icon: User, label: 'nav.profile' },
];
