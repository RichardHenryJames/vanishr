package app.irlaround.api.admin;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.AdminEventRow;
import app.irlaround.api.model.Dtos.DuplicateGroup;
import app.irlaround.api.safety.ModerationLog;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Duplicate events: groups that share a dedupe key in a city, and merging one event into another. */
@Service
public class AdminDuplicates {
    private record Group(UUID cityId, String key) { }

    private final Db db;
    private final AdminEventCards cards;
    private final AuditLog audit;
    private final ModerationLog moderation;

    public AdminDuplicates(Db db, AdminEventCards cards, AuditLog audit, ModerationLog moderation) {
        this.db = db;
        this.cards = cards;
        this.audit = audit;
        this.moderation = moderation;
    }

    /** Groups among events that are not removed, ordered by city and key; the cursor continues after the last group shown. */
    public Cursors.Page<DuplicateGroup> list(String city, String cursor, Integer requestedLimit) {
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder("SELECT e.city_id, e.dedupe_key FROM irl.events e WHERE e.status <> 'removed' AND e.dedupe_key IS NOT NULL");
        if (city != null && !city.isBlank()) {
            sql.append(" AND e.city_id = (SELECT id FROM irl.cities WHERE slug = :city)");
            Db.add(p, "city", city);
        }
        Group after = decode(cursor);
        if (after != null) {
            sql.append(" AND (e.city_id, e.dedupe_key) > (:cc, :ck)");
            Db.add(p, "cc", after.cityId());
            Db.add(p, "ck", after.key());
        }
        sql.append(" GROUP BY e.city_id, e.dedupe_key HAVING count(*) > 1 ORDER BY e.city_id, e.dedupe_key LIMIT :limit");
        List<Group> groups = db.list(sql.toString(), p, (rs, i) -> new Group(Db.uuid(rs, "city_id"), rs.getString("dedupe_key")));
        return Cursors.page(groups, limit, g -> encode(g), shown -> shown.stream().map(g -> new DuplicateGroup(g.key(), cards.rows(
                db.column("SELECT id FROM irl.events WHERE city_id = :c AND dedupe_key = :k AND status <> 'removed' ORDER BY created_at, id",
                        Db.p("c", g.cityId(), "k", g.key()), UUID.class)))).toList());
    }

    /** Moves everything attached to {@code loserId} onto {@code winnerId}, recalculates counters and removes the loser. Nobody is notified. */
    @Transactional
    public AdminEventRow merge(UUID actor, UUID loserId, UUID winnerId) {
        if (winnerId == null) throw ApiException.invalid("intoId", "Choose the event to keep.");
        if (loserId.equals(winnerId)) throw ApiException.invalid("intoId", "An event can't be merged into itself.");
        List<Object[]> rows = db.list("SELECT id, city_id, status FROM irl.events WHERE id IN (:a, :b) ORDER BY id FOR UPDATE",
                Db.p("a", loserId, "b", winnerId), (rs, i) -> new Object[]{Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("status")});
        if (rows.size() != 2) throw ApiException.notFound();
        Object[] loser = rows.get(0)[0].equals(loserId) ? rows.get(0) : rows.get(1);
        Object[] winner = rows.get(0)[0].equals(winnerId) ? rows.get(0) : rows.get(1);
        if (!loser[1].equals(winner[1])) throw ApiException.conflict("Events in different cities can't be merged.");
        if ("removed".equals(loser[2]) || "removed".equals(winner[2])) throw ApiException.conflict("A removed event can't be merged. Restore it first.");

        MapSqlParameterSource p = Db.p("l", loserId, "w", winnerId);
        db.update("INSERT INTO irl.event_attendees AS t (event_id, user_id, status, created_at, updated_at) "
                + "SELECT :w, user_id, status, created_at, updated_at FROM irl.event_attendees WHERE event_id = :l "
                + "ON CONFLICT (event_id, user_id) DO UPDATE SET status = CASE WHEN t.status = 'going' OR EXCLUDED.status = 'going' "
                + "THEN 'going' ELSE 'interested' END, updated_at = now()", p);
        db.update("DELETE FROM irl.event_attendees WHERE event_id = :l", p);
        db.update("INSERT INTO irl.event_saves (event_id, user_id, created_at) SELECT :w, user_id, created_at FROM irl.event_saves WHERE event_id = :l "
                + "ON CONFLICT DO NOTHING", p);
        db.update("DELETE FROM irl.event_saves WHERE event_id = :l", p);
        db.update("UPDATE irl.event_comments SET event_id = :w WHERE event_id = :l", p);
        db.update("UPDATE irl.event_shares SET event_id = :w WHERE event_id = :l", p);
        db.update("INSERT INTO irl.community_events (community_id, event_id, created_at) SELECT community_id, :w, created_at FROM irl.community_events "
                + "WHERE event_id = :l ON CONFLICT DO NOTHING", p);
        db.update("DELETE FROM irl.community_events WHERE event_id = :l", p);
        db.update("UPDATE irl.featured_slots SET event_id = :w WHERE event_id = :l", p);
        db.update("UPDATE irl.squad_plan_options SET event_id = :w WHERE event_id = :l", p);
        db.update("UPDATE irl.community_posts SET event_id = :w WHERE event_id = :l", p);
        db.update("UPDATE irl.invitations i SET event_id = :w WHERE i.event_id = :l AND NOT (i.status = 'pending' AND EXISTS ("
                + "SELECT 1 FROM irl.invitations x WHERE x.event_id = :w AND x.invitee_id = i.invitee_id AND x.inviter_id = i.inviter_id AND x.status = 'pending'))", p);
        db.update("UPDATE irl.invitations SET status = 'revoked', responded_at = now() WHERE event_id = :l AND status = 'pending'", p);
        db.update("UPDATE irl.conversations SET event_id = :w WHERE event_id = :l AND kind = 'event' "
                + "AND NOT EXISTS (SELECT 1 FROM irl.conversations x WHERE x.event_id = :w AND x.kind = 'event')", p);
        db.update("UPDATE irl.events e SET "
                + "interested_count = (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'interested'), "
                + "going_count = (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'going'), "
                + "save_count = (SELECT count(*) FROM irl.event_saves s WHERE s.event_id = e.id), "
                + "share_count = (SELECT count(*) FROM irl.event_shares s WHERE s.event_id = e.id), "
                + "comment_count = (SELECT count(*) FROM irl.event_comments c WHERE c.event_id = e.id AND c.status = 'visible'), "
                + "updated_at = now() WHERE e.id IN (:l, :w)", p);
        db.update("UPDATE irl.events SET duplicate_of = :w, status = 'removed', updated_at = now() WHERE id = :l", p);
        moderation.record(actor, "merge_duplicate", "event", loserId.toString(), null, "merged into " + winnerId);
        audit.record(actor, "event.merge", "event", loserId.toString(), java.util.Map.of("intoId", winnerId.toString()));
        return cards.one(winnerId);
    }

    private static String encode(Group group) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(("d|" + group.cityId() + "|" + group.key()).getBytes(StandardCharsets.UTF_8));
    }

    private static Group decode(String cursor) {
        if (cursor == null || cursor.isBlank()) return null;
        try {
            String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|", 3);
            if (parts.length != 3 || !parts[0].equals("d")) throw new IllegalArgumentException();
            return new Group(UUID.fromString(parts[1]), parts[2]);
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("cursor", "The page cursor is not valid.");
        }
    }
}
