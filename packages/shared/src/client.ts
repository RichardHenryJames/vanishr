import type * as T from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: T.ApiErrorCode;
  readonly fields: Record<string, string> | undefined;
  constructor(status: number, code: T.ApiErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export interface TokenPair { accessToken: string; refreshToken: string }

export interface ApiClientConfig {
  /** e.g. http://localhost:8080 (no trailing slash). */
  baseUrl: string;
  /** Current tokens, or null when signed out. */
  getTokens: () => TokenPair | null | Promise<TokenPair | null>;
  /** Called after a successful refresh or sign-in so the app can persist the new pair; null on forced sign-out. */
  setTokens: (tokens: TokenPair | null) => void | Promise<void>;
  /** Called when a request is refused for a signed-in user whose refresh also failed. */
  onSignedOut?: () => void;
  language?: () => T.Lang;
  fetchImpl?: typeof fetch;
  platform?: 'android' | 'ios' | 'web';
}

type Query = Record<string, string | number | boolean | null | undefined>;
interface RequestOptions { query?: Query; body?: unknown; rawBody?: BodyInit; headers?: Record<string, string>; idempotencyKey?: string; auth?: 'required' | 'optional' | 'none'; signal?: AbortSignal }

function qs(query?: Query): string {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createApiClient(config: ApiClientConfig) {
  const doFetch = config.fetchImpl ?? fetch;
  let refreshing: Promise<boolean> | null = null;

  async function refresh(): Promise<boolean> {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const tokens = await config.getTokens();
      if (!tokens?.refreshToken) return false;
      try {
        const res = await doFetch(`${config.baseUrl}/v1/auth/refresh`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: tokens.refreshToken }),
        });
        if (!res.ok) { await config.setTokens(null); config.onSignedOut?.(); return false; }
        const result = (await res.json()) as T.AuthResult;
        await config.setTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });
        return true;
      } catch {
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function request<R>(method: string, path: string, opts: RequestOptions = {}): Promise<R> {
    const send = async (): Promise<Response> => {
      const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
      const lang = config.language?.();
      if (lang) headers['Accept-Language'] = lang;
      if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
      if (opts.auth !== 'none') {
        const t = await config.getTokens();
        if (t?.accessToken) headers.Authorization = `Bearer ${t.accessToken}`;
      }
      let body: BodyInit | undefined;
      if (opts.rawBody !== undefined) body = opts.rawBody;
      else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
      return doFetch(`${config.baseUrl}${path}${qs(opts.query)}`, { method, headers, body, signal: opts.signal });
    };
    let res = await send();
    if (res.status === 401 && opts.auth !== 'none' && (await config.getTokens())?.refreshToken && (await refresh())) res = await send();
    if (res.status === 204 || res.status === 202) return undefined as R;
    const text = await res.text();
    const json = text ? safeJson(text) : null;
    if (!res.ok) {
      const e = (json as T.ApiErrorBody | null)?.error;
      throw new ApiError(res.status, e?.code ?? (res.status === 401 ? 'unauthorized' : 'internal'), e?.message ?? `Request failed (${res.status})`, e?.fields);
    }
    return json as R;
  }

  const get = <R>(path: string, query?: Query, o: RequestOptions = {}) => request<R>('GET', path, { ...o, query });
  const post = <R>(path: string, body?: unknown, o: RequestOptions = {}) => request<R>('POST', path, { ...o, body });
  const put = <R>(path: string, body?: unknown, o: RequestOptions = {}) => request<R>('PUT', path, { ...o, body });
  const patch = <R>(path: string, body?: unknown, o: RequestOptions = {}) => request<R>('PATCH', path, { ...o, body });
  const del = <R>(path: string, body?: unknown, o: RequestOptions = {}) => request<R>('DELETE', path, { ...o, body });
  const enc = encodeURIComponent;

  async function signedIn(result: T.AuthResult): Promise<T.AuthResult> {
    await config.setTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });
    return result;
  }

  return {
    request,
    auth: {
      startEmail: (email: string) => post<void>('/v1/auth/email/start', { email }, { auth: 'none' }),
      verifyEmail: async (b: { email: string; code: string; referralCode?: string; adultConfirmed?: boolean }) => signedIn(await post<T.AuthResult>('/v1/auth/email/verify', b, { auth: 'none' })),
      google: async (b: { idToken: string; referralCode?: string; adultConfirmed?: boolean }) => signedIn(await post<T.AuthResult>('/v1/auth/google', b, { auth: 'none' })),
      apple: async (b: { identityToken: string; fullName?: string; referralCode?: string; adultConfirmed?: boolean }) => signedIn(await post<T.AuthResult>('/v1/auth/apple', b, { auth: 'none' })),
      logout: async () => {
        const t = await config.getTokens();
        if (t?.refreshToken) await post<void>('/v1/auth/logout', { refreshToken: t.refreshToken }, { auth: 'none' }).catch(() => undefined);
        await config.setTokens(null);
      },
    },
    meta: {
      get: () => get<T.MetaResponse>('/v1/meta'),
      cities: () => get<T.City[]>('/v1/cities'),
      joinWaitlist: (citySlug: string, email: string) => post<void>(`/v1/cities/${enc(citySlug)}/waitlist`, { email }, { auth: 'none' }),
    },
    credits: {
      /** Third-party photo credits (author, licence, source), for the credits page. */
      photos: (cursor?: string, limit?: number) => get<T.Page<T.PhotoCredit>>('/v1/credits/photos', { cursor, limit }, { auth: 'none' }),
    },
    me: {
      get: () => get<T.Me>('/v1/me'),
      update: (b: Partial<{ displayName: string; username: string; avatarImageId: string | null; cityId: string | null; locale: T.Lang; bio: string | null; website: string | null; instagramHandle: string | null; visibility: T.Visibility3; activityVisibility: T.Visibility3; goingVisibility: T.Visibility3; showAttended: boolean; onboardingDone: boolean }>) => patch<T.Me>('/v1/me', b),
      setInterests: (interestIds: string[]) => put<T.Me>('/v1/me/interests', { interestIds }),
      preferences: () => get<T.Preferences>('/v1/me/preferences'),
      setPreferences: (p: T.Preferences) => put<T.Preferences>('/v1/me/preferences', p),
      deleteAccount: () => del<void>('/v1/me', { confirm: 'DELETE' }),
      export: () => get<unknown>('/v1/me/export'),
      addPushToken: (b: { token: string; platform: 'android' | 'ios' | 'web'; deviceLabel?: string }) => post<void>('/v1/me/push-tokens', b),
      removePushToken: (token: string) => del<void>(`/v1/me/push-tokens/${enc(token)}`),
      saved: (cursor?: string) => get<T.Page<T.EventCard>>('/v1/me/saved', { cursor }),
      events: (q: { status?: 'going' | 'interested'; when?: 'upcoming' | 'past'; cursor?: string }) => get<T.Page<T.EventCard>>('/v1/me/events', q),
      going: (q: { when?: 'upcoming' | 'past'; cursor?: string } = {}) => get<T.Page<T.GoingPlan>>('/v1/me/going', q),
      plans: (cursor?: string) => get<T.Page<T.PlanSummary>>('/v1/me/plans', { cursor }),
      communities: () => get<T.CommunitySummary[]>('/v1/me/communities'),
      organizers: () => get<T.OrganizerDetail[]>('/v1/me/organizers'),
      referral: () => get<T.ReferralInfo>('/v1/me/referral'),
      blocks: () => get<T.UserSummary[]>('/v1/me/blocks'),
      searchHistory: () => get<string[]>('/v1/me/search-history'),
      clearSearchHistory: () => del<void>('/v1/me/search-history'),
      removeSearchHistory: (query: string) => del<void>(`/v1/me/search-history/${enc(query)}`),
      invitations: (cursor?: string) => get<T.Page<T.Invitation>>('/v1/me/invitations', { cursor }),
      followRequests: () => get<T.UserSummary[]>('/v1/me/follow-requests'),
      answerFollowRequest: (userId: string, accept: boolean) => post<void>(`/v1/me/follow-requests/${enc(userId)}/${accept ? 'accept' : 'decline'}`),
    },
    users: {
      get: (usernameOrId: string) => get<T.UserProfile>(`/v1/users/${enc(usernameOrId)}`),
      followers: (id: string, cursor?: string) => get<T.Page<T.UserSummary>>(`/v1/users/${enc(id)}/followers`, { cursor }),
      following: (id: string, cursor?: string) => get<T.Page<T.UserSummary>>(`/v1/users/${enc(id)}/following`, { cursor }),
      follow: (id: string) => put<T.FollowResult>(`/v1/users/${enc(id)}/follow`),
      unfollow: (id: string) => del<void>(`/v1/users/${enc(id)}/follow`),
      block: (id: string) => put<void>(`/v1/users/${enc(id)}/block`),
      unblock: (id: string) => del<void>(`/v1/users/${enc(id)}/block`),
    },
    /** `variant` (0-15) rotates which places and events are shown, so each visit looks fresh while staying cacheable. */
    home: (citySlug: string, near?: { lat: number; lng: number }, variant?: number) => get<T.HomeFeed>(`/v1/cities/${enc(citySlug)}/home`, { ...near, variant }),
    collections: {
      get: (id: string, near?: { lat: number; lng: number }) => get<T.CollectionDetail>(`/v1/collections/${enc(id)}`, near),
    },
    events: {
      list: (q: T.EventQuery) => get<T.Page<T.EventCard>>('/v1/events', q as Query),
      map: (q: { city?: string; bbox: string; category?: string; when?: string; from?: T.IsoTime; to?: T.IsoTime; free?: boolean; priceMax?: number; q?: string }) => get<T.MapResponse>('/v1/events/map', q),
      get: (id: string) => get<T.EventDetail>(`/v1/events/${enc(id)}`),
      bySlug: (citySlug: string, slug: string) => get<T.EventDetail>(`/v1/cities/${enc(citySlug)}/events/${enc(slug)}`),
      similar: (id: string) => get<T.EventCard[]>(`/v1/events/${enc(id)}/similar`),
      attendees: (id: string, status: T.AttendanceStatus, cursor?: string) => get<T.Page<T.UserSummary>>(`/v1/events/${enc(id)}/attendees`, { status, cursor }),
      comments: (id: string, cursor?: string) => get<T.Page<T.Comment>>(`/v1/events/${enc(id)}/comments`, { cursor }),
      addComment: (id: string, body: string, parentId?: string) => post<T.Comment>(`/v1/events/${enc(id)}/comments`, { body, parentId }, { idempotencyKey: newIdempotencyKey() }),
      removeComment: (id: string, commentId: string) => del<void>(`/v1/events/${enc(id)}/comments/${enc(commentId)}`),
      create: (b: T.EventInput, key = newIdempotencyKey()) => post<T.EventDetail>('/v1/events', b, { idempotencyKey: key }),
      update: (id: string, b: Partial<T.EventInput>) => patch<T.EventDetail>(`/v1/events/${enc(id)}`, b),
      cancel: (id: string, reason: string) => post<T.EventDetail>(`/v1/events/${enc(id)}/cancel`, { reason }),
      remove: (id: string) => del<void>(`/v1/events/${enc(id)}`),
      save: (id: string) => put<void>(`/v1/events/${enc(id)}/save`),
      unsave: (id: string) => del<void>(`/v1/events/${enc(id)}/save`),
      setAttendance: (id: string, status: T.AttendanceStatus) => put<void>(`/v1/events/${enc(id)}/attendance`, { status }),
      clearAttendance: (id: string) => del<void>(`/v1/events/${enc(id)}/attendance`),
      share: (id: string, channel: string) => post<{ url: string }>(`/v1/events/${enc(id)}/share`, { channel }),
      invite: (id: string, userIds: string[]) => post<void>(`/v1/events/${enc(id)}/invite`, { userIds }),
      conversation: (id: string) => get<T.Conversation>(`/v1/events/${enc(id)}/conversation`),
    },
    venues: {
      list: (q: { city?: string; q?: string; category?: string; lat?: number; lng?: number; radiusKm?: number; bbox?: string; cursor?: string }) => get<T.Page<T.VenueSummary>>('/v1/venues', q),
      get: (id: string) => get<T.VenueDetail>(`/v1/venues/${enc(id)}`),
      bySlug: (citySlug: string, slug: string) => get<T.VenueDetail>(`/v1/cities/${enc(citySlug)}/venues/${enc(slug)}`),
      create: (b: Record<string, unknown>) => post<T.VenueDetail>('/v1/venues', b, { idempotencyKey: newIdempotencyKey() }),
      update: (id: string, b: Record<string, unknown>) => patch<T.VenueDetail>(`/v1/venues/${enc(id)}`, b),
      addPhoto: (id: string, imageId: string) => post<T.VenueDetail>(`/v1/venues/${enc(id)}/photos`, { imageId }),
      going: (id: string, q: { from?: string; days?: number } = {}) => get<T.VenueGoing>(`/v1/venues/${enc(id)}/going`, q),
      setGoing: (id: string, b: { date: string; window?: T.GoingWindow | null; visibility?: T.Visibility3; note?: string | null }) => put<T.VenueGoing>(`/v1/venues/${enc(id)}/going`, b),
      clearGoing: (id: string, date: string) => del<T.VenueGoing>(`/v1/venues/${enc(id)}/going`, undefined, { query: { date } }),
    },
    hangouts: {
      list: (q: { city: string; type?: string; category?: string; q?: string; lat?: number; lng?: number; radiusKm?: number; date?: string; sort?: 'popular' | 'distance' | 'going'; cursor?: string; limit?: number; photo?: boolean }) => get<T.Page<T.HangoutCard>>('/v1/hangouts', q),
    },
    organizers: {
      create: (b: { name: string; description?: string; cityId?: string; website?: string; instagramHandle?: string; logoImageId?: string }) => post<T.OrganizerDetail>('/v1/organizers', b, { idempotencyKey: newIdempotencyKey() }),
      get: (id: string) => get<T.OrganizerDetail>(`/v1/organizers/${enc(id)}`),
      bySlug: (slug: string) => get<T.OrganizerDetail>(`/v1/organizers/by-slug/${enc(slug)}`),
      update: (id: string, b: Record<string, unknown>) => patch<T.OrganizerDetail>(`/v1/organizers/${enc(id)}`, b),
      requestVerification: (id: string, evidence: string) => post<void>(`/v1/organizers/${enc(id)}/verification-request`, { evidence }),
      analytics: (id: string, days = 30) => get<T.OrganizerAnalytics>(`/v1/organizers/${enc(id)}/analytics`, { days }),
      events: (id: string, q: { status?: T.EventStatus; cursor?: string; limit?: number } = {}) => get<T.Page<T.OrganizerEvent>>(`/v1/organizers/${enc(id)}/events`, q),
      announce: (id: string, eventId: string, message: string) => post<T.AnnouncementResult>(`/v1/organizers/${enc(id)}/announcements`, { eventId, message }),
    },
    search: {
      all: (q: { q: string; city?: string; types?: T.SearchType[]; lat?: number; lng?: number; limit?: number }) => get<T.SearchResults>('/v1/search', { ...q, types: q.types?.join(',') }),
      suggest: (q: string, city?: string) => get<T.Suggestion[]>('/v1/search/suggest', { q, city }),
    },
    communities: {
      list: (q: { city?: string; q?: string; category?: string; cursor?: string }) => get<T.Page<T.CommunitySummary>>('/v1/communities', q),
      get: (id: string) => get<T.CommunityDetail>(`/v1/communities/${enc(id)}`),
      bySlug: (citySlug: string, slug: string) => get<T.CommunityDetail>(`/v1/cities/${enc(citySlug)}/communities/${enc(slug)}`),
      create: (b: T.CommunityInput) => post<T.CommunityDetail>('/v1/communities', b, { idempotencyKey: newIdempotencyKey() }),
      update: (id: string, b: Partial<T.CommunityInput>) => patch<T.CommunityDetail>(`/v1/communities/${enc(id)}`, b),
      // leave is typed `undefined` (not void) so `join ? join(id) : leave(id)` infers `CommunityMembership | undefined`.
      join: (id: string) => put<T.CommunityMembership>(`/v1/communities/${enc(id)}/membership`),
      leave: (id: string) => del<undefined>(`/v1/communities/${enc(id)}/membership`),
      members: (id: string, q: { status?: 'pending'; cursor?: string } = {}) => get<T.Page<T.CommunityMember>>(`/v1/communities/${enc(id)}/members`, q),
      setMember: (id: string, userId: string, b: { role?: 'owner' | 'moderator' | 'member'; status?: 'active' | 'banned' | 'removed' }) => put<void>(`/v1/communities/${enc(id)}/members/${enc(userId)}`, b),
      /** Declines a join request or removes a member without banning them. */
      removeMember: (id: string, userId: string) => put<void>(`/v1/communities/${enc(id)}/members/${enc(userId)}`, { status: 'removed' }),
      posts: (id: string, cursor?: string) => get<T.Page<T.CommunityPost>>(`/v1/communities/${enc(id)}/posts`, { cursor }),
      post: (id: string, b: { body: string; imageId?: string; eventId?: string }) => post<T.CommunityPost>(`/v1/communities/${enc(id)}/posts`, b, { idempotencyKey: newIdempotencyKey() }),
      removePost: (id: string, postId: string) => del<void>(`/v1/communities/${enc(id)}/posts/${enc(postId)}`),
      events: (id: string, cursor?: string) => get<T.Page<T.EventCard>>(`/v1/communities/${enc(id)}/events`, { cursor }),
      attachEvent: (id: string, eventId: string) => post<void>(`/v1/communities/${enc(id)}/events`, { eventId }),
      detachEvent: (id: string, eventId: string) => del<void>(`/v1/communities/${enc(id)}/events/${enc(eventId)}`),
      pinPost: (id: string, postId: string) => put<void>(`/v1/communities/${enc(id)}/posts/${enc(postId)}/pin`),
      unpinPost: (id: string, postId: string) => del<void>(`/v1/communities/${enc(id)}/posts/${enc(postId)}/pin`),
      invite: (id: string, userIds: string[], message?: string) => post<T.InviteResult>(`/v1/communities/${enc(id)}/invitations`, { userIds, message }),
      conversation: (id: string) => get<T.Conversation>(`/v1/communities/${enc(id)}/conversation`),
    },
    plans: {
      create: (b: T.PlanInput) => post<T.PlanDetail>('/v1/plans', b, { idempotencyKey: newIdempotencyKey() }),
      get: (id: string) => get<T.PlanDetail>(`/v1/plans/${enc(id)}`),
      update: (id: string, b: Partial<T.PlanInput>) => patch<T.PlanDetail>(`/v1/plans/${enc(id)}`, b),
      addOption: (id: string, b: T.PlanOptionInput) => post<T.PlanDetail>(`/v1/plans/${enc(id)}/options`, b),
      removeOption: (id: string, optionId: string) => del<T.PlanDetail>(`/v1/plans/${enc(id)}/options/${enc(optionId)}`),
      vote: (id: string, optionIds: string[]) => put<T.PlanDetail>(`/v1/plans/${enc(id)}/votes`, { optionIds }),
      finalize: (id: string, optionId: string) => post<T.PlanDetail>(`/v1/plans/${enc(id)}/finalize`, { optionId }),
      cancel: (id: string) => post<T.PlanDetail>(`/v1/plans/${enc(id)}/cancel`),
      complete: (id: string) => post<T.PlanDetail>(`/v1/plans/${enc(id)}/complete`),
      leave: (id: string) => del<void>(`/v1/plans/${enc(id)}/membership`),
      invite: (id: string, userIds: string[], message?: string) => post<T.InviteResult>(`/v1/plans/${enc(id)}/invitations`, { userIds, message }),
      /** Host only: a new share link; the old one stops working. */
      rotateShareToken: (id: string) => post<T.PlanDetail>(`/v1/plans/${enc(id)}/share-token/rotate`),
      preview: (token: string) => get<T.PlanPreview>(`/v1/plans/shared/${enc(token)}`, undefined, { auth: 'none' }),
      joinShared: (token: string) => post<T.PlanDetail>(`/v1/plans/shared/${enc(token)}/join`),
      conversation: (id: string) => get<T.Conversation>(`/v1/plans/${enc(id)}/conversation`),
    },
    invitations: {
      accept: (id: string) => post<void>(`/v1/invitations/${enc(id)}/accept`),
      decline: (id: string) => post<void>(`/v1/invitations/${enc(id)}/decline`),
    },
    notifications: {
      list: (q: { unread?: boolean; cursor?: string } = {}) => get<T.Page<T.AppNotification>>('/v1/notifications', q),
      unreadCount: () => get<{ count: number }>('/v1/notifications/unread-count'),
      markRead: (b: { ids?: string[]; all?: boolean }) => post<void>('/v1/notifications/read', b),
    },
    conversations: {
      list: (cursor?: string) => get<T.Page<T.Conversation>>('/v1/conversations', { cursor }),
      get: (id: string) => get<T.Conversation>(`/v1/conversations/${enc(id)}`),
      unreadCount: () => get<T.UnreadMessages>('/v1/conversations/unread-count'),
      startDm: (userId: string) => post<T.Conversation>('/v1/conversations/dm', { userId }),
      messages: (id: string, q: { before?: number; after?: number; limit?: number } = {}) => get<{ items: T.Message[]; hasMore: boolean }>(`/v1/conversations/${enc(id)}/messages`, q),
      send: (id: string, b: { body: string; replyToId?: number; clientMsgId: string }) => post<T.Message>(`/v1/conversations/${enc(id)}/messages`, b),
      markRead: (id: string, lastMessageId: number) => post<void>(`/v1/conversations/${enc(id)}/read`, { lastMessageId }),
      mute: (id: string, muted: boolean) => put<void>(`/v1/conversations/${enc(id)}/mute`, { muted }),
      removeMessage: (id: string, messageId: number) => del<void>(`/v1/conversations/${enc(id)}/messages/${messageId}`),
    },
    reports: { create: (b: T.ReportInput) => post<void>('/v1/reports', b, { idempotencyKey: newIdempotencyKey() }) },
    uploads: {
      /** `body` is the JPEG or PNG bytes (Blob on web, ArrayBuffer or Blob-like on React Native). */
      image: (body: BodyInit, contentType: 'image/jpeg' | 'image/png', alt?: string) =>
        request<T.ImageRef>('PUT', '/v1/uploads/images', { rawBody: body, headers: { 'Content-Type': contentType }, query: { alt } }),
    },
    analytics: {
      send: (b: T.AnalyticsBatch) => request<void>('POST', '/v1/analytics/events', { body: b, auth: 'optional' }),
    },
    seo: {
      sitemap: (type: 'events' | 'venues' | 'communities' | 'cities', page = 1) => get<{ urls: { path: string; lastModified: string }[]; hasMore: boolean }>('/v1/seo/sitemap', { type, page }, { auth: 'none' }),
    },
    admin: {
      overview: () => get<T.AdminOverview>('/v1/admin/overview'),
      users: (q: { q?: string; status?: string; role?: string; cursor?: string }) => get<T.Page<T.AdminUserRow>>('/v1/admin/users', q),
      suspendUser: (id: string, reason: string) => post<T.AdminUserRow>(`/v1/admin/users/${enc(id)}/suspend`, { reason }),
      restoreUser: (id: string, reason?: string) => post<T.AdminUserRow>(`/v1/admin/users/${enc(id)}/restore`, { reason }),
      setRole: (id: string, role: 'user' | 'moderator' | 'admin') => put<T.AdminUserRow>(`/v1/admin/users/${enc(id)}/role`, { role }),
      events: (q: { status?: string; q?: string; city?: string; source?: string; cursor?: string }) => get<T.Page<T.AdminEventRow>>('/v1/admin/events', q),
      eventAction: (id: string, action: 'approve' | 'reject' | 'remove' | 'restore', reason?: string) => post<T.AdminEventRow>(`/v1/admin/events/${enc(id)}/${action}`, { reason }),
      updateEvent: (id: string, b: Partial<T.EventInput>) => patch<T.AdminEventRow>(`/v1/admin/events/${enc(id)}`, b),
      featured: (q: { city?: string; active?: boolean; cursor?: string } = {}) => get<T.Page<T.FeaturedSlot>>('/v1/admin/featured', q),
      addFeatured: (b: { cityId: string; eventId: string; startsAt: string; endsAt: string; position: number }) => post<T.FeaturedSlot>('/v1/admin/featured', b),
      updateFeatured: (id: string, b: { startsAt?: string; endsAt?: string; position?: number }) => patch<T.FeaturedSlot>(`/v1/admin/featured/${enc(id)}`, b),
      removeFeatured: (id: string) => del<void>(`/v1/admin/featured/${enc(id)}`),
      duplicates: (q: { city?: string; cursor?: string } = {}) => get<T.Page<T.DuplicateGroup>>('/v1/admin/duplicates', q),
      mergeEvent: (id: string, intoId: string) => post<T.AdminEventRow>(`/v1/admin/events/${enc(id)}/merge`, { intoId }),
      venues: (q: { status?: string; source?: string; type?: string; city?: string; q?: string; cursor?: string }) => get<T.Page<T.AdminVenueRow>>('/v1/admin/venues', q),
      venueAction: (id: string, action: 'approve' | 'hide') => post<T.AdminVenueRow>(`/v1/admin/venues/${enc(id)}/${action}`),
      editVenue: (id: string, b: { name?: string; venueType?: string }) => patch<T.AdminVenueRow>(`/v1/admin/venues/${enc(id)}`, b),
      organizers: (q: { status?: string; q?: string; cursor?: string }) => get<T.Page<T.AdminOrganizerRow>>('/v1/admin/organizers', q),
      organizerAction: (id: string, action: 'verify' | 'reject', note?: string) => post<T.AdminOrganizerRow>(`/v1/admin/organizers/${enc(id)}/${action}`, { note }),
      communities: (q: { status?: string; city?: string; q?: string; cursor?: string }) => get<T.Page<T.AdminCommunityRow>>('/v1/admin/communities', q),
      communityAction: (id: string, action: 'approve' | 'hide' | 'remove') => post<T.AdminCommunityRow>(`/v1/admin/communities/${enc(id)}/${action}`),
      reports: (q: { status?: string; targetType?: string; cursor?: string }) => get<T.Page<T.AdminReport>>('/v1/admin/reports', q),
      resolveReport: (id: string, action: 'dismiss' | 'hide' | 'remove' | 'warn' | 'suspend', note?: string) => post<void>(`/v1/admin/reports/${enc(id)}/resolve`, { action, note }),
      cities: (q: { status?: string; q?: string; cursor?: string } = {}) => get<T.Page<T.AdminCity>>('/v1/admin/cities', q),
      // The API rejects unknown fields, so the id goes in the path only. `intro` is per language, e.g. { en, hi }.
      saveCity: (b: Partial<Omit<T.City, 'intro'>> & { id?: string; sortOrder?: number; intro?: Record<string, string> | null }) => {
        const { id, ...body } = b;
        return id ? patch<T.AdminCity>(`/v1/admin/cities/${enc(id)}`, body) : post<T.AdminCity>('/v1/admin/cities', body);
      },
      countries: (q: { status?: string; cursor?: string } = {}) => get<T.Page<T.Country>>('/v1/admin/countries', q),
      createCountry: (b: T.Country) => post<T.Country>('/v1/admin/countries', b),
      updateCountry: (code: string, b: Partial<Omit<T.Country, 'code'>>) => patch<T.Country>(`/v1/admin/countries/${enc(code)}`, b),
      collections: (q: { city?: string; status?: string; cursor?: string } = {}) => get<T.Page<T.AdminCollection>>('/v1/admin/collections', q),
      saveCollection: (b: { id?: string; cityId: string; title: string; subtitle?: string | null; coverImageId?: string | null; position?: number; status: 'draft' | 'published'; items: { type: 'event' | 'venue' | 'community'; id: string }[] }) => {
        const { id, ...body } = b;
        return id ? patch<T.AdminCollection>(`/v1/admin/collections/${enc(id)}`, body) : post<T.AdminCollection>('/v1/admin/collections', body);
      },
      removeCollection: (id: string) => del<void>(`/v1/admin/collections/${enc(id)}`),
      sources: (q: { kind?: string; enabled?: boolean; permission?: string; cursor?: string } = {}) => get<T.Page<T.EventSourceRow>>('/v1/admin/sources', q),
      saveSource: (b: Record<string, unknown> & { id?: string }) => {
        const { id, ...body } = b;
        return id ? patch<T.EventSourceRow>(`/v1/admin/sources/${enc(id)}`, body) : post<T.EventSourceRow>('/v1/admin/sources', body);
      },
      removeSource: (id: string) => del<void>(`/v1/admin/sources/${enc(id)}`),
      sourceRuns: (id: string, cursor?: string) => get<T.Page<T.SourceRun>>(`/v1/admin/sources/${enc(id)}/runs`, { cursor }),
      importCsv: (csv: string, q: { sourceId: string; cityId: string; dryRun: boolean }) => request<T.ImportResult>('POST', '/v1/admin/imports/csv', { rawBody: csv, headers: { 'Content-Type': 'text/csv' }, query: q }),
      analytics: (q: { from?: string; to?: string; city?: string }) => get<T.AnalyticsSummary>('/v1/admin/analytics', q),
      audit: (q: { action?: string; actor?: string; targetType?: string; cursor?: string; limit?: number } = {}) => get<T.Page<T.AuditEntry>>('/v1/admin/audit', q),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}
