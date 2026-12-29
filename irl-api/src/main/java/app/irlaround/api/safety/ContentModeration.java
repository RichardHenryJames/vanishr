package app.irlaround.api.safety;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The real effect of hiding or removing each kind of content. One place, so a report, an admin button and a job all do the
 * same thing. Callers pass the id of the target; the method reports whether anything changed.
 */
@Component
public class ContentModeration {
    private final Db db;
    private final Notices notices;

    public ContentModeration(Db db, Notices notices) {
        this.db = db;
        this.notices = notices;
    }

    /**
     * Events: hide takes the event out of public view and back into the review queue, remove marks it removed. Comments and
     * posts become hidden or removed, messages are soft deleted, communities hidden or removed, venues hidden, plans cancelled
     * (members are told), organizers suspended. Persons are not content: use {@link Sanctions}.
     */
    @Transactional
    public boolean apply(String type, String id, boolean remove) {
        UUID key = type.equals("message") ? null : UUID.fromString(id);
        String status = remove ? "removed" : "hidden";
        return switch (type) {
            case "event" -> remove
                    ? changed("UPDATE irl.events SET status = 'removed', updated_at = now() WHERE id = :id AND status <> 'removed'", key)
                    : changed("UPDATE irl.events SET status = 'pending_review', updated_at = now() WHERE id = :id "
                    + "AND status IN ('published', 'completed', 'cancelled')", key);
            case "comment" -> {
                boolean changed = db.update("UPDATE irl.event_comments SET status = :s WHERE id = :id AND status <> :s AND status <> 'removed'",
                        Db.p("s", status, "id", key)) > 0;
                db.update("UPDATE irl.events e SET comment_count = (SELECT count(*) FROM irl.event_comments c WHERE c.event_id = e.id AND c.status = 'visible') "
                        + "WHERE e.id = (SELECT event_id FROM irl.event_comments WHERE id = :id)", Db.p("id", key));
                yield changed;
            }
            case "community_post" -> db.update("UPDATE irl.community_posts SET status = :s WHERE id = :id AND status <> :s AND status <> 'removed'",
                    Db.p("s", status, "id", key)) > 0;
            case "message" -> db.update("UPDATE irl.messages SET deleted_at = now() WHERE id = :id AND deleted_at IS NULL",
                    Db.p("id", Long.parseLong(id))) > 0;
            case "community" -> db.update("UPDATE irl.communities SET status = :s, updated_at = now() WHERE id = :id AND status <> :s AND status <> 'removed'",
                    Db.p("s", status, "id", key)) > 0;
            case "venue" -> changed("UPDATE irl.venues SET status = 'hidden', updated_at = now() WHERE id = :id AND status <> 'hidden'", key);
            case "venue_photo" -> db.update("UPDATE irl.venue_photos SET status = :s WHERE media_id = :id AND status <> :s AND status <> 'removed'",
                    Db.p("s", status, "id", key)) > 0;
            case "plan" -> cancelPlan(key);
            case "organizer" -> changed("UPDATE irl.organizers SET status = 'suspended', updated_at = now() WHERE id = :id AND status <> 'suspended'", key);
            default -> throw ApiException.badRequest("That kind of item can't be hidden or removed. Use warn or suspend for a person.");
        };
    }

    /** Puts back something that was only hidden (a dismissed report after automatic hiding). */
    @Transactional
    public boolean restore(String type, String id) {
        UUID key = type.equals("message") ? null : UUID.fromString(id);
        return switch (type) {
            case "event" -> changed("UPDATE irl.events SET status = CASE WHEN published_at IS NULL THEN 'pending_review' ELSE 'published' END, "
                    + "updated_at = now() WHERE id = :id AND status = 'pending_review'", key);
            case "venue" -> changed("UPDATE irl.venues SET status = 'active', updated_at = now() WHERE id = :id AND status = 'hidden'", key);
            case "venue_photo" -> changed("UPDATE irl.venue_photos SET status = 'visible' WHERE media_id = :id AND status = 'hidden'", key);
            case "comment" -> {
                boolean changed = changed("UPDATE irl.event_comments SET status = 'visible' WHERE id = :id AND status = 'hidden'", key);
                db.update("UPDATE irl.events e SET comment_count = (SELECT count(*) FROM irl.event_comments c WHERE c.event_id = e.id AND c.status = 'visible') "
                        + "WHERE e.id = (SELECT event_id FROM irl.event_comments WHERE id = :id)", Db.p("id", key));
                yield changed;
            }
            case "community_post" -> changed("UPDATE irl.community_posts SET status = 'visible' WHERE id = :id AND status = 'hidden'", key);
            case "community" -> changed("UPDATE irl.communities SET status = 'active', updated_at = now() WHERE id = :id AND status = 'hidden'", key);
            case "organizer" -> changed("UPDATE irl.organizers SET status = 'active', updated_at = now() WHERE id = :id AND status = 'suspended'", key);
            default -> false;
        };
    }

    private boolean changed(String sql, UUID id) {
        return db.update(sql, Db.p("id", id)) > 0;
    }

    private boolean cancelPlan(UUID id) {
        var title = db.one("UPDATE irl.squad_plans SET status = 'cancelled', updated_at = now() WHERE id = :id AND status IN ('voting', 'finalized') "
                + "RETURNING title", Db.p("id", id), (rs, i) -> rs.getString("title"));
        if (title.isEmpty()) return false;
        List<UUID> members = db.column("SELECT user_id FROM irl.squad_plan_members WHERE plan_id = :id AND status = 'joined'", Db.p("id", id), UUID.class);
        for (UUID member : members) {
            notices.send(member, "plan_cancelled", "plan_cancelled", title.get(), null,
                    new TargetRef("plan", id, null, null, null), "plan-cancelled:" + id);
        }
        return true;
    }
}
