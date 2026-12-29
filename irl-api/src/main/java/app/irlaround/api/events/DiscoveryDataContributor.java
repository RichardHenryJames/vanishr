package app.irlaround.api.events;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Account export and erasure for everything discovery stores about a person: saves, attendance, comments, shares, reminders, search history,
 * events and venues they created, organizer memberships. Erasure runs inside the caller's transaction; public content stays as anonymous,
 * while drafts and link-only personal events are removed.
 */
@Component
public class DiscoveryDataContributor implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public DiscoveryDataContributor(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID user) {
        var p = Db.p("u", user);
        db.update("WITH gone AS (DELETE FROM irl.event_attendees WHERE user_id = :u RETURNING event_id, status), g AS (SELECT event_id, count(*) FILTER (WHERE status = 'going') AS going, "
                + "count(*) FILTER (WHERE status = 'interested') AS interested FROM gone GROUP BY event_id) UPDATE irl.events e SET going_count = greatest(0, e.going_count - g.going), "
                + "interested_count = greatest(0, e.interested_count - g.interested) FROM g WHERE e.id = g.event_id", p);
        db.update("WITH gone AS (DELETE FROM irl.event_saves WHERE user_id = :u RETURNING event_id), g AS (SELECT event_id, count(*) AS n FROM gone GROUP BY event_id) "
                + "UPDATE irl.events e SET save_count = greatest(0, e.save_count - g.n) FROM g WHERE e.id = g.event_id", p);
        db.update("WITH hidden AS (UPDATE irl.event_comments SET status = 'removed', body = '[deleted]' WHERE user_id = :u AND status = 'visible' RETURNING event_id), "
                + "g AS (SELECT event_id, count(*) AS n FROM hidden GROUP BY event_id) UPDATE irl.events e SET comment_count = greatest(0, e.comment_count - g.n) FROM g WHERE e.id = g.event_id", p);
        db.update("UPDATE irl.event_comments SET body = '[deleted]' WHERE user_id = :u AND body <> '[deleted]'", p);
        db.update("UPDATE irl.event_shares SET user_id = NULL WHERE user_id = :u", p);
        db.update("DELETE FROM irl.reminder_log WHERE user_id = :u", p);
        db.update("DELETE FROM irl.search_history WHERE user_id = :u", p);
        db.update("DELETE FROM irl.invitations WHERE kind = 'event' AND (inviter_id = :u OR invitee_id = :u)", p);
        db.update("UPDATE irl.events SET status = 'removed', updated_at = now() WHERE created_by = :u AND (status IN ('draft', 'pending_review') "
                + "OR (visibility = 'unlisted' AND organizer_id IS NULL AND status <> 'removed'))", p);
        db.update("UPDATE irl.events SET created_by = NULL WHERE created_by = :u", p);
        db.update("UPDATE irl.venues SET status = 'hidden', updated_at = now() WHERE created_by = :u AND status = 'pending_review'", p);
        db.update("UPDATE irl.venues SET created_by = NULL WHERE created_by = :u", p);
        db.update("UPDATE irl.organizer_announcements SET author_id = NULL WHERE author_id = :u", p);
        // organisers: hand over to the next team member, else switch the organiser off
        db.update("UPDATE irl.organizer_members m SET role = 'owner' WHERE m.user_id = (SELECT m2.user_id FROM irl.organizer_members m2 WHERE m2.organizer_id = m.organizer_id AND m2.user_id <> :u "
                + "ORDER BY m2.created_at, m2.user_id LIMIT 1) AND m.organizer_id IN (SELECT organizer_id FROM irl.organizers WHERE owner_id = :u)", p);
        db.update("UPDATE irl.organizers o SET owner_id = (SELECT m.user_id FROM irl.organizer_members m WHERE m.organizer_id = o.id AND m.user_id <> :u AND m.role = 'owner' LIMIT 1) "
                + "WHERE o.owner_id = :u AND EXISTS (SELECT 1 FROM irl.organizer_members m WHERE m.organizer_id = o.id AND m.user_id <> :u AND m.role = 'owner')", p);
        db.update("UPDATE irl.organizers SET status = 'suspended', updated_at = now() WHERE owner_id = :u", p);
        db.update("DELETE FROM irl.organizer_members WHERE user_id = :u", p);
    }

    @Override
    public Map<String, Object> export(UUID user) {
        var p = Db.p("u", user);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("savedEvents", rows("SELECT e.id AS \"eventId\", e.title, s.created_at AS \"savedAt\" FROM irl.event_saves s JOIN irl.events e ON e.id = s.event_id WHERE s.user_id = :u ORDER BY s.created_at DESC LIMIT 1000", p));
        out.put("eventAttendance", rows("SELECT e.id AS \"eventId\", e.title, a.status, a.updated_at AS at FROM irl.event_attendees a JOIN irl.events e ON e.id = a.event_id WHERE a.user_id = :u ORDER BY a.updated_at DESC LIMIT 1000", p));
        out.put("eventComments", rows("SELECT c.event_id AS \"eventId\", c.body, c.status, c.created_at AS \"createdAt\" FROM irl.event_comments c WHERE c.user_id = :u ORDER BY c.created_at DESC LIMIT 1000", p));
        out.put("eventShares", rows("SELECT sh.event_id AS \"eventId\", sh.channel, sh.created_at AS \"createdAt\" FROM irl.event_shares sh WHERE sh.user_id = :u ORDER BY sh.created_at DESC LIMIT 1000", p));
        out.put("eventsCreated", rows("SELECT e.id, e.title, e.status, e.starts_at AS \"startsAt\" FROM irl.events e WHERE e.created_by = :u ORDER BY e.created_at DESC LIMIT 1000", p));
        out.put("venuesCreated", rows("SELECT v.id, v.name, v.status FROM irl.venues v WHERE v.created_by = :u ORDER BY v.created_at DESC LIMIT 1000", p));
        out.put("organizerMemberships", rows("SELECT o.id AS \"organizerId\", o.name, m.role FROM irl.organizer_members m JOIN irl.organizers o ON o.id = m.organizer_id WHERE m.user_id = :u", p));
        out.put("organizerAnnouncements", rows("SELECT a.event_id AS \"eventId\", a.message, a.created_at AS \"createdAt\" FROM irl.organizer_announcements a WHERE a.author_id = :u ORDER BY a.created_at DESC LIMIT 1000", p));
        out.put("searchHistory", db.column("SELECT query FROM irl.search_history WHERE user_id = :u ORDER BY created_at DESC LIMIT 100", p, String.class));
        return out;
    }

    private List<Map<String, Object>> rows(String sql, org.springframework.jdbc.core.namedparam.MapSqlParameterSource p) {
        return db.list(sql, p, (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            var meta = rs.getMetaData();
            for (int c = 1; c <= meta.getColumnCount(); c++) {
                Object value = rs.getObject(c);
                if (value instanceof java.sql.Timestamp ts) value = ts.toInstant().toString();
                else if (value instanceof java.time.OffsetDateTime odt) value = odt.toInstant().toString();
                else if (value instanceof UUID || value instanceof java.math.BigDecimal) value = value.toString();
                row.put(meta.getColumnLabel(c), value);
            }
            return row;
        });
    }
}
