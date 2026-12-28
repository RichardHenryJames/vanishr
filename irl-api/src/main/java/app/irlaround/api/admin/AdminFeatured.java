package app.irlaround.api.admin;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.safety.ModerationLog;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Featured slots: the hero of a city's home feed for a time window. */
@Service
public class AdminFeatured {
    public record FeaturedInput(UUID cityId, UUID eventId, Instant startsAt, Instant endsAt, Integer position) { }

    public record FeaturedPatch(Instant startsAt, Instant endsAt, Integer position) { }

    public record FeaturedEvent(UUID id, String slug, String title, String status) { }

    public record FeaturedSlot(UUID id, UUID cityId, String citySlug, FeaturedEvent event, int position, Instant startsAt, Instant endsAt,
                               boolean active, Instant createdAt) { }

    private final Db db;
    private final AuditLog audit;
    private final ModerationLog moderation;

    public AdminFeatured(Db db, AuditLog audit, ModerationLog moderation) {
        this.db = db;
        this.audit = audit;
        this.moderation = moderation;
    }

    public Cursors.Page<FeaturedSlot> list(String city, Boolean active, String cursor, Integer requestedLimit) {
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (city != null && !city.isBlank()) {
            sql.append(" AND c.slug = :city");
            Db.add(p, "city", city);
        }
        if (Boolean.TRUE.equals(active)) sql.append(" AND f.starts_at <= now() AND f.ends_at > now()");
        Keyset.after(sql, p, cursor, "f.created_at", "f.id", false, true);
        sql.append(Keyset.order("f.created_at", "f.id", false)).append(" LIMIT :limit");
        List<FeaturedSlot> rows = db.list(sql.toString(), p, AdminFeatured::row);
        return Keyset.page(rows, limit, FeaturedSlot::createdAt, FeaturedSlot::id, shown -> shown);
    }

    @Transactional
    public FeaturedSlot create(UUID actor, FeaturedInput input) {
        Text.checks().require(input != null && input.cityId() != null, "cityId", "Choose a city.")
                .require(input != null && input.eventId() != null, "eventId", "Choose an event.").verify();
        Instant starts = input.startsAt() == null ? Instant.now() : input.startsAt();
        int position = input.position() == null ? 0 : input.position();
        Text.checks().require(input.endsAt() != null, "endsAt", "Say when the slot ends.")
                .require(input.endsAt() == null || input.endsAt().isAfter(starts), "endsAt", "The end must be after the start.")
                .require(input.endsAt() == null || input.endsAt().isAfter(Instant.now()), "endsAt", "The end must be in the future.")
                .require(position >= 0 && position <= 50, "position", "Use a position from 0 to 50.").verify();
        var event = db.one("SELECT city_id, status, visibility FROM irl.events WHERE id = :id", Db.p("id", input.eventId()),
                (rs, i) -> new Object[]{Db.uuid(rs, "city_id"), rs.getString("status"), rs.getString("visibility")}).orElseThrow(ApiException::notFound);
        if (!db.exists("SELECT 1 FROM irl.cities WHERE id = :c", Db.p("c", input.cityId()))) throw ApiException.invalid("cityId", "That city doesn't exist.");
        if (!input.cityId().equals(event[0])) throw ApiException.invalid("eventId", "That event is in a different city.");
        if (!"published".equals(event[1]) || !"public".equals(event[2])) throw ApiException.invalid("eventId", "Only published public events can be featured.");
        UUID id = db.one("INSERT INTO irl.featured_slots (city_id, event_id, position, starts_at, ends_at, created_by) VALUES (:c, :e, :p, :s, :end, :a) RETURNING id",
                Db.p("c", input.cityId(), "e", input.eventId(), "p", position, "s", starts, "end", input.endsAt(), "a", actor),
                (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
        moderation.record(actor, "feature", "event", input.eventId().toString(), null, null);
        audit.record(actor, "featured.create", "featured_slot", id.toString(), Map.of("eventId", input.eventId().toString(), "cityId", input.cityId().toString()));
        return one(id);
    }

    @Transactional
    public FeaturedSlot update(UUID actor, UUID id, FeaturedPatch patch) {
        var current = db.one("SELECT starts_at, ends_at, position FROM irl.featured_slots WHERE id = :id FOR UPDATE", Db.p("id", id),
                (rs, i) -> new Object[]{Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getInt("position")}).orElseThrow(ApiException::notFound);
        Instant starts = patch.startsAt() != null ? patch.startsAt() : (Instant) current[0];
        Instant ends = patch.endsAt() != null ? patch.endsAt() : (Instant) current[1];
        int position = patch.position() != null ? patch.position() : (Integer) current[2];
        Text.checks().require(ends.isAfter(starts), "endsAt", "The end must be after the start.")
                .require(position >= 0 && position <= 50, "position", "Use a position from 0 to 50.").verify();
        db.update("UPDATE irl.featured_slots SET starts_at = :s, ends_at = :e, position = :p WHERE id = :id", Db.p("s", starts, "e", ends, "p", position, "id", id));
        audit.record(actor, "featured.update", "featured_slot", id.toString(), Map.of());
        return one(id);
    }

    @Transactional
    public void delete(UUID actor, UUID id) {
        UUID event = db.one("DELETE FROM irl.featured_slots WHERE id = :id RETURNING event_id", Db.p("id", id), (rs, i) -> Db.uuid(rs, "event_id"))
                .orElseThrow(ApiException::notFound);
        moderation.record(actor, "unfeature", "event", event.toString(), null, null);
        audit.record(actor, "featured.delete", "featured_slot", id.toString(), Map.of("eventId", event.toString()));
    }

    public FeaturedSlot one(UUID id) {
        return db.one(select() + " WHERE f.id = :id", Db.p("id", id), AdminFeatured::row).orElseThrow(ApiException::notFound);
    }

    private static String select() {
        return "SELECT f.id, f.city_id, c.slug AS city_slug, f.position, f.starts_at, f.ends_at, f.created_at, e.id AS event_id, e.slug AS event_slug, "
                + "e.title, e.status, (f.starts_at <= now() AND f.ends_at > now()) AS active "
                + "FROM irl.featured_slots f JOIN irl.cities c ON c.id = f.city_id JOIN irl.events e ON e.id = f.event_id";
    }

    private static FeaturedSlot row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new FeaturedSlot(Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("city_slug"),
                new FeaturedEvent(Db.uuid(rs, "event_id"), rs.getString("event_slug"), rs.getString("title"), rs.getString("status")),
                rs.getInt("position"), Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getBoolean("active"), Db.instant(rs, "created_at"));
    }
}
