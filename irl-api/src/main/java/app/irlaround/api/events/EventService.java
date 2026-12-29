package app.irlaround.api.events;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Growth;
import app.irlaround.api.common.Idempotency;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.EventDetail;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.Source;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.organizers.Memberships;
import app.irlaround.api.safety.AutoModeration;
import app.irlaround.api.venues.VenueCardsService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Event creation, editing, cancelling, removal and the detail view. Every write is one transaction. */
@Component
public class EventService {
    private static final java.util.Set<String> PATCHABLE = java.util.Set.of("title", "description", "categoryId", "extraCategoryIds", "venueId",
            "organizerId", "cityId", "location", "locationName", "address", "startsAt", "endsAt", "timezone", "priceMin", "priceMax", "currency",
            "isFree", "bookingUrl", "coverImageId", "imageIds", "visibility");

    public record Created(UUID id) { }

    private record Existing(UUID id, UUID cityId, String citySlug, String slug, String status, String visibility, UUID createdBy,
                            UUID organizerId, String dedupeKey, boolean canEdit, EventInput input) { }

    private final Db db;
    private final Cities cities;
    private final EventAccess access;
    private final EventRules rules;
    private final EventCardsService cards;
    private final VenueCardsService venueCards;
    private final Images images;
    private final Memberships memberships;
    private final ObjectMapper json;
    private final Clock clock;
    private final Idempotency idempotency;
    private final RateLimits limits;
    private final Growth growth;
    private final IrlProperties properties;
    private final EventNotifier notifier;
    private final AuditLog audit;
    private final AutoModeration auto;
    private final TransactionTemplate tx;

    public EventService(Db db, Cities cities, EventAccess access, EventRules rules, EventCardsService cards, VenueCardsService venueCards,
                        Images images, Memberships memberships, ObjectMapper json, Clock clock, Idempotency idempotency, RateLimits limits,
                        Growth growth, IrlProperties properties, EventNotifier notifier, AuditLog audit, AutoModeration auto,
                        PlatformTransactionManager txManager) {
        this.db = db;
        this.cities = cities;
        this.access = access;
        this.rules = rules;
        this.cards = cards;
        this.venueCards = venueCards;
        this.images = images;
        this.memberships = memberships;
        this.json = json;
        this.clock = clock;
        this.idempotency = idempotency;
        this.limits = limits;
        this.growth = growth;
        this.properties = properties;
        this.notifier = notifier;
        this.audit = audit;
        this.auto = auto;
        this.tx = new TransactionTemplate(txManager);
    }

    // ------------------------------------------------------------------ create

    public EventDetail create(UUID user, EventInput input, String idempotencyKey) {
        boolean keyed = idempotencyKey != null && !idempotencyKey.isBlank();
        Created created = idempotency.run(user, "POST /v1/events", idempotencyKey, Created.class,
                () -> new Created(tx.execute(status -> createInTransaction(user, input, !keyed))));
        return detail(created.id(), access.caller(user), null);
    }

    private UUID createInTransaction(UUID user, EventInput input, boolean guard) {
        Caller caller = access.caller(user);
        EventRules.Draft draft = rules.validate(input, caller, null);
        String key = EventKeys.dedupeKey(draft.title(), draft.startsAt(), draft.city().zone(), draft.venueId(), draft.lat(), draft.lng());
        if (!caller.staff() && duplicateExists(draft.city().id(), key, null))
            throw ApiException.duplicate("This event is already listed. Check before adding it again.");
        if (guard) idempotency.guard(user, "POST /v1/events", key);
        if (!caller.staff()) limits.require("event-create:" + user, memberships.belongsToAny(user) ? 10 : 3, 86400);
        boolean publish = caller.staff() || draft.organizerVerified() || "unlisted".equals(draft.visibility()) || auto.publishes(user);
        UUID id = UUID.randomUUID();
        String slug = uniqueSlug(draft.city().id(), draft.title());
        db.update("INSERT INTO irl.events (id, city_id, slug, title, description, primary_category_id, venue_id, organizer_id, created_by, location, location_name, "
                        + "address, starts_at, ends_at, timezone, price_min, price_max, currency, is_free, booking_url, cover_media_id, image_ids, visibility, "
                        + "confidence, status, dedupe_key, published_at) VALUES (:id, :city, :slug, :title, :description, :category, :venue, :organizer, :user, "
                        + "ST_GeogFromText(cast(:wkt AS text)), :locationName, :address, :startsAt, :endsAt, :timezone, :min, :max, :currency, :free, :url, "
                        + ":cover, cast(:images AS uuid[]), :visibility, 'confirmed', :status, :key, CASE WHEN :status = 'published' THEN now() ELSE NULL END)",
                write(draft, Db.p("id", id, "city", draft.city().id(), "slug", slug, "user", user, "status", publish ? "published" : "pending_review", "key", key)));
        saveExtraCategories(id, draft.extraCategoryIds());
        growth.firstAction(user, "event_create");
        return id;
    }

    private MapSqlParameterSource write(EventRules.Draft d, MapSqlParameterSource p) {
        String wkt = d.lat() == null || d.lng() == null ? null : String.format(Locale.ROOT, "SRID=4326;POINT(%.6f %.6f)", d.lng(), d.lat());
        Db.add(p, "startsAt", d.startsAt());
        Db.add(p, "endsAt", d.endsAt());
        return p.addValue("title", d.title()).addValue("description", d.description()).addValue("category", d.categoryId())
                .addValue("venue", d.venueId()).addValue("organizer", d.organizerId()).addValue("wkt", wkt).addValue("locationName", d.locationName())
                .addValue("address", d.address()).addValue("timezone", d.timezone())
                .addValue("min", d.priceMin()).addValue("max", d.priceMax()).addValue("currency", d.currency()).addValue("free", d.free())
                .addValue("url", d.bookingUrl()).addValue("cover", d.coverImageId())
                .addValue("images", "{" + String.join(",", d.imageIds().stream().map(UUID::toString).toList()) + "}")
                .addValue("visibility", d.visibility());
    }

    private void saveExtraCategories(UUID eventId, List<String> extra) {
        db.update("DELETE FROM irl.event_categories WHERE event_id = :e", Db.p("e", eventId));
        db.batch("INSERT INTO irl.event_categories (event_id, category_id) VALUES (:e, :c)", extra.stream().map(c -> Db.p("e", eventId, "c", c)).toList());
    }

    private boolean duplicateExists(UUID cityId, String key, UUID except) {
        return db.exists("SELECT 1 FROM irl.events WHERE city_id = :c AND dedupe_key = :k AND status IN ('published', 'pending_review', 'draft') "
                + "AND duplicate_of IS NULL AND (cast(:self AS uuid) IS NULL OR id <> :self)", Db.p("c", cityId, "k", key, "self", except));
    }

    private String uniqueSlug(UUID cityId, String title) {
        for (int attempt = 0; attempt < 8; attempt++) {
            String slug = EventKeys.slugCandidate(title);
            if (!db.exists("SELECT 1 FROM irl.events WHERE city_id = :c AND slug = :s", Db.p("c", cityId, "s", slug))) return slug;
        }
        return EventKeys.slugBase(title) + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    // ------------------------------------------------------------------ update, cancel, remove

    public EventDetail update(UUID user, UUID id, JsonNode patch) {
        tx.executeWithoutResult(status -> updateInTransaction(user, id, patch));
        return detail(id, access.caller(user), null);
    }

    private void updateInTransaction(UUID user, UUID id, JsonNode patch) {
        Caller caller = access.caller(user);
        Existing ex = loadEditable(id, caller);
        if (!patch.isObject()) throw ApiException.badRequest("Send the fields to change.");
        patch.fieldNames().forEachRemaining(name -> {
            if (!PATCHABLE.contains(name)) throw ApiException.invalid(name, "That field can't be changed.");
        });
        if (patch.has("cityId") && !patch.get("cityId").isNull() && !patch.get("cityId").asText().equals(ex.cityId().toString()))
            throw ApiException.invalid("cityId", "An event can't move to another city.");
        switch (ex.status()) {
            case "removed" -> throw ApiException.conflict("This event was removed.");
            case "completed", "cancelled" -> throw ApiException.conflict("This event has ended or was cancelled, so it can't be edited.");
            default -> { }
        }
        EventInput merged = merge(ex.input(), patch);
        EventRules.Draft d = rules.validate(merged, caller, ex.input());
        String key = EventKeys.dedupeKey(d.title(), d.startsAt(), d.city().zone(), d.venueId(), d.lat(), d.lng());
        if (!caller.staff() && !key.equals(ex.dedupeKey()) && duplicateExists(d.city().id(), key, id))
            throw ApiException.duplicate("This event is already listed. Check before adding it again.");
        boolean trusted = caller.staff() || d.organizerVerified() || auto.publishes(user);
        String status = ex.status();
        if ("rejected".equals(status)) status = trusted || "unlisted".equals(d.visibility()) ? "published" : "pending_review";
        else if ("published".equals(status) && "unlisted".equals(ex.visibility()) && "public".equals(d.visibility()) && !trusted) status = "pending_review";
        MapSqlParameterSource p = write(d, Db.p("id", id, "key", key, "status", status));
        db.update("UPDATE irl.events SET title = :title, description = :description, primary_category_id = :category, venue_id = :venue, organizer_id = :organizer, "
                + "location = ST_GeogFromText(cast(:wkt AS text)), location_name = :locationName, address = :address, starts_at = :startsAt, ends_at = :endsAt, "
                + "timezone = :timezone, price_min = :min, price_max = :max, currency = :currency, is_free = :free, booking_url = :url, cover_media_id = :cover, "
                + "image_ids = cast(:images AS uuid[]), visibility = :visibility, dedupe_key = :key, status = :status, "
                + "published_at = CASE WHEN :status = 'published' AND published_at IS NULL THEN now() ELSE published_at END, updated_at = now() WHERE id = :id", p);
        saveExtraCategories(id, d.extraCategoryIds());
        EventInput old = ex.input();
        boolean timeChanged = !Objects.equals(old.startsAt(), d.startsAt()) || !Objects.equals(old.endsAt(), d.endsAt());
        boolean placeChanged = !Objects.equals(old.venueId(), d.venueId()) || !Objects.equals(clean(old.locationName()), d.locationName())
                || !sameLocation(old.location(), d.lat(), d.lng());
        if (timeChanged) db.update("DELETE FROM irl.reminder_log WHERE event_id = :e", Db.p("e", id));
        if ((timeChanged || placeChanged) && "published".equals(status))
            notifier.changed(new EventNotifier.EventRef(id, ex.citySlug(), ex.slug(), d.title()), user, clock.instant());
        auditStaff(user, caller, ex, "event_update");
    }

    private static String clean(String value) {
        return Text.clean(value);
    }

    private static boolean sameLocation(LatLng old, Double lat, Double lng) {
        if (old == null || lat == null || lng == null) return old == null && lat == null && lng == null;
        return Math.abs(old.lat() - lat) < 0.0000005 && Math.abs(old.lng() - lng) < 0.0000005;
    }

    private EventInput merge(EventInput current, JsonNode patch) {
        try {
            ObjectNode base = (ObjectNode) json.valueToTree(current);
            ((ObjectNode) patch).fields().forEachRemaining(e -> base.set(e.getKey(), e.getValue()));
            return json.treeToValue(base, EventInput.class);
        } catch (JsonProcessingException | IllegalArgumentException e) {
            throw ApiException.badRequest("The event details are not valid.");
        }
    }

    public EventDetail cancel(UUID user, UUID id, String reason) {
        tx.executeWithoutResult(status -> {
            Caller caller = access.caller(user);
            String text = Text.clean(reason);
            Text.checks().length(text, 3, 500, "reason").verify();
            Existing ex = loadEditable(id, caller);
            if ("cancelled".equals(ex.status())) throw ApiException.conflict("This event is already cancelled.");
            if (!"published".equals(ex.status())) throw ApiException.conflict("Only a published event can be cancelled. Remove it instead.");
            db.update("UPDATE irl.events SET status = 'cancelled', cancelled_reason = :r, updated_at = now() WHERE id = :id", Db.p("r", text, "id", id));
            notifier.cancelled(new EventNotifier.EventRef(id, ex.citySlug(), ex.slug(), ex.input().title()), user, text);
            auditStaff(user, caller, ex, "event_cancel");
        });
        return detail(id, access.caller(user), null);
    }

    public void remove(UUID user, UUID id) {
        tx.executeWithoutResult(status -> {
            Caller caller = access.caller(user);
            Existing ex = loadEditable(id, caller);
            if ("removed".equals(ex.status())) return;
            db.update("UPDATE irl.events SET status = 'removed', updated_at = now() WHERE id = :id", Db.p("id", id));
            auditStaff(user, caller, ex, "event_remove");
        });
    }

    private void auditStaff(UUID user, Caller caller, Existing ex, String action) {
        if (caller.staff() && !user.equals(ex.createdBy())) audit.record(user, action, "event", ex.id().toString(), Map.of());
    }

    /** The event for a writer: 404 when hidden from them, 403 when visible but not theirs to change. Locks the row. */
    private Existing loadEditable(UUID id, Caller caller) {
        MapSqlParameterSource p = EventAccess.bind(Db.p("id", id), caller);
        Existing ex = db.one("SELECT e.id, e.city_id, c.slug AS city_slug, e.slug, e.status, e.visibility, e.created_by, e.organizer_id, e.dedupe_key, "
                        + EventAccess.canEdit("e", caller) + " AS can_edit, e.title, e.description, e.primary_category_id, e.venue_id, "
                        + Geo.columns("e.location", "loc") + ", e.location_name, e.address, e.starts_at, e.ends_at, e.timezone, e.price_min, e.price_max, e.currency, "
                        + "e.is_free, e.booking_url, e.cover_media_id, e.image_ids, ARRAY(SELECT ec.category_id FROM irl.event_categories ec WHERE ec.event_id = e.id "
                        + "ORDER BY ec.category_id) AS extra FROM irl.events e JOIN irl.cities c ON c.id = e.city_id WHERE e.id = :id AND "
                        + EventAccess.visible("e", caller) + " FOR UPDATE OF e", p,
                (rs, i) -> new Existing(Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("city_slug"), rs.getString("slug"), rs.getString("status"),
                        rs.getString("visibility"), Db.uuid(rs, "created_by"), Db.uuid(rs, "organizer_id"), rs.getString("dedupe_key"), rs.getBoolean("can_edit"),
                        new EventInput(rs.getString("title"), rs.getString("description"), rs.getString("primary_category_id"), Db.strings(rs, "extra"),
                                Db.uuid(rs, "venue_id"), Db.uuid(rs, "organizer_id"), Db.uuid(rs, "city_id"), Geo.read(rs, "loc"), rs.getString("location_name"),
                                rs.getString("address"), Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getString("timezone"), rs.getBigDecimal("price_min"),
                                rs.getBigDecimal("price_max"), rs.getString("currency").strip(), rs.getBoolean("is_free"), rs.getString("booking_url"),
                                Db.uuid(rs, "cover_media_id"), Db.uuids(rs, "image_ids"), rs.getString("visibility"))))
                .orElseThrow(ApiException::notFound);
        if (!ex.canEdit()) throw ApiException.forbidden("Only the organiser or the person who added this event can change it.");
        return ex;
    }

    // ------------------------------------------------------------------ reads

    public UUID idBySlug(String city, String slug) {
        return db.one("SELECT e.id FROM irl.events e JOIN irl.cities c ON c.id = e.city_id WHERE c.slug = :c AND e.slug = :s",
                Db.p("c", city == null ? "" : city.toLowerCase(Locale.ROOT), "s", slug == null ? "" : slug.toLowerCase(Locale.ROOT)),
                (rs, i) -> Db.uuid(rs, "id")).orElseThrow(ApiException::notFound);
    }

    public EventDetail detail(UUID id, Caller caller, LatLng near) {
        String lang = Viewer.lang();
        EventCard card = cards.one(id, caller, near, lang);
        if (card == null) throw ApiException.notFound();
        record Extra(String description, String address, List<UUID> imageIds, String bookingUrl, String visibility, int comments, int shares,
                     Instant verified, String cancelledReason, Instant createdAt, Instant updatedAt, UUID cityId, String sourceName, String sourceKind,
                     String sourceUrl, boolean canEdit) { }
        Extra x = db.one("SELECT CASE WHEN :hindi THEN coalesce(e.description_hi, e.description) ELSE e.description END AS description, "
                        + "e.address, e.image_ids, e.booking_url, e.visibility, e.comment_count, e.share_count, e.last_verified_at, "
                        + "e.cancelled_reason, e.created_at, e.updated_at, e.city_id, e.source_url, s.name AS source_name, s.kind AS source_kind, "
                        + EventAccess.canEdit("e", caller) + " AS can_edit FROM irl.events e LEFT JOIN irl.event_sources s ON s.id = e.source_id WHERE e.id = :id",
                EventAccess.bind(Db.p("id", id, "hindi", "hi".equals(lang)), caller),
                (rs, i) -> new Extra(rs.getString("description"), rs.getString("address"), Db.uuids(rs, "image_ids"), rs.getString("booking_url"),
                        rs.getString("visibility"), rs.getInt("comment_count"), rs.getInt("share_count"), Db.instant(rs, "last_verified_at"),
                        rs.getString("cancelled_reason"), Db.instant(rs, "created_at"), Db.instant(rs, "updated_at"), Db.uuid(rs, "city_id"),
                        rs.getString("source_name"), rs.getString("source_kind"), rs.getString("source_url"), rs.getBoolean("can_edit")))
                .orElseThrow(ApiException::notFound);
        Map<UUID, ImageRef> found = images.load(x.imageIds());
        List<ImageRef> gallery = x.imageIds().stream().map(found::get).filter(Objects::nonNull).toList();
        VenueSummary venue = card.venue() == null ? null : venueCards.load(List.of(card.venue().id()), near, caller).stream().findFirst().orElse(null);
        boolean showSource = x.sourceName() != null && !List.of("manual", "organizer", "admin").contains(x.sourceKind());
        Source source = showSource ? new Source(x.sourceName(), x.sourceUrl() != null && x.sourceUrl().startsWith("https://") ? x.sourceUrl() : null) : null;
        return new EventDetail(card, x.description(), x.address(), gallery, categories(id, card.category(), lang), x.bookingUrl(), x.visibility(), venue,
                x.comments(), x.shares(), source, x.verified(), x.cancelledReason(), shareUrl(card.citySlug(), card.slug()), x.canEdit(), x.createdAt(),
                x.updatedAt(), null, x.cityId());
    }

    public String shareUrl(String citySlug, String slug) {
        return properties.baseUrl() + "/" + citySlug + "/events/" + slug;
    }

    private List<CategoryChip> categories(UUID id, CategoryChip primary, String lang) {
        List<CategoryChip> all = new ArrayList<>(List.of(primary));
        all.addAll(db.list("SELECT c.id, c.name_en, c.name_hi, c.color, c.icon FROM irl.event_categories ec JOIN irl.categories c ON c.id = ec.category_id "
                        + "WHERE ec.event_id = :e AND c.id <> :p ORDER BY c.sort_order", Db.p("e", id, "p", primary.id()),
                (rs, i) -> new CategoryChip(rs.getString("id"), rs.getString("hi".equals(lang) ? "name_hi" : "name_en"), rs.getString("color"), rs.getString("icon"))));
        return all;
    }

    /** Same category and nearby dates first, then the same venue; at most 12 upcoming public events. */
    public List<EventCard> similar(UUID id, Caller caller, LatLng near) {
        record Base(UUID city, String category, UUID venue, Instant starts) { }
        Base base = db.one("SELECT e.city_id, e.primary_category_id, e.venue_id, e.starts_at FROM irl.events e WHERE e.id = :id AND " + EventAccess.visible("e", caller),
                EventAccess.bind(Db.p("id", id), caller),
                (rs, i) -> new Base(Db.uuid(rs, "city_id"), rs.getString("primary_category_id"), Db.uuid(rs, "venue_id"), Db.instant(rs, "starts_at")))
                .orElseThrow(ApiException::notFound);
        String upcoming = "e.starts_at >= now() - interval '30 days' AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= now()";
        LinkedHashSet<UUID> ids = new LinkedHashSet<>();
        MapSqlParameterSource p = EventAccess.bind(Db.p("id", id, "city", base.city(), "cat", base.category(), "venue", base.venue(), "start", base.starts()), caller);
        String near14 = base.starts() == null ? "TRUE" : "e.starts_at BETWEEN cast(:start AS timestamptz) - interval '14 days' AND cast(:start AS timestamptz) + interval '14 days'";
        String order = base.starts() == null ? "e.starts_at" : "abs(extract(epoch FROM (e.starts_at - cast(:start AS timestamptz))))";
        ids.addAll(db.column("SELECT e.id FROM irl.events e WHERE e.city_id = :city AND e.primary_category_id = :cat AND e.id <> :id AND " + EventAccess.listed("e", caller)
                + " AND " + upcoming + " AND " + near14 + " ORDER BY " + order + " LIMIT 12", p, UUID.class));
        if (base.venue() != null && ids.size() < 12)
            ids.addAll(db.column("SELECT e.id FROM irl.events e WHERE e.venue_id = :venue AND e.id <> :id AND " + EventAccess.listed("e", caller) + " AND " + upcoming
                    + " ORDER BY e.starts_at LIMIT 12", p, UUID.class));
        return cards.load(ids.stream().limit(12).toList(), caller, near, Viewer.lang());
    }
}
