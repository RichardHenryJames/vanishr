package app.irlaround.api.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;

/** JSON response shapes. The authoritative definition is packages/shared/src/types.ts; keep both in step. */
public final class Dtos {
    private Dtos() { }

    public record LatLng(double lat, double lng) { }

    /**
     * {@code representative}: an illustrative photo of the kind of place, not of this one; clients label it so. Library photos
     * carry no {@code attribution}, {@code license}, {@code licenseUrl} or {@code sourceUrl} (the credits page lists them all);
     * a visitor's photo is credited to them in {@code attribution}.
     */
    public record ImageRef(UUID id, Map<String, String> urls, int width, int height, String color, String alt, String attribution, boolean representative,
                           String license, String licenseUrl, String sourceUrl) { }

    /** {@code intro}: the city's own introduction in the request language. {@code content}: what the city has, in the catalog lists. */
    public record City(UUID id, String slug, String name, String nameLocal, String countryCode, String timezone, String currency,
                       String locale, LatLng center, int radiusKm, String status, String intro, CityContent content) { }

    /** Categories (with places, upcoming events or communities) and place types a city has, so clients can hide empty filters. */
    public record CityContent(List<String> categoryIds, List<String> venueTypeIds) { }

    public record Country(String code, Map<String, String> names, String currency, String defaultTimezone, List<String> languages, String status) { }

    public record CityRef(String slug, String name) { }

    public record Category(String id, Map<String, String> names, String icon, String color) { }

    public record Interest(String id, String categoryId, Map<String, String> names) { }

    public record VenueType(String id, String categoryId, Map<String, String> names, String icon) { }

    public record Meta(List<City> cities, List<Category> categories, List<Interest> interests, List<VenueType> venueTypes,
                       Map<String, String> minAppVersion, Map<String, Boolean> features, String webBaseUrl, String googleClientId,
                       List<Country> countries) { }

    public record UserSummary(UUID id, String username, String displayName, ImageRef avatar) { }

    public record ProfileSettings(String bio, String website, String instagramHandle, String visibility, String activityVisibility,
                                  String goingVisibility, boolean showAttended) { }

    public record FollowCounts(int followers, int following) { }

    public record Me(@JsonUnwrapped UserSummary user, String email, boolean emailVerified, String role, String locale, UUID cityId,
                     String citySlug, String referralCode, List<String> interestIds, ProfileSettings profile, boolean onboardingDone,
                     boolean adultConfirmed, FollowCounts counts, List<UUID> organizerIds) { }

    public record AuthResult(String accessToken, Instant accessTokenExpiresAt, String refreshToken, Me user, boolean isNewUser) {
        @Override public String toString() { return "AuthResult[redacted]"; }
    }

    public record Relationship(String following, boolean followedBy, boolean blocked, boolean isSelf) { }

    public record ProfileCounts(int followers, int following, int communities) { }

    public record UserProfile(@JsonUnwrapped UserSummary user, String bio, String website, String instagramHandle, CityRef city,
                              List<Interest> interests, ProfileCounts counts, Relationship relationship, boolean restricted,
                              List<CommunitySummary> communities, List<EventCard> upcoming, List<EventCard> attended) { }

    public record Preferences(Map<String, Boolean> notifications, String units) { }

    public record ReferralInfo(String code, String link, int signups, int activated) { }

    public record Price(boolean isFree, BigDecimal min, BigDecimal max, String currency, String label) { }

    public record CategoryChip(String id, String name, String color, String icon) { }

    public record OrganizerSummary(UUID id, String slug, String name, ImageRef logo, boolean verified) { }

    public record VenueRef(UUID id, String slug, String name) { }

    public record Friends(int count, List<UserSummary> sample) { }

    public record MyEvent(boolean saved, String attendance) { }

    public record EventCard(UUID id, String slug, String citySlug, String title, CategoryChip category, Instant startsAt, Instant endsAt,
                            String timezone, VenueRef venue, String locationName, LatLng location, Double distanceKm, Price price,
                            ImageRef cover, OrganizerSummary organizer, int interestedCount, int goingCount, int saveCount,
                            Friends friendsGoing, String confidence, String status, List<String> reasons, MyEvent me) { }

    public record Source(String name, String url) { }

    public record EventDetail(@JsonUnwrapped EventCard card, String description, String address, List<ImageRef> images,
                              List<CategoryChip> categories, String bookingUrl, String visibility, VenueSummary venueDetail,
                              int commentCount, int shareCount, Source source, Instant lastVerifiedAt, String cancelledReason,
                              String shareUrl, boolean canEdit, Instant createdAt, Instant updatedAt, UUID conversationId,
                              UUID cityId) { }

    public record VenueSummary(UUID id, String slug, String citySlug, String name, String locality, String address, LatLng location,
                               ImageRef cover, List<String> categoryIds, String kind, Double distanceKm, String confidence,
                               int upcomingCount, String venueType, String attribution, int goingThisWeek) { }

    public record VenueDetail(@JsonUnwrapped VenueSummary venue, String description, List<ImageRef> images, String website,
                              String instagramHandle, Map<String, String> openingHours, List<OrganizerSummary> organizers,
                              List<EventCard> upcoming, boolean canEdit, List<UUID> visitorPhotoIds) { }

    public record MapPin(UUID id, String slug, String citySlug, String title, String categoryId, String color, LatLng location,
                         Instant startsAt, String priceLabel, boolean isFree, String coverUrl) { }

    public record MapResponse(List<MapPin> pins, long total, boolean truncated) { }

    public record Comment(UUID id, UserSummary user, String body, Instant createdAt, UUID parentId, boolean canDelete) { }

    public record OrganizerDetail(@JsonUnwrapped OrganizerSummary organizer, String description, String website, String instagramHandle,
                                  CityRef city, List<EventCard> upcoming, List<VenueSummary> venues, String verificationStatus,
                                  boolean canEdit, Instant createdAt) { }

    public record EventStats(UUID eventId, String title, Instant startsAt, String status, long impressions, long views, long saves,
                             long interested, long going, long shares, String slug, String citySlug) { }

    public record StatTotals(long impressions, long views, long saves, long interested, long going, long shares) { }

    public record OrganizerAnalytics(StatTotals totals, List<EventStats> events) { }

    public record CollectionRef(UUID id, String slug, String title, String subtitle, ImageRef cover) { }

    public record HomeSection(String id, String kind, String layout, String title, String subtitle, String seeAll, List<?> items) { }

    /** {@code variant} is the rotation that was used (0..15). */
    public record HomeFeed(City city, Instant generatedAt, List<HomeSection> sections, boolean curatedOnly, int variant) { }

    public record Location(String name, String citySlug, LatLng center, long venueCount) { }

    public record SearchResults(String query, List<EventCard> events, List<VenueSummary> venues, List<CommunitySummary> communities,
                                List<UserSummary> users, List<OrganizerSummary> organizers, List<Location> locations) { }

    public record Suggestion(String type, String label, String sublabel, String path) { }

    public record Membership(String role, String status) { }

    public record CommunitySummary(UUID id, String slug, String citySlug, String name, String description, ImageRef cover,
                                   CategoryChip category, int memberCount, String visibility, String joinPolicy, String confidence,
                                   Membership me, List<UserSummary> memberSample) { }

    public record CommunityDetail(@JsonUnwrapped CommunitySummary community, UserSummary owner, List<UserSummary> moderators,
                                  List<EventCard> upcoming, String shareUrl, boolean canEdit, boolean canModerate,
                                  UUID conversationId, Instant createdAt, String status) { }

    public record CommunityMember(UserSummary user, String role, String status, Instant joinedAt) { }

    public record CommunityPost(UUID id, UserSummary author, String body, ImageRef image, EventCard event, boolean pinned,
                                Instant createdAt, boolean canDelete) { }

    public record PlanMembership(String role, String status) { }

    public record PlanSummary(UUID id, String title, String timeLabel, Instant startsAt, String timeZone, String status, int memberCount,
                              int optionCount, UserSummary host, ImageRef cover, PlanMembership me) { }

    public record PlanOption(UUID id, String title, String note, EventCard event, VenueSummary venue, int position, int votes,
                             List<UserSummary> voters, boolean votedByMe, UUID createdBy) { }

    public record PlanMember(UserSummary user, String role, String status, Instant joinedAt) { }

    public record PlanDetail(@JsonUnwrapped PlanSummary plan, String description, CityRef city, Instant endsAt, List<PlanOption> options,
                             List<PlanMember> members, UUID chosenOptionId, String joinPolicy, int maxMembers, Instant votingClosesAt,
                             String shareUrl, UUID conversationId, Instant createdAt) { }

    public record PreviewOption(String title, String coverUrl) { }

    public record PlanPreview(String title, String timeLabel, Instant startsAt, String timeZone, String status, UserSummary host, int memberCount,
                              int maxMembers, List<PreviewOption> options, boolean joinable) { }

    public record Invitation(UUID id, String kind, UserSummary inviter, String message, Instant createdAt, String status,
                             PlanSummary plan, EventCard event, CommunitySummary community) { }

    public record TargetRef(String kind, UUID id, String citySlug, String slug, String username) { }

    public record AppNotification(UUID id, String type, String title, String body, UserSummary actor, TargetRef target,
                                  Instant readAt, Instant createdAt) { }

    public record Message(long id, UUID conversationId, UserSummary sender, String kind, String body, Long replyToId,
                          Instant createdAt, boolean deleted, UUID clientMsgId) { }

    public record Messages(List<Message> items, boolean hasMore) { }

    public record Conversation(UUID id, String kind, String title, String subtitle, ImageRef avatar, List<UserSummary> participants,
                               Message lastMessage, long unreadCount, boolean muted, TargetRef target, boolean canModerate) { }

    public record AdminUserRow(@JsonUnwrapped UserSummary user, String email, String role, String status, String citySlug,
                               Instant createdAt, Instant lastSeenAt, long reportCount) { }

    public record AdminEventRow(@JsonUnwrapped EventCard card, UserSummary createdBy, Instant createdAt, String sourceName,
                                UUID duplicateOf, long reportCount) { }

    public record AdminOrganizerRow(@JsonUnwrapped OrganizerSummary organizer, UserSummary owner, String verificationStatus,
                                    String evidence, UUID requestId, Instant requestedAt, long eventCount) { }

    public record TargetPreview(String title, String path) { }

    public record AdminReport(UUID id, UserSummary reporter, String targetType, String targetId, String reason, String details,
                              String status, Instant createdAt, TargetPreview targetPreview, long openReportsOnTarget) { }

    public record DuplicateGroup(String key, List<AdminEventRow> events) { }

    public record EventSourceRow(UUID id, String kind, String name, String baseUrl, String permissionStatus, boolean enabled,
                                 Instant lastSyncedAt, long eventCount, String licenseNote, UUID cityId, String termsUrl,
                                 Integer refreshIntervalMinutes) { }

    public record RowError(int row, String message) { }

    public record ImportResult(int created, int updated, int skipped, int duplicates, List<RowError> errors) { }

    public record CityUsers(String citySlug, long users) { }

    public record DayStats(String day, long users, long impressions, long saves, long interested, long shares, long registrations) { }

    public record Retention(String cohortWeek, long size, long week1, long week2, long week4) { }

    public record TopEvent(UUID eventId, String title, long impressions, long saves, long interested) { }

    public record OrganizerActivity(UUID organizerId, String name, long eventsPublished, long interested, long saves) { }

    public record Range(Instant from, Instant to) { }

    public record AnalyticsSummary(Range range, long registeredUsers, long newUsers, long dau, long wau, long mau,
                                   long weeklyMeaningfulUsers, long eventsPublished, long impressions, long clicks, long saves,
                                   long shares, long interested, long going, List<CityUsers> newUsersByCity, List<DayStats> daily,
                                   List<Retention> retention, List<TopEvent> topEvents, List<OrganizerActivity> organizerActivity) { }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AuditEntry(long id, UserSummary actor, String action, String targetType, String targetId, Instant createdAt,
                             Object meta) { }
}
