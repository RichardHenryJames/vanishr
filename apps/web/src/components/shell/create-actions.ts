import { CalendarPlus, MapPinCheck, Users, Vote, type LucideIcon } from 'lucide-react';
import type { MessageKey } from '@/i18n/messages';

export interface CreateAction {
  id: 'event' | 'plan' | 'community' | 'going';
  icon: LucideIcon;
  title: MessageKey;
  hint: MessageKey;
}

export const CREATE_ACTIONS: CreateAction[] = [
  { id: 'event', icon: CalendarPlus, title: 'create.event', hint: 'create.eventHint' },
  { id: 'plan', icon: Vote, title: 'create.plan', hint: 'create.planHint' },
  { id: 'community', icon: Users, title: 'create.community', hint: 'create.communityHint' },
  { id: 'going', icon: MapPinCheck, title: 'create.going', hint: 'create.goingHint' },
];

export const createHref = (id: CreateAction['id']) => `/create?type=${id}`;
