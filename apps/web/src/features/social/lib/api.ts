import type { CommunityDetail, CommunityInput, CommunityPost, PlanDetail, PlanInput } from '@irl/shared';
import { browserApi } from '@/lib/api/browser';

const enc = encodeURIComponent;
const req = <R,>(method: string, path: string, body?: unknown, idempotencyKey?: string) => browserApi().request<R>(method, path, { body, idempotencyKey });

export interface InviteResult {
  invited: number;
  skipped: number;
}

/**
 * Endpoints the shared client does not expose (or types as void), and creates that keep one idempotency key across retries so a
 * lost response never produces a duplicate.
 */
export const socialApi = {
  follow: (userId: string) => req<{ following: 'accepted' | 'pending' }>('PUT', `/v1/users/${enc(userId)}/follow`),
  joinCommunity: (id: string) => req<{ role: string; status: 'active' | 'pending' }>('PUT', `/v1/communities/${enc(id)}/membership`),
  createPlan: (body: PlanInput, key: string) => req<PlanDetail>('POST', '/v1/plans', body, key),
  createCommunity: (body: CommunityInput, key: string) => req<CommunityDetail>('POST', '/v1/communities', body, key),
  createPost: (communityId: string, body: { body: string; imageId?: string; eventId?: string }, key: string) =>
    req<CommunityPost>('POST', `/v1/communities/${enc(communityId)}/posts`, body, key),
  pinPost: (communityId: string, postId: string, pinned: boolean) => req<void>(pinned ? 'PUT' : 'DELETE', `/v1/communities/${enc(communityId)}/posts/${enc(postId)}/pin`),
  attachEvent: (communityId: string, eventId: string) => req<void>('POST', `/v1/communities/${enc(communityId)}/events`, { eventId }),
  detachEvent: (communityId: string, eventId: string) => req<void>('DELETE', `/v1/communities/${enc(communityId)}/events/${enc(eventId)}`),
  inviteToCommunity: (communityId: string, userIds: string[], message?: string) => req<InviteResult>('POST', `/v1/communities/${enc(communityId)}/invitations`, { userIds, message }),
  inviteToPlan: (planId: string, userIds: string[], message?: string) => req<InviteResult>('POST', `/v1/plans/${enc(planId)}/invitations`, { userIds, message }),
  rotatePlanLink: (planId: string) => req<PlanDetail>('POST', `/v1/plans/${enc(planId)}/share-token/rotate`),
  announce: (organizerId: string, eventId: string, message: string) => req<{ recipients: number }>('POST', `/v1/organizers/${enc(organizerId)}/announcements`, { eventId, message }),
};
