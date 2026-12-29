import { CalendarPlus, MapPinCheck, Users, Vote, type LucideIcon } from 'lucide-react';
import type { MessageKey } from '@/i18n/messages';
import { AVAILABLE } from '@/lib/routes';

export interface CreateAction {
  id: 'event' | 'plan' | 'community' | 'going';
  icon: LucideIcon;
  title: MessageKey;
  hint: MessageKey;
  built: boolean;
}

// "I'm going" is real in this build. The other three open their composer in the next wave and say so instead of pretending.
export const CREATE_ACTIONS: CreateAction[] = [
  { id: 'event', icon: CalendarPlus, title: 'create.event', hint: 'create.eventHint', built: false },
  { id: 'plan', icon: Vote, title: 'create.plan', hint: 'create.planHint', built: false },
  { id: 'community', icon: Users, title: 'create.community', hint: 'create.communityHint', built: AVAILABLE.community },
  { id: 'going', icon: MapPinCheck, title: 'create.going', hint: 'create.goingHint', built: true },
];

export const createHref = (id: CreateAction['id']) => `/create?type=${id}`;
