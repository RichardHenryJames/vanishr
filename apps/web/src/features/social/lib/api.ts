import type { CommunityDetail, CommunityInput, CommunityPost, PlanDetail, PlanInput } from '@irl/shared';
import { browserApi } from '@/lib/api/browser';

const post = <R,>(path: string, body: unknown, idempotencyKey: string) => browserApi().request<R>('POST', path, { body, idempotencyKey });

/**
 * Creates that keep one idempotency key across retries, so a lost response never produces a duplicate (the shared client's
 * methods make a new key on every call).
 */
export const socialApi = {
  createPlan: (body: PlanInput, key: string) => post<PlanDetail>('/v1/plans', body, key),
  createCommunity: (body: CommunityInput, key: string) => post<CommunityDetail>('/v1/communities', body, key),
  createPost: (communityId: string, body: { body: string; imageId?: string; eventId?: string }, key: string) =>
    post<CommunityPost>(`/v1/communities/${encodeURIComponent(communityId)}/posts`, body, key),
};
