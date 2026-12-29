package app.irlaround.api.organizers;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Idempotency;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.Cities;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.EventCardsService;
import app.irlaround.api.events.EventNotifier;
import app.irlaround.api.events.EventKeys;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CityRef;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.OrganizerDetail;
import app.irlaround.api.model.Dtos.OrganizerSummary;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.venues.VenueCardsService;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Organizer profiles, verification requests, announcements and the organizers a user belongs to. */
@Component
public class OrganizerService {
    private static final Set<String> PATCHABLE = Set.of("name", "description", "cityId", "website", "instagramHandle", "logoImageId");
    private static final int MAX_OWNED = 5;
    private static final int MAX_ANNOUNCEMENTS_PER_DAY = 3;

    public record Input(String name, String description, UUID cityId, String website, String instagramHandle, UUID logoImageId) { }

    public record Announced(int recipients) { }

    /** A team member's view of one event: the card plus where moderation stands. */
    public record OrganizerEvent(@JsonUnwrapped EventCard card, String reviewStatus, String rejectionReason) { }

    private record Row(UUID id, String slug, String name, String description, String website, String instagram, String citySlug, String cityName, String verification,
                       String status, boolean member, java.time.Instant createdAt, OrganizerSummary summary) { }

    private final Db db;
    private final Cities cities;
    private final EventAccess access;
    private final EventCardsService eventCards;
    private final VenueCardsService venueCards;
    private final Images images;
    private final Memberships memberships;
    private final RateLimits limits;
    private final Idempotency idempotency;
    private final EventNotifier notifier;
    private final AuditLog audit;
    private final TransactionTemplate tx;

    public OrganizerService(Db db, Cities cities, EventAccess access, EventCardsService eventCards, VenueCardsService venueCards, Images images,
                            Memberships memberships, RateLimits limits, Idempotency idempotency, EventNotifier notifier, AuditLog audit,
                            PlatformTransactionManager txManager) {
        this.db = db;
        this.cities = cities;
        this.access = access;
        this.eventCards = eventCards;
        this.venueCards = venueCards;
        this.images = images;
        this.memberships = memberships;
        this.limits = limits;
        this.idempotency = idempotency;
        this.notifier = notifier;
        this.audit = audit;
        this.tx = new TransactionTemplate(txManager);
    }

    // ------------------------------------------------------------------ create and update

    public OrganizerDetail create(UUID user, Input in) {
        UUID id = tx.execute(status -> {
            Caller caller = access.caller(user);
            Checked c = check(in, caller, null);
            idempotency.guard(user, "POST /v1/organizers", c.name().toLowerCase(Locale.ROOT));
            if (!caller.staff()) {
                limits.require("organizer-create:" + user, 5, 86400);
                long owned = db.count("SELECT count(*) FROM irl.organizers WHERE owner_id = :u AND status = 'active'", Db.p("u", user));
                if (owned >= MAX_OWNED) throw ApiException.conflict("You already manage " + MAX_OWNED + " organisers.");
            }
            UUID organizerId = UUID.randomUUID();
            db.update("INSERT INTO irl.organizers (id, owner_id, city_id, slug, name, description, logo_media_id, website, instagram_handle) "
                            + "VALUES (:id, :owner, :city, :slug, :name, :description, :logo, :website, :instagram)",
                    Db.p("id", organizerId, "owner", user, "city", c.cityId(), "slug", uniqueSlug(c.name()), "name", c.name(), "description", c.description(),
                            "logo", c.logo(), "website", c.website(), "instagram", c.instagram()));
            db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'owner')", Db.p("o", organizerId, "u", user));
            return organizerId;
        });
        return detail(id, access.caller(user));
    }

    public OrganizerDetail update(UUID user, UUID id, JsonNode patch) {
        tx.executeWithoutResult(status -> {
            Caller caller = access.caller(user);
            if (!patch.isObject()) throw ApiException.badRequest("Send the fields to change.");
            patch.fieldNames().forEachRemaining(name -> {
                if (!PATCHABLE.contains(name)) throw ApiException.invalid(name, "That field can't be changed.");
            });
            Row row = lock(id);
            requireMember(row, caller);
            Input merged = new Input(
                    patch.has("name") ? text(patch.get("name")) : row.name(),
                    patch.has("description") ? text(patch.get("description")) : row.description(),
                    patch.has("cityId") ? uuid(patch.get("cityId"), "cityId") : cityIdOf(id),
                    patch.has("website") ? text(patch.get("website")) : row.website(),
                    patch.has("instagramHandle") ? text(patch.get("instagramHandle")) : row.instagram(),
                    patch.has("logoImageId") ? uuid(patch.get("logoImageId"), "logoImageId") : logoOf(id));
            Checked c = check(merged, caller, row);
            db.update("UPDATE irl.organizers SET name = :name, description = :description, city_id = :city, logo_media_id = :logo, website = :website, "
                            + "instagram_handle = :instagram, updated_at = now() WHERE id = :id",
                    Db.p("id", id, "name", c.name(), "description", c.description(), "city", c.cityId(), "logo", c.logo(), "website", c.website(), "instagram", c.instagram()));
        });
        return detail(id, access.caller(user));
    }

    private static String text(JsonNode node) {
        return node == null || node.isNull() ? null : node.asText();
    }

    private static UUID uuid(JsonNode node, String field) {
        if (node == null || node.isNull()) return null;
        try {
            return UUID.fromString(node.asText());
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid(field, "That value is not valid.");
        }
    }

    private UUID cityIdOf(UUID id) {
        return db.one("SELECT city_id FROM irl.organizers WHERE id = :id", Db.p("id", id), (rs, i) -> Db.uuid(rs, "city_id")).orElse(null);
    }

    private UUID logoOf(UUID id) {
        return db.one("SELECT logo_media_id FROM irl.organizers WHERE id = :id", Db.p("id", id), (rs, i) -> Db.uuid(rs, "logo_media_id")).orElse(null);
    }

    private record Checked(String name, String description, UUID cityId, UUID logo, String website, String instagram) { }

    private Checked check(Input in, Caller caller, Row existing) {
        Text.Checks checks = Text.checks();
        String name = Text.clean(in.name());
        checks.length(name == null ? "" : name, 2, 80, "name");
        String description = Text.clean(in.description());
        checks.length(description, 0, 1000, "description");
        UUID cityId = in.cityId();
        if (cityId != null) checks.require(cities.byId(cityId).filter(c -> !"hidden".equals(c.status())).isPresent(), "cityId", "Choose a city from the list.");
        String website = null;
        try {
            website = Text.httpsUrl("website", in.website());
        } catch (ApiException e) {
            checks.require(false, "website", e.getMessage());
        }
        if (website != null) checks.length(website, 0, 200, "website");
        String instagram = null;
        try {
            instagram = Text.instagram(in.instagramHandle());
        } catch (ApiException e) {
            checks.require(false, "instagramHandle", e.getMessage());
        }
        UUID logo = in.logoImageId();
        if (logo != null && !(existing != null && logo.equals(logoOf(existing.id())))) {
            checks.require(db.exists("SELECT 1 FROM irl.media_assets WHERE id = :id AND status = 'ready' AND (owner_id = :u OR :staff)",
                    Db.p("id", logo, "u", caller.id(), "staff", caller.staff())), "logoImageId", "Use a photo you uploaded.");
        }
        checks.verify();
        return new Checked(name, description, cityId, logo, website, instagram);
    }

    private String uniqueSlug(String name) {
        String base = EventKeys.slugBase(name);
        if (base.equals("event")) base = "organiser";
        for (int attempt = 0; attempt < 8; attempt++) {
            String slug = attempt == 0 && !db.exists("SELECT 1 FROM irl.organizers WHERE slug = :s", Db.p("s", base)) ? base : base + "-" + Text.slugSuffix();
            if (!db.exists("SELECT 1 FROM irl.organizers WHERE slug = :s", Db.p("s", slug))) return slug;
        }
        return base + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    // ------------------------------------------------------------------ verification and announcements

    public void requestVerification(UUID user, UUID id, String evidence) {
        tx.executeWithoutResult(status -> {
            Caller caller = access.caller(user);
            Row row = lock(id);
            requireMember(row, caller);
            String text = Text.clean(evidence);
            Text.checks().length(text == null ? "" : text, 10, 2000, "evidence").verify();
            if ("verified".equals(row.verification())) throw ApiException.conflict("This organiser is already verified.");
            if ("pending".equals(row.verification())) throw ApiException.conflict("A verification request is already waiting for review.");
            limits.require("organizer-verification:" + user, 5, 86400);
            db.update("INSERT INTO irl.organizer_verification_requests (organizer_id, evidence) VALUES (:o, :e)", Db.p("o", id, "e", text));
            db.update("UPDATE irl.organizers SET verification_status = 'pending', updated_at = now() WHERE id = :o", Db.p("o", id));
        });
    }

    /** Sends a message to everyone attending one of the organiser's published events; at most three per event in any 24 hours. */
    public Announced announce(UUID user, UUID id, UUID eventId, String message) {
        return tx.execute(status -> {
            Caller caller = access.caller(user);
            Row row = lock(id);
            requireMember(row, caller);
            String text = Text.clean(message);
            Text.checks().length(text == null ? "" : text, 3, 500, "message").verify();
            if (eventId == null) throw ApiException.invalid("eventId", "Choose the event.");
            record Ev(UUID id, String citySlug, String slug, String title) { }
            Ev event = db.one("SELECT e.id, c.slug AS city_slug, e.slug, e.title FROM irl.events e JOIN irl.cities c ON c.id = e.city_id "
                            + "WHERE e.id = :e AND e.organizer_id = :o AND e.status = 'published' FOR UPDATE OF e", Db.p("e", eventId, "o", id),
                    (rs, i) -> new Ev(Db.uuid(rs, "id"), rs.getString("city_slug"), rs.getString("slug"), rs.getString("title")))
                    .orElseThrow(() -> ApiException.invalid("eventId", "Choose a published event of this organiser."));
            long recent = db.count("SELECT count(*) FROM irl.organizer_announcements WHERE event_id = :e AND created_at > now() - interval '24 hours'", Db.p("e", eventId));
            if (recent >= MAX_ANNOUNCEMENTS_PER_DAY) throw ApiException.rateLimited(3600);
            UUID announcementId = UUID.randomUUID();
            db.update("INSERT INTO irl.organizer_announcements (id, organizer_id, event_id, author_id, message) VALUES (:id, :o, :e, :u, :m)",
                    Db.p("id", announcementId, "o", id, "e", eventId, "u", user, "m", text));
            int sent = notifier.announcement(new EventNotifier.EventRef(event.id(), event.citySlug(), event.slug(), event.title()), user, row.name(), text, announcementId);
            db.update("UPDATE irl.organizer_announcements SET recipients = :n WHERE id = :id", Db.p("n", sent, "id", announcementId));
            return new Announced(sent);
        });
    }

    // ------------------------------------------------------------------ the team's events

    private static final Set<String> EVENT_STATUSES = Set.of("draft", "pending_review", "published", "cancelled", "rejected", "removed", "completed");

    /**
     * Every event of the organiser for its team (and staff), whatever its state, latest start first. Removed ones only when asked
     * for. The rejection reason is the note the moderator wrote for the organiser.
     */
    public Cursors.Page<OrganizerEvent> events(UUID user, UUID id, String status, String cursor, Integer requested) {
        Caller caller = access.caller(user);
        requireMember(load(id, "").orElseThrow(ApiException::notFound), caller);
        String wanted = status == null || status.isBlank() ? null : status;
        if (wanted != null && !EVENT_STATUSES.contains(wanted)) throw ApiException.invalid("status", "Use an event status, for example pending_review or rejected.");
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        MapSqlParameterSource p = Db.p("o", id, "limit", limit + 1);
        String where = "e.organizer_id = :o AND " + (wanted == null ? "e.status <> 'removed'" : "e.status = :status");
        if (wanted != null) p.addValue("status", wanted);
        if (key != null) {
            where += " AND (coalesce(e.starts_at, e.created_at), e.id) < (cast(:t AS timestamptz), cast(:after AS uuid))";
            Db.add(p, "t", key.time());
            p.addValue("after", key.id());
        }
        record Ref(UUID id, String status, boolean published, Instant sortAt, String reason) { }
        List<Ref> rows = db.list("SELECT e.id, e.status, e.published_at IS NOT NULL AS published, coalesce(e.starts_at, e.created_at) AS sort_at, "
                        + "CASE WHEN e.status = 'rejected' THEN (SELECT ma.reason FROM irl.moderation_actions ma WHERE ma.target_type = 'event' "
                        + "AND ma.target_id = cast(e.id AS text) AND ma.action = 'reject' ORDER BY ma.created_at DESC LIMIT 1) END AS reason "
                        + "FROM irl.events e WHERE " + where + " ORDER BY coalesce(e.starts_at, e.created_at) DESC, e.id DESC LIMIT :limit", p,
                (rs, i) -> new Ref(Db.uuid(rs, "id"), rs.getString("status"), rs.getBoolean("published"), Db.instant(rs, "sort_at"), rs.getString("reason")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.sortAt(), r.id()), shown -> {
            Map<UUID, Ref> refs = new HashMap<>();
            shown.forEach(r -> refs.put(r.id(), r));
            return eventCards.load(shown.stream().map(Ref::id).toList(), caller, null, Viewer.lang()).stream()
                    .map(card -> new OrganizerEvent(card, reviewStatus(refs.get(card.id()).status(), refs.get(card.id()).published()), refs.get(card.id()).reason()))
                    .toList();
        });
    }

    private static String reviewStatus(String status, boolean published) {
        return switch (status) {
            case "pending_review" -> "pending";
            case "rejected" -> "rejected";
            case "published", "cancelled", "completed" -> "approved";
            default -> published ? "approved" : null;
        };
    }

    // ------------------------------------------------------------------ reads

    private Row lock(UUID id) {
        return load(id, "FOR UPDATE OF o").orElseThrow(ApiException::notFound);
    }

    private void requireMember(Row row, Caller caller) {
        if (!row.member() && !caller.staff()) throw row.status().equals("active") ? ApiException.forbidden("Only the organiser's team can do that.") : ApiException.notFound();
    }

    private java.util.Optional<Row> load(UUID id, String lock) {
        return load("o.id = :key", Db.p("key", id), lock);
    }

    private java.util.Optional<Row> load(String condition, MapSqlParameterSource p, String lock) {
        Caller caller = access.caller();
        EventAccess.bind(p, caller);
        String member = caller.signedIn() ? "EXISTS (SELECT 1 FROM irl.organizer_members om WHERE om.organizer_id = o.id AND om.user_id = :viewer)" : "FALSE";
        return db.one("SELECT o.id, o.slug, o.name, o.description, o.website, o.instagram_handle, o.verification_status, o.status, o.created_at, "
                        + "c.slug AS city_slug, c.name AS city_name, " + member + " AS member, " + Images.columns("lm", "logo")
                        + " FROM irl.organizers o LEFT JOIN irl.cities c ON c.id = o.city_id LEFT JOIN irl.media_assets lm ON lm.id = o.logo_media_id AND lm.status = 'ready' "
                        + "WHERE " + condition + " " + lock, p,
                (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), rs.getString("description"), rs.getString("website"),
                        rs.getString("instagram_handle"), rs.getString("city_slug"), rs.getString("city_name"), rs.getString("verification_status"),
                        rs.getString("status"), rs.getBoolean("member"), Db.instant(rs, "created_at"),
                        new OrganizerSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), images.read(rs, "logo"),
                                "verified".equals(rs.getString("verification_status")))));
    }

    public OrganizerDetail detail(UUID id, Caller caller) {
        return build(load("o.id = :key", Db.p("key", id), "").orElseThrow(ApiException::notFound), caller);
    }

    public OrganizerDetail bySlug(String slug, Caller caller) {
        return build(load("o.slug = :key", Db.p("key", slug == null ? "" : slug.toLowerCase(Locale.ROOT)), "").orElseThrow(ApiException::notFound), caller);
    }

    private OrganizerDetail build(Row row, Caller caller) {
        if (!"active".equals(row.status()) && !row.member() && !caller.staff()) throw ApiException.notFound();
        List<UUID> eventIds = db.column("SELECT e.id FROM irl.events e WHERE e.organizer_id = :o AND " + EventAccess.listed("e", caller)
                        + " AND e.starts_at >= now() - interval '30 days' AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= now() ORDER BY e.starts_at, e.id LIMIT 12",
                EventAccess.bind(Db.p("o", row.id()), caller), UUID.class);
        List<EventCard> upcoming = eventCards.load(eventIds, caller, null, Viewer.lang());
        List<UUID> venueIds = db.column("SELECT v.id FROM irl.venue_organizers vo JOIN irl.venues v ON v.id = vo.venue_id AND v.status = 'active' "
                + "WHERE vo.organizer_id = :o ORDER BY v.popularity DESC, v.id LIMIT 12", Db.p("o", row.id()), UUID.class);
        List<VenueSummary> venues = venueCards.load(venueIds, null, caller);
        boolean internal = row.member() || caller.staff();
        String verification = internal || "verified".equals(row.verification()) ? row.verification() : "none";
        return new OrganizerDetail(row.summary(), row.description(), row.website(), row.instagram(),
                row.citySlug() == null ? null : new CityRef(row.citySlug(), row.cityName()), upcoming, venues, verification, internal, row.createdAt());
    }

    public List<OrganizerDetail> mine(UUID user) {
        Caller caller = access.caller(user);
        List<UUID> ids = memberships.organizerIds(user);
        List<OrganizerDetail> out = new ArrayList<>();
        for (UUID id : ids) {
            try {
                out.add(detail(id, caller));
            } catch (ApiException e) {
                // an organiser that disappeared between the two queries is simply skipped
            }
        }
        return out;
    }
}
