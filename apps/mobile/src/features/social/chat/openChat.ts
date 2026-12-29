import type { Conversation } from '@irl/shared';
import { api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { requireSignIn } from '@/auth/gate';
import { keys } from '../kit/keys';
import { failToast, isStatus } from '../kit/errors';
import { go, paths } from '../kit/nav';
import { tNow } from '@/i18n/useT';

export type ChatTarget = { kind: 'plan' | 'community' | 'event' | 'dm'; id: string };

const open = ({ kind, id }: ChatTarget): Promise<Conversation> => {
  if (kind === 'plan') return api.plans.conversation(id);
  if (kind === 'community') return api.communities.conversation(id);
  if (kind === 'event') return api.events.conversation(id);
  return api.conversations.startDm(id);
};

/** Gets or creates the conversation, keeps it for the thread header and opens it. */
export function openChat(target: ChatTarget): void {
  requireSignIn('generic', () => {
    void open(target)
      .then((conversation) => {
        queryClient.setQueryData(keys.conversation(conversation.id), conversation);
        go(paths.chat(conversation.id));
      })
      .catch((error) => {
        const fallback = target.kind === 'dm' && isStatus(error, 429) ? tNow('social.chat.outreachLimit') : undefined;
        failToast(error, () => openChat(target), fallback);
      });
  });
}
