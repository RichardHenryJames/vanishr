package app.irlaround.api.admin;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import app.irlaround.api.importer.Dedupe;
import app.irlaround.api.model.Dtos.AdminEventRow;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.safety.ModerationLog;
import app.irlaround.api.safety.Notices;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Event moderation: the review queue, approve/reject/remove/restore and field edits. Every change is audited. */
@Service
public class AdminEvents {
    static final List<String> STATUSES = List.of("draft", "pending_review", "published", "cancelled", "rejected", "removed", "completed");
    private static final List<String> PATCHABLE = List.of("title", "description", "categoryId", "venueId", "organizerId", "locationName", "address",
            "location", "startsAt", "endsAt", "priceMin", "priceMax", "currency", "isFree", "bookingUrl", "visibility");

    private record Event(UUID id, String status, String title, String slug, String citySlug, String timezone, UUID createdBy, Instant publishedAt,
                         String confidence, UUID venueId, Instant startsAt) { }

    private final Db db;
    private final AdminEventCards cards;
    private final AuditLog audit;
    private final ModerationLog moderation;
    private final Notices notices;

    public AdminEvents(Db db, AdminEventCards cards, AuditLog audit, ModerationLog moderation, Notices notices) {
        this.db = db;
        this.cards = cards;
        this.audit = audit;
        this.moderation = moderation;
        this.notices = notices;
    }

    /** The review queue is oldest first; every other view is newest first. */
    public Cursors.Page<AdminEventRow> list(String status, String q, String city, String source, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !STATUSES.contains(status)) throw ApiException.invalid("status", "Unknown status.");
        int limit = Cursors.limit(requestedLimit);
        boolean ascending = "pending_review".equals(status);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder("SELECT e.id, e.created_at FROM irl.events e WHERE TRUE");
        if (status != null && !status.isBlank()) {
            sql.append(" AND e.status = :status");
            Db.add(p, "status", status);
        }
        if (city != null && !city.isBlank()) {
            sql.append(" AND e.city_id = (SELECT id FROM irl.cities WHERE slug = :city)");
            Db.add(p, "city", city);
        }
        if (source != null && !source.isBlank()) {
            try {
                Db.add(p, "source", UUID.fromString(source));
                sql.append(" AND e.source_id = :source");
            } catch (IllegalArgumentException e) {
                Db.add(p, "kind", source);
                sql.append(" AND e.source_id IN (SELECT id FROM irl.event_sources WHERE kind = :kind)");
            }
        }
        String term = Text.clean(q);
        if (term != null) {
            Db.add(p, "q", "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            sql.append(" AND e.title ILIKE :q ESCAPE '\\'");
        }
        Keyset.after(sql, p, cursor, "e.created_at", "e.id", ascending, true);
        sql.append(Keyset.order("e.created_at", "e.id", ascending)).append(" LIMIT :limit");
        List<Object[]> ids = db.list(sql.toString(), p, (rs, i) -> new Object[]{Db.uuid(rs, "id"), Db.instant(rs, "created_at")});
        return Keyset.page(ids, limit, row -> (Instant) row[1], row -> row[0],
                shown -> cards.rows(shown.stream().map(row -> (UUID) row[0]).toList()));
    }

    @Transactional
    public AdminEventRow approve(UUID actor, UUID id, String reason) {
        Event event = lock(id);
        if (!event.status().equals("pending_review") && !event.status().equals("rejected"))
            throw ApiException.conflict("Only events waiting for review can be approved.");
        db.update("UPDATE irl.events SET status = 'published', published_at = coalesce(published_at, now()), updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "approve", "event", id.toString(), null, reason);
        audit.record(actor, "event.approve", "event", id.toString(), reasonMeta(reason));
        notices.send(event.createdBy(), "event_approved", "event_approved", event.title(), null, target(event), "event-approved:" + id);
        return cards.one(id);
    }

    @Transactional
    public AdminEventRow reject(UUID actor, UUID id, String reason) {
        String note = Text.clean(reason);
        Text.checks().require(note != null && note.length() >= 3, "reason", "Tell the organiser why, so they can fix it.")
                .require(note == null || note.length() <= 500, "reason", "Use at most 500 characters.").verify();
        Event event = lock(id);
        if (!event.status().equals("pending_review")) throw ApiException.conflict("Only events waiting for review can be rejected.");
        db.update("UPDATE irl.events SET status = 'rejected', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "reject", "event", id.toString(), null, note);
        audit.record(actor, "event.reject", "event", id.toString(), reasonMeta(note));
        notices.send(event.createdBy(), "event_rejected", "event_rejected", event.title(), note, target(event), null);
        return cards.one(id);
    }

    @Transactional
    public AdminEventRow remove(UUID actor, UUID id, String reason) {
        String note = optionalReason(reason);
        Event event = lock(id);
        if (event.status().equals("removed")) throw ApiException.conflict("That event is already removed.");
        db.update("UPDATE irl.events SET status = 'removed', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "remove", "event", id.toString(), null, note);
        audit.record(actor, "event.remove", "event", id.toString(), reasonMeta(note));
        notices.send(event.createdBy(), "moderation", "event_removed", event.title(), note, target(event), null);
        return cards.one(id);
    }

    /** Back to published when it had been published before, otherwise back to review. */
    @Transactional
    public AdminEventRow restore(UUID actor, UUID id, String reason) {
        String note = optionalReason(reason);
        Event event = lock(id);
        if (!event.status().equals("removed")) throw ApiException.conflict("Only removed events can be restored.");
        db.update("UPDATE irl.events SET status = CASE WHEN published_at IS NULL THEN 'pending_review' ELSE 'published' END, duplicate_of = NULL, "
                + "updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "restore", "event", id.toString(), null, note);
        audit.record(actor, "event.restore", "event", id.toString(), reasonMeta(note));
        return cards.one(id);
    }

    /** Partial update: only the fields present in the body change; unknown fields are refused. */
    @Transactional
    public AdminEventRow patch(UUID actor, UUID id, JsonNode body) {
        if (body == null || !body.isObject() || body.isEmpty()) throw ApiException.badRequest("Send at least one field to change.");
        Event event = lock(id);
        Map<String, String> errors = new LinkedHashMap<>();
        body.fieldNames().forEachRemaining(name -> {
            if (!PATCHABLE.contains(name)) errors.put(name, "That field can't be edited here.");
        });
        if (!errors.isEmpty()) throw ApiException.invalid(errors);

        Map<String, Object> set = new LinkedHashMap<>();
        MapSqlParameterSource p = Db.p("id", id);
        StringBuilder locationSql = new StringBuilder();
        Instant startsAt = event.startsAt();
        Instant endsAt = db.one("SELECT ends_at FROM irl.events WHERE id = :id", Db.p("id", id), (rs, i) -> Db.instant(rs, "ends_at")).orElse(null);
        UUID venueId = event.venueId();
        Double lat = null, lng = null;
        boolean locationChanged = false;

        if (body.has("title")) {
            String title = Text.clean(text(body, "title", errors));
            if (title == null || title.codePointCount(0, title.length()) < 3 || title.codePointCount(0, title.length()) > 140) errors.putIfAbsent("title", "Use 3 to 140 characters.");
            else set.put("title", title);
        }
        if (body.has("description")) {
            String description = Text.clean(text(body, "description", errors));
            if (description != null && description.length() > 8000) errors.putIfAbsent("description", "Use at most 8000 characters.");
            else set.put("description", description);
        }
        if (body.has("categoryId")) {
            String category = text(body, "categoryId", errors);
            if (category == null || !db.exists("SELECT 1 FROM irl.categories WHERE id = :c", Db.p("c", category))) errors.putIfAbsent("categoryId", "Choose a category.");
            else set.put("primary_category_id", category);
        }
        if (body.has("venueId")) {
            UUID venue = uuid(body, "venueId", errors);
            if (!body.get("venueId").isNull() && venue != null && !db.exists("SELECT 1 FROM irl.venues WHERE id = :v", Db.p("v", venue))) errors.putIfAbsent("venueId", "That venue doesn't exist.");
            else {
                set.put("venue_id", venue);
                venueId = venue;
            }
        }
        if (body.has("organizerId")) {
            UUID organizer = uuid(body, "organizerId", errors);
            if (!body.get("organizerId").isNull() && organizer != null && !db.exists("SELECT 1 FROM irl.organizers WHERE id = :o", Db.p("o", organizer))) errors.putIfAbsent("organizerId", "That organiser doesn't exist.");
            else set.put("organizer_id", organizer);
        }
        if (body.has("locationName")) set.put("location_name", limited(text(body, "locationName", errors), 120, "locationName", errors));
        if (body.has("address")) set.put("address", limited(text(body, "address", errors), 300, "address", errors));
        if (body.has("location")) {
            JsonNode node = body.get("location");
            if (node.isNull()) {
                locationSql.append("location = NULL");
                locationChanged = true;
            } else if (node.isObject() && node.path("lat").isNumber() && node.path("lng").isNumber()) {
                lat = node.get("lat").asDouble();
                lng = node.get("lng").asDouble();
                try {
                    Geo.validate("location", lat, lng);
                    locationSql.append("location = ").append(Geo.POINT);
                    Db.add(p, "lat", lat);
                    Db.add(p, "lng", lng);
                    locationChanged = true;
                } catch (ApiException e) {
                    errors.putIfAbsent("location", "Enter a valid location.");
                }
            } else {
                errors.putIfAbsent("location", "Enter a valid location.");
            }
        }
        if (body.has("startsAt")) {
            startsAt = instant(body, "startsAt", errors);
            if (startsAt == null && !"suggestion".equals(event.confidence())) errors.putIfAbsent("startsAt", "A confirmed event needs a start time.");
            set.put("starts_at", startsAt);
        }
        if (body.has("endsAt")) {
            endsAt = instant(body, "endsAt", errors);
            set.put("ends_at", endsAt);
        }
        if (startsAt != null && endsAt != null && endsAt.isBefore(startsAt)) errors.putIfAbsent("endsAt", "The end can't be before the start.");
        BigDecimal min = null, max = null;
        if (body.has("priceMin")) {
            min = price(body, "priceMin", errors);
            set.put("price_min", min);
        }
        if (body.has("priceMax")) {
            max = price(body, "priceMax", errors);
            set.put("price_max", max);
        }
        if (min != null && max != null && max.compareTo(min) < 0) errors.putIfAbsent("priceMax", "The maximum can't be below the minimum.");
        if (body.has("currency")) {
            String currency = text(body, "currency", errors);
            if (currency == null || !currency.matches("[A-Z]{3}")) errors.putIfAbsent("currency", "Use a 3-letter currency code such as INR.");
            else set.put("currency", currency);
        }
        if (body.has("isFree")) {
            if (!body.get("isFree").isBoolean()) errors.putIfAbsent("isFree", "Use true or false.");
            else set.put("is_free", body.get("isFree").asBoolean());
        }
        if (body.has("bookingUrl")) {
            try {
                set.put("booking_url", Text.httpsUrl("bookingUrl", text(body, "bookingUrl", errors)));
            } catch (ApiException e) {
                errors.putIfAbsent("bookingUrl", "Use a full https:// link.");
            }
        }
        if (body.has("visibility")) {
            String visibility = text(body, "visibility", errors);
            if (!"public".equals(visibility) && !"unlisted".equals(visibility)) errors.putIfAbsent("visibility", "Use public or unlisted.");
            else set.put("visibility", visibility);
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);

        boolean keyInputsChanged = set.containsKey("title") || set.containsKey("starts_at") || set.containsKey("venue_id") || locationChanged;
        if (keyInputsChanged) {
            String title = set.containsKey("title") ? (String) set.get("title") : event.title();
            if (!locationChanged) {
                var current = db.one("SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng FROM irl.events WHERE id = :id", Db.p("id", id),
                        (rs, i) -> new Double[]{Db.nullableDouble(rs, "lat"), Db.nullableDouble(rs, "lng")}).orElse(new Double[]{null, null});
                lat = current[0];
                lng = current[1];
            }
            set.put("dedupe_key", Dedupe.key(title, startsAt, ZoneId.of(event.timezone()), venueId, lat, lng));
        }

        StringBuilder sql = new StringBuilder("UPDATE irl.events SET updated_at = now()");
        for (Map.Entry<String, Object> entry : set.entrySet()) {
            sql.append(", ").append(entry.getKey()).append(" = :").append(entry.getKey());
            Db.add(p, entry.getKey(), entry.getValue());
        }
        if (locationSql.length() > 0) sql.append(", ").append(locationSql);
        sql.append(" WHERE id = :id");
        try {
            db.update(sql.toString(), p);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            throw ApiException.invalid("body", "Those values aren't allowed together.");
        }
        List<String> fields = new ArrayList<>();
        body.fieldNames().forEachRemaining(fields::add);
        audit.record(actor, "event.patch", "event", id.toString(), Map.of("fields", fields));
        return cards.one(id);
    }

    private Event lock(UUID id) {
        return db.one("SELECT e.id, e.status, e.title, e.slug, c.slug AS city_slug, e.timezone, e.created_by, e.published_at, e.confidence, e.venue_id, e.starts_at "
                        + "FROM irl.events e JOIN irl.cities c ON c.id = e.city_id WHERE e.id = :id FOR UPDATE OF e", Db.p("id", id),
                (rs, i) -> new Event(Db.uuid(rs, "id"), rs.getString("status"), rs.getString("title"), rs.getString("slug"), rs.getString("city_slug"),
                        rs.getString("timezone"), Db.uuid(rs, "created_by"), Db.instant(rs, "published_at"), rs.getString("confidence"),
                        Db.uuid(rs, "venue_id"), Db.instant(rs, "starts_at"))).orElseThrow(ApiException::notFound);
    }

    private static TargetRef target(Event event) {
        return new TargetRef("event", event.id(), event.citySlug(), event.slug(), null);
    }

    private static String optionalReason(String reason) {
        String note = Text.clean(reason);
        Text.checks().require(note == null || note.length() <= 500, "reason", "Use at most 500 characters.").verify();
        return note;
    }

    private static Map<String, Object> reasonMeta(String reason) {
        return reason == null ? Map.of() : Map.of("reason", reason);
    }

    private static String text(JsonNode body, String field, Map<String, String> errors) {
        JsonNode node = body.get(field);
        if (node == null || node.isNull()) return null;
        if (!node.isTextual()) {
            errors.putIfAbsent(field, "Use text.");
            return null;
        }
        return node.asText();
    }

    private static String limited(String value, int max, String field, Map<String, String> errors) {
        String cleaned = Text.clean(value);
        if (cleaned != null && cleaned.length() > max) errors.putIfAbsent(field, "Use at most " + max + " characters.");
        return cleaned;
    }

    private static UUID uuid(JsonNode body, String field, Map<String, String> errors) {
        String value = text(body, field, errors);
        if (value == null) return null;
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException e) {
            errors.putIfAbsent(field, "Not a valid id.");
            return null;
        }
    }

    private static Instant instant(JsonNode body, String field, Map<String, String> errors) {
        String value = text(body, field, errors);
        if (value == null) return null;
        try {
            return Instant.parse(value);
        } catch (DateTimeParseException e) {
            try {
                return java.time.OffsetDateTime.parse(value).toInstant();
            } catch (DateTimeParseException ignored) {
                errors.putIfAbsent(field, "Use a date and time such as 2026-12-31T18:30:00Z.");
                return null;
            }
        }
    }

    private static BigDecimal price(JsonNode body, String field, Map<String, String> errors) {
        JsonNode node = body.get(field);
        if (node == null || node.isNull()) return null;
        if (!node.isNumber() || node.decimalValue().signum() < 0 || node.decimalValue().compareTo(new BigDecimal("99999999")) > 0) {
            errors.putIfAbsent(field, "Use a price of 0 or more.");
            return null;
        }
        return node.decimalValue().setScale(2, java.math.RoundingMode.HALF_UP);
    }
}
