/**
 * IRL Around API contract: JSON shapes for /v1.
 * Source of truth for web, mobile and the Java records in irl-api. Semantics and rules: docs/irl/API.md.
 * Rules: camelCase, ISO-8601 UTC timestamps, UUID ids, no nulls omitted (absent optional values are null).
 */

export type Uuid = string;
export type IsoTime = string;
export type Lang = 'en' | 'hi';

export interface LatLng { lat: number; lng: number }

export interface Page<T> { items: T[]; nextCursor: string | null }

export type ApiErrorCode =
  | 'validation_failed' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'rate_limited'
  | 'too_large' | 'unsupported_media' | 'blocked' | 'duplicate' | 'gone' | 'internal';

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; fields?: Record<string, string> };
}

// ------------------------------------------------------------------ reference

export interface ImageRef {
  id: Uuid;
  /** sm = 480 px, md = 960 px, lg = 1600 px on the long edge. Absolute URLs served by the CDN. */
  urls: { sm: string; md: string; lg: string };
  width: number;
  height: number;
  /** Dominant colour for the loading placeholder, e.g. "#3A4B6C". */
  color: string | null;
  alt: string | null;
  /** Required credit for third-party licensed photos. Clients must display it when present. */
  attribution: string | null;
  /** An illustrative photo for this kind of place, not of this one: label it where it is shown, and never save it as someone's own. */
  representative?: boolean;
  /** Licence name (e.g. "CC BY-SA 4.0"), its deed and the source page of third-party library photos; null for people's uploads. */
  license?: string | null;
  licenseUrl?: string | null;
  sourceUrl?: string | null;
}

/** The person's own picture, for edit forms: a representative stand-in counts as none. */
export const ownImage = (image: ImageRef | null | undefined): ImageRef | null => (image && !image.representative ? image : null);

export type CityStatus = 'live' | 'coming_soon' | 'hidden';
export interface City {
  id: Uuid; slug: string; name: string; nameLocal: string | null; countryCode: string;
  timezone: string; currency: string; locale: string; center: LatLng; radiusKm: number; status: CityStatus;
  /** The city's introduction in the request language (English when there is none); null when the city has none. */
  intro?: string | null;
  /** What the city has, so clients offer only filters that find something (absent from older servers: offer everything). */
  content?: { categoryIds: string[]; venueTypeIds: string[] } | null;
}

/** The items a city has something for, plus any already selected; all of them when the city's content is unknown. */
export function offered<T extends { id: string }>(items: T[], ids: string[] | undefined, keep: (string | undefined)[] = []): T[] {
  if (!ids) return items;
  const has = new Set<string | undefined>([...ids, ...keep]);
  return items.filter((item) => has.has(item.id));
}

/** A country cities can be added to. `names` has at least `en` (`hi` falls back to it). */
export interface Country {
  code: string; names: Record<Lang, string>; currency: string; defaultTimezone: string; languages: string[]; status: CityStatus;
}

export interface Category { id: string; names: Record<Lang, string>; icon: string; color: string }
export interface Interest { id: string; categoryId: string | null; names: Record<Lang, string> }

export interface MetaResponse {
  cities: City[];
  categories: Category[];
  interests: Interest[];
  venueTypes: VenueType[];
  minAppVersion: { android: string; ios: string; web: string };
  /** Includes `standInPhotos` (default false): whether stand-in (`representative`) images may be shown where there is no real photo. */
  features: Record<string, boolean>;
  /** Base URL used to build public share links, e.g. https://irlaround.app */
  webBaseUrl: string;
  /** Live and coming-soon countries. */
  countries?: Country[];
}

// ------------------------------------------------------------------ users

export interface UserSummary {
  id: Uuid; username: string; displayName: string; avatar: ImageRef | null;
}

export type Visibility3 = 'public' | 'followers' | 'private';

export interface MeProfileSettings {
  bio: string | null; website: string | null; instagramHandle: string | null;
  visibility: Visibility3; activityVisibility: Visibility3; goingVisibility: Visibility3; showAttended: boolean;
}

export interface Me extends UserSummary {
  email: string | null; emailVerified: boolean; role: 'user' | 'moderator' | 'admin';
  locale: Lang; cityId: Uuid | null; citySlug: string | null;
  referralCode: string; interestIds: string[]; profile: MeProfileSettings;
  onboardingDone: boolean; adultConfirmed: boolean;
  counts: { followers: number; following: number };
  organizerIds: Uuid[];
}

export interface AuthResult {
  accessToken: string; accessTokenExpiresAt: IsoTime; refreshToken: string; user: Me; isNewUser: boolean;
}

export type FollowState = 'none' | 'accepted' | 'pending';
/** `PUT /v1/users/{id}/follow`: private profiles answer `pending`. */
export interface FollowResult { following: 'accepted' | 'pending' }
/** Sending invitations: people who couldn't be invited (blocked, already in, unknown) are counted in `skipped`. */
export interface InviteResult { invited: number; skipped: number }
export interface UserProfile extends UserSummary {
  bio: string | null; website: string | null; instagramHandle: string | null;
  city: { slug: string; name: string } | null;
  interests: Interest[];
  counts: { followers: number; following: number; communities: number };
  relationship: { following: FollowState; followedBy: boolean; blocked: boolean; isSelf: boolean };
  /** True when privacy settings hide the details below from this viewer. */
  restricted: boolean;
  communities: CommunitySummary[];
  upcoming: EventCard[];
  attended: EventCard[] | null;
}

export type NotificationPrefKey = 'follows' | 'invites' | 'plans' | 'reminders' | 'community' | 'organizer' | 'messages' | 'going' | 'email';
export interface Preferences { notifications: Record<NotificationPrefKey, boolean>; units: 'metric' | 'imperial' }

export interface ReferralInfo {
  code: string; link: string; signups: number; activated: number;
}

// ------------------------------------------------------------------ events and venues

export interface Price { isFree: boolean; min: number | null; max: number | null; currency: string; label: string }
export type Confidence = 'confirmed' | 'suggestion' | 'demo';
export type EventStatus = 'draft' | 'pending_review' | 'published' | 'cancelled' | 'rejected' | 'removed' | 'completed';
export type AttendanceStatus = 'interested' | 'going';

export interface CategoryChip { id: string; name: string; color: string; icon: string }

export interface OrganizerSummary { id: Uuid; slug: string; name: string; logo: ImageRef | null; verified: boolean }

export interface VenueType { id: string; categoryId: string | null; names: Record<Lang, string>; icon: string }

export interface VenueSummary {
  id: Uuid; slug: string; citySlug: string; name: string; locality: string | null; address: string | null;
  location: LatLng; cover: ImageRef | null; categoryIds: string[]; kind: 'venue' | 'landmark' | 'outdoor';
  distanceKm: number | null; confidence: Confidence; upcomingCount: number;
  /** Id from `MetaResponse.venueTypes` (restaurant, cafe, park ...). Clients show the localised name and icon. */
  venueType: string;
  /** Credit that must be shown with the place data, e.g. "© OpenStreetMap contributors". Null for user-created venues. */
  attribution: string | null;
  /** People (all visibilities) who plan to be here in the next 7 days. */
  goingThisWeek: number;
}

export interface EventCard {
  id: Uuid; slug: string; citySlug: string; title: string; category: CategoryChip;
  startsAt: IsoTime | null; endsAt: IsoTime | null; timezone: string;
  venue: { id: Uuid; slug: string; name: string } | null; locationName: string | null; location: LatLng | null;
  /** Present only when the request carried lat and lng. */
  distanceKm: number | null;
  price: Price; cover: ImageRef | null; organizer: OrganizerSummary | null;
  interestedCount: number; goingCount: number; saveCount: number;
  friendsGoing: { count: number; sample: UserSummary[] };
  confidence: Confidence; status: EventStatus;
  /** Explainable ranking reasons, only on ranked feeds. e.g. "Matches your interest in Stand-up". */
  reasons: string[];
  me: { saved: boolean; attendance: AttendanceStatus | null } | null;
}

export interface EventDetail extends EventCard {
  description: string | null; address: string | null; images: ImageRef[];
  categories: CategoryChip[]; bookingUrl: string | null; visibility: 'public' | 'unlisted';
  venueDetail: VenueSummary | null; commentCount: number; shareCount: number;
  source: { name: string; url: string | null } | null; lastVerifiedAt: IsoTime | null;
  cancelledReason: string | null; shareUrl: string; canEdit: boolean; createdAt: IsoTime; updatedAt: IsoTime;
  conversationId: Uuid | null;
}

export interface EventInput {
  title: string; description?: string | null; categoryId: string; extraCategoryIds?: string[];
  venueId?: Uuid | null; organizerId?: Uuid | null; cityId: Uuid;
  location?: LatLng | null; locationName?: string | null; address?: string | null;
  startsAt: IsoTime; endsAt?: IsoTime | null; timezone?: string;
  priceMin?: number | null; priceMax?: number | null; currency?: string; isFree?: boolean;
  bookingUrl?: string | null; coverImageId?: Uuid | null; imageIds?: Uuid[]; visibility?: 'public' | 'unlisted';
}

export interface MapPin {
  id: Uuid; slug: string; citySlug: string; title: string; categoryId: string; color: string;
  location: LatLng; startsAt: IsoTime | null; priceLabel: string; isFree: boolean;
  /** Null when there is no photo, or only a stand-in one while `standInPhotos` is off. */
  coverUrl: string | null;
}
export interface MapResponse { pins: MapPin[]; total: number; truncated: boolean }

export interface Comment { id: Uuid; user: UserSummary; body: string; createdAt: IsoTime; parentId: Uuid | null; canDelete: boolean }

export interface OrganizerDetail extends OrganizerSummary {
  description: string | null; website: string | null; instagramHandle: string | null;
  city: { slug: string; name: string } | null; upcoming: EventCard[]; venues: VenueSummary[];
  verificationStatus: 'none' | 'pending' | 'verified' | 'rejected'; canEdit: boolean; createdAt: IsoTime;
}

export interface OrganizerEventStats {
  eventId: Uuid; title: string; startsAt: IsoTime | null; status: EventStatus;
  impressions: number; views: number; saves: number; interested: number; going: number; shares: number;
  /** For linking to the public event page. */
  slug?: string; citySlug?: string;
}
export interface OrganizerAnalytics { totals: Omit<OrganizerEventStats, 'eventId' | 'title' | 'startsAt' | 'status' | 'slug' | 'citySlug'>; events: OrganizerEventStats[] }
/** `POST /v1/organizers/{id}/announcements`: how many attendees were told. */
export interface AnnouncementResult { recipients: number }

export type ReviewStatus = 'pending' | 'approved' | 'rejected';
/** `GET /v1/organizers/{id}/events` (team only): `status` says where the event is, `reviewStatus` whether moderation passed. */
export interface OrganizerEvent extends EventCard {
  reviewStatus?: ReviewStatus | null;
  /** The moderator's note to the organiser; only for `status: 'rejected'`. */
  rejectionReason?: string | null;
}

export interface VenueDetail extends VenueSummary {
  description: string | null; images: ImageRef[]; website: string | null; instagramHandle: string | null;
  openingHours: Record<string, string> | null; organizers: OrganizerSummary[]; upcoming: EventCard[]; canEdit: boolean;
  /** Photos in `images` that visitors added; each can be reported as `venue_photo`. */
  visitorPhotoIds: Uuid[];
}

// ------------------------------------------------------------------ places and "I'm going"

export type GoingWindow = 'morning' | 'afternoon' | 'evening' | 'late_night';

/** "I'm going to this place on this date." `date` is the local date in the venue's city (YYYY-MM-DD). */
export interface GoingEntry { date: string; window: GoingWindow | null; visibility: Visibility3; note: string | null }

export interface GoingDay {
  date: string;
  /** Everyone planning to be there (all visibilities); identities are listed only as far as each person's visibility allows. */
  count: number;
  /** People the viewer follows who are going (up to 6). */
  friends: UserSummary[];
  /** Other people the viewer is allowed to see (public, or followers-visible and following the viewer), up to 12. */
  people: UserSummary[];
  mine: GoingEntry | null;
}
export interface VenueGoing { venueId: Uuid; timezone: string; days: GoingDay[] }

export interface GoingPlan {
  venue: VenueSummary; entry: GoingEntry;
  /** People the viewer follows who are going to the same place on the same date. */
  overlap: { count: number; sample: UserSummary[] };
}

/** A place card for the hangouts lists, ranked by popularity, distance and who is going. */
export interface HangoutCard extends VenueSummary {
  going: { date: string | null; count: number; friends: Friends };
  /** The signed-in viewer plans to be here on the card's date (or within its range: the week, or the weekend). */
  viewerGoing?: boolean;
  /** The first such date (YYYY-MM-DD); null when not going. */
  viewerDate?: string | null;
}
export interface Friends { count: number; sample: UserSummary[] }

// ------------------------------------------------------------------ home, search

export interface CollectionRef { id: Uuid; slug: string; title: string; subtitle: string | null; cover: ImageRef | null }

/** `GET /v1/collections/{id}`: items in the curator's order; narrow on `type`. */
export type CollectionItem =
  | { type: 'event'; event: EventCard }
  | { type: 'venue'; venue: VenueSummary }
  | { type: 'community'; community: CommunitySummary };
export interface CollectionDetail extends CollectionRef { citySlug: string; items: CollectionItem[] }

export type HomeSection =
  | { id: string; kind: 'events'; layout: 'hero' | 'carousel' | 'list'; title: string; subtitle: string | null; seeAll: string | null; items: EventCard[] }
  | { id: string; kind: 'communities'; layout: 'carousel'; title: string; subtitle: string | null; seeAll: string | null; items: CommunitySummary[] }
  | { id: string; kind: 'venues'; layout: 'carousel'; title: string; subtitle: string | null; seeAll: string | null; items: VenueSummary[] }
  | { id: string; kind: 'hangouts'; layout: 'carousel' | 'list'; title: string; subtitle: string | null; seeAll: string | null; items: HangoutCard[] }
  | { id: string; kind: 'going'; layout: 'carousel'; title: string; subtitle: string | null; seeAll: string | null; items: GoingPlan[] }
  | { id: string; kind: 'plans'; layout: 'carousel'; title: string; subtitle: string | null; seeAll: string | null; items: PlanSummary[] }
  | { id: string; kind: 'categories'; layout: 'chips'; title: string; subtitle: string | null; seeAll: string | null; items: CategoryChip[] }
  | { id: string; kind: 'collections'; layout: 'carousel'; title: string; subtitle: string | null; seeAll: string | null; items: CollectionRef[] };

export interface HomeFeed {
  city: City; generatedAt: IsoTime; sections: HomeSection[];
  /** True when the city has no confirmed events yet; the feed then shows curated suggestions and says so. */
  curatedOnly: boolean;
  /** The rotation used (0..15): the requested `variant`, else one that changes every 4 hours. */
  variant?: number;
}

export interface SearchResults {
  query: string;
  events: EventCard[]; venues: VenueSummary[]; communities: CommunitySummary[];
  users: UserSummary[]; organizers: OrganizerSummary[];
  locations: { name: string; citySlug: string; center: LatLng; venueCount: number }[];
}
export type SearchType = 'events' | 'venues' | 'communities' | 'users' | 'organizers' | 'locations';

export interface Suggestion {
  type: 'event' | 'venue' | 'community' | 'category' | 'location' | 'query';
  label: string; sublabel: string | null; path: string | null;
}

export interface EventQuery {
  city?: string; q?: string; category?: string; when?: 'today' | 'tomorrow' | 'weekend' | 'week';
  from?: IsoTime; to?: IsoTime; free?: boolean; priceMax?: number;
  sort?: 'relevance' | 'date' | 'popular' | 'distance'; lat?: number; lng?: number; radiusKm?: number;
  venueId?: Uuid; organizerId?: Uuid; communityId?: Uuid; cursor?: string; limit?: number;
}

// ------------------------------------------------------------------ communities

export interface CommunitySummary {
  id: Uuid; slug: string; citySlug: string; name: string; description: string | null;
  cover: ImageRef | null; category: CategoryChip | null; memberCount: number;
  visibility: 'public' | 'private'; joinPolicy: 'open' | 'approval'; confidence: 'confirmed' | 'demo';
  me: { role: 'owner' | 'moderator' | 'member'; status: 'active' | 'pending' | 'banned' } | null;
  memberSample: UserSummary[];
}
export type CommunityStatus = 'active' | 'pending_review' | 'hidden' | 'removed';
export interface CommunityDetail extends CommunitySummary {
  owner: UserSummary | null; moderators: UserSummary[]; upcoming: EventCard[]; shareUrl: string;
  canEdit: boolean; canModerate: boolean; conversationId: Uuid | null; createdAt: IsoTime;
  /** Review state, only for the owner, moderators and staff (null for others). `pending_review` communities aren't public yet. */
  status?: CommunityStatus | null;
}
export interface CommunityMember { user: UserSummary; role: 'owner' | 'moderator' | 'member'; status: 'active' | 'pending' | 'banned'; joinedAt: IsoTime }
/** `PUT /v1/communities/{id}/membership`: `pending` when the community approves members. */
export type CommunityMembership = NonNullable<CommunitySummary['me']>;
export interface CommunityPost {
  id: Uuid; author: UserSummary; body: string; image: ImageRef | null; event: EventCard | null;
  pinned: boolean; createdAt: IsoTime; canDelete: boolean;
}
export interface CommunityInput {
  name: string; description?: string | null; categoryId?: string | null; cityId: Uuid;
  coverImageId?: Uuid | null; visibility?: 'public' | 'private'; joinPolicy?: 'open' | 'approval';
}

// ------------------------------------------------------------------ squad plans

export type PlanStatus = 'voting' | 'finalized' | 'cancelled' | 'completed';
export interface PlanSummary {
  id: Uuid; title: string; timeLabel: string | null; startsAt: IsoTime | null; status: PlanStatus;
  /** IANA zone of the plan's city; show `startsAt` in it. Null when the plan has no city. */
  timeZone?: string | null;
  memberCount: number; optionCount: number; host: UserSummary; cover: ImageRef | null;
  me: { role: 'host' | 'member'; status: 'invited' | 'joined' | 'declined' | 'left' } | null;
}
export interface PlanOption {
  id: Uuid; title: string; note: string | null; event: EventCard | null; venue: VenueSummary | null;
  position: number; votes: number; voters: UserSummary[]; votedByMe: boolean;
  /** Who added it (members only; null for blocked or deleted people). That person and the host may remove it while voting. */
  createdBy?: Uuid | null;
}
export interface PlanMember { user: UserSummary; role: 'host' | 'member'; status: 'invited' | 'joined' | 'declined' | 'left'; joinedAt: IsoTime }
export interface PlanDetail extends PlanSummary {
  description: string | null; city: { slug: string; name: string } | null; endsAt: IsoTime | null;
  options: PlanOption[]; members: PlanMember[]; chosenOptionId: Uuid | null;
  joinPolicy: 'link' | 'invited_only'; maxMembers: number; votingClosesAt: IsoTime | null;
  /** Public invitation link. Only returned to members. */
  shareUrl: string | null; conversationId: Uuid | null; createdAt: IsoTime;
}
/** Public preview of a plan reached through a share link. Reveals no member list. */
export interface PlanPreview {
  title: string; timeLabel: string | null; startsAt: IsoTime | null; status: PlanStatus; host: UserSummary;
  /** IANA zone of the plan's city, as on PlanSummary. */
  timeZone?: string | null;
  memberCount: number; maxMembers: number;
  /** `coverUrl` is null when there is no photo, or only a stand-in one while `standInPhotos` is off. */
  options: { title: string; coverUrl: string | null }[]; joinable: boolean;
}
export interface PlanInput {
  title: string; description?: string | null; timeLabel?: string | null; startsAt?: IsoTime | null; endsAt?: IsoTime | null;
  cityId?: Uuid | null; joinPolicy?: 'link' | 'invited_only'; maxMembers?: number; votingClosesAt?: IsoTime | null;
  options?: PlanOptionInput[];
}
export interface PlanOptionInput { title: string; note?: string | null; eventId?: Uuid | null; venueId?: Uuid | null }

export interface Invitation {
  id: Uuid; kind: 'plan' | 'event' | 'community'; inviter: UserSummary; message: string | null; createdAt: IsoTime;
  status: 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
  plan: PlanSummary | null; event: EventCard | null; community: CommunitySummary | null;
}

// ------------------------------------------------------------------ activity and messaging

export type NotificationType =
  | 'follow' | 'follow_request' | 'invitation' | 'plan_update' | 'plan_vote' | 'plan_finalized' | 'plan_cancelled'
  | 'event_reminder' | 'event_changed' | 'event_cancelled' | 'event_approved' | 'event_rejected'
  | 'community_update' | 'community_join_request' | 'organizer_announcement' | 'organizer_verified'
  | 'organizer_rejected' | 'message' | 'moderation' | 'system' | 'going_friend' | 'going_match';

export interface TargetRef {
  kind: 'event' | 'plan' | 'community' | 'user' | 'conversation' | 'organizer' | 'venue' | 'none';
  id: Uuid | null; citySlug: string | null; slug: string | null; username: string | null;
}
export interface AppNotification {
  id: Uuid; type: NotificationType; title: string; body: string | null; actor: UserSummary | null;
  target: TargetRef; readAt: IsoTime | null; createdAt: IsoTime;
}

export interface Message {
  id: number; conversationId: Uuid; sender: UserSummary | null; kind: 'text' | 'system'; body: string;
  replyToId: number | null; createdAt: IsoTime; deleted: boolean; clientMsgId: Uuid | null;
}
/** `GET /v1/conversations/unread-count`: muted chats excluded; each conversation counts at most 100 messages. */
export interface UnreadMessages { count: number; conversations: number }
export interface Conversation {
  id: Uuid; kind: 'event' | 'plan' | 'community' | 'dm'; title: string; subtitle: string | null;
  avatar: ImageRef | null; participants: UserSummary[]; lastMessage: Message | null; unreadCount: number;
  muted: boolean; target: TargetRef;
  /** You may remove other people's messages here: community owners and moderators, the plan host, platform moderators in event chats. */
  canModerate?: boolean;
}

// ------------------------------------------------------------------ safety, uploads, analytics

export type ReportTargetType = 'user' | 'event' | 'venue' | 'venue_photo' | 'community' | 'community_post' | 'comment' | 'message' | 'plan' | 'organizer';
export type ReportReason = 'spam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'scam' | 'misleading' | 'illegal' | 'underage' | 'duplicate' | 'other';
export interface ReportInput { targetType: ReportTargetType; targetId: string; reason: ReportReason; details?: string | null }

export type AnalyticsEventName =
  | 'app_open' | 'registration_completed' | 'onboarding_completed' | 'city_selected' | 'interests_selected'
  | 'event_impression' | 'event_click' | 'event_view' | 'event_save' | 'event_unsave' | 'event_interested' | 'event_going' | 'event_share'
  | 'invite_sent' | 'plan_created' | 'plan_joined' | 'plan_voted' | 'community_joined' | 'search_performed' | 'map_opened'
  | 'venue_view' | 'community_view' | 'organizer_event_created' | 'going_set' | 'going_cleared' | 'hangouts_view' | 'plan_from_going';
export interface AnalyticsEventInput {
  name: AnalyticsEventName; occurredAt?: IsoTime; entityType?: 'event' | 'venue' | 'community' | 'plan' | 'organizer' | null;
  entityId?: Uuid | null; surface?: string | null; props?: Record<string, string | number | boolean>;
}
export interface AnalyticsBatch {
  anonId: Uuid; platform: 'android' | 'ios' | 'web'; citySlug?: string | null;
  /** How the visit started: campaign fields from the landing URL (letters, digits, spaces and `_.+~-`, up to 64 characters). */
  utmSource?: string | null; utmMedium?: string | null; utmCampaign?: string | null;
  /** The referring site's host only (e.g. "www.google.com"), never a full URL. */
  referrerHost?: string | null;
  events: AnalyticsEventInput[];
}

/** `GET /v1/credits/photos`: one entry per source page of a third-party library photo. */
export interface PhotoCredit {
  id: Uuid; author: string | null; license: string | null; licenseUrl: string | null; sourceUrl: string; alt: string | null; thumbnailUrl: string;
}

// ------------------------------------------------------------------ admin

/** A city as admins see it: `intro` in the request language plus every stored language. */
export interface AdminCity extends City { intros: Record<string, string> | null }

export interface AdminUserRow extends UserSummary {
  email: string | null; role: 'user' | 'moderator' | 'admin'; status: 'active' | 'suspended' | 'deleted';
  citySlug: string | null; createdAt: IsoTime; lastSeenAt: IsoTime | null; reportCount: number;
}
export interface AdminEventRow extends EventCard {
  createdBy: UserSummary | null; createdAt: IsoTime; sourceName: string | null; duplicateOf: Uuid | null; reportCount: number;
}
export interface AdminOrganizerRow extends OrganizerSummary {
  owner: UserSummary; verificationStatus: 'none' | 'pending' | 'verified' | 'rejected';
  evidence: string | null; requestId: Uuid | null; requestedAt: IsoTime | null; eventCount: number;
}
export interface AdminReport {
  id: Uuid; reporter: UserSummary; targetType: ReportTargetType; targetId: string; reason: ReportReason; details: string | null;
  status: 'open' | 'reviewing' | 'actioned' | 'dismissed'; createdAt: IsoTime; targetPreview: { title: string; path: string | null } | null;
  openReportsOnTarget: number;
}
export interface DuplicateGroup { key: string; events: AdminEventRow[] }
export interface EventSourceRow {
  id: Uuid; kind: string; name: string; baseUrl: string | null; permissionStatus: 'permitted' | 'pending' | 'unknown';
  enabled: boolean; lastSyncedAt: IsoTime | null; eventCount: number; licenseNote: string | null;
  cityId?: Uuid | null; termsUrl?: string | null; refreshIntervalMinutes?: number | null;
}
export interface ImportResult { created: number; updated: number; skipped: number; duplicates: number; errors: { row: number; message: string }[] }

export interface AdminOverview {
  generatedAt: IsoTime;
  counts: { users: number; activeUsers: number; suspendedUsers: number; eventsPublished: number; upcomingEvents: number; venues: number;
    communities: number; organizers: number; verifiedOrganizers: number; citiesLive: number; sourcesEnabled: number };
  queues: { eventsPending: number; reportsOpen: number; organizerRequests: number; venuesPending: number; communitiesPending: number };
}
export interface AdminVenueRow {
  id: Uuid; slug: string; citySlug: string; name: string; venueType: string; source: 'user' | 'admin' | 'osm' | 'curated' | 'demo';
  status: 'active' | 'pending_review' | 'hidden'; locality: string | null; address: string | null; createdBy: UserSummary | null;
  createdAt: IsoTime; reportCount: number;
}
export interface AdminCommunityRow {
  id: Uuid; slug: string; citySlug: string; name: string; status: 'active' | 'pending_review' | 'hidden' | 'removed';
  visibility: 'public' | 'private'; memberCount: number; owner: UserSummary | null; createdAt: IsoTime; reportCount: number;
}
export interface AdminCollection {
  id: Uuid; cityId: Uuid; citySlug: string; slug: string; title: string; subtitle: string | null; coverImageId: Uuid | null;
  position: number; status: 'draft' | 'published'; items: { type: 'event' | 'venue' | 'community'; id: Uuid; title: string | null }[]; createdAt: IsoTime;
}
export interface SourceRun {
  id: Uuid; startedAt: IsoTime; finishedAt: IsoTime | null; created: number; updated: number; skipped: number; duplicates: number; errors: number; note: string | null;
}
export interface FeaturedSlot {
  id: Uuid; cityId: Uuid; citySlug: string; event: { id: Uuid; slug: string; title: string; status: EventStatus };
  position: number; startsAt: IsoTime; endsAt: IsoTime; active: boolean; createdAt: IsoTime;
}
export interface AuditEntry {
  id: number; actor: UserSummary | null; action: string; targetType: string | null; targetId: string | null; createdAt: IsoTime; meta: Record<string, unknown> | null;
}

export interface AnalyticsSummary {
  range: { from: IsoTime; to: IsoTime };
  registeredUsers: number; newUsers: number; dau: number; wau: number; mau: number;
  /** Distinct users in the last 7 days who saved, marked interest/going, shared, created or joined a plan, or joined a community. */
  weeklyMeaningfulUsers: number;
  eventsPublished: number; impressions: number; clicks: number; saves: number; shares: number; interested: number; going: number;
  newUsersByCity: { citySlug: string; users: number }[];
  daily: { day: string; users: number; impressions: number; saves: number; interested: number; shares: number; registrations: number }[];
  retention: { cohortWeek: string; size: number; week1: number; week2: number; week4: number }[];
  topEvents: { eventId: Uuid; title: string; impressions: number; saves: number; interested: number }[];
  organizerActivity: { organizerId: Uuid; name: string; eventsPublished: number; interested: number; saves: number }[];
}
