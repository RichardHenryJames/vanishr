package app.irlaround.api.safety;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import app.irlaround.api.common.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** What can be reported, whether a viewer may see it, who is accountable for it, and how staff see it. */
@Component
public class Targets {
    public static final List<String> TYPES = List.of("user", "event", "venue", "venue_photo", "community", "community_post", "comment", "message", "plan", "organizer");
    public static final List<String> REASONS = List.of("spam", "harassment", "hate", "sexual", "violence", "scam", "misleading", "illegal",
            "underage", "duplicate", "other");
    private static final String PUBLIC_EVENT = "('published', 'completed', 'cancelled')";

    /** @param owner the user accountable for the target (author, creator, owner); null when unknown */
    public record Hit(UUID owner, boolean own) { }

    /** Staff view of a target, whatever its state. */
    public record Info(String type, String id, UUID owner, String title, String path, String state) { }

    private final Db db;

    public Targets(Db db) {
        this.db = db;
    }

    /** The target as the reporter sees it; empty when it does not exist or the reporter may not see it. */
    public Optional<Hit> visible(String type, String id, UUID viewer) {
        Object key = key(type, id);
        if (key == null) return Optional.empty();
        String sql = switch (type) {
            case "user" -> "SELECT u.id AS owner, (u.id = :v) AS own FROM irl.users u WHERE u.id = :id AND u.status = 'active' "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.blocks b WHERE b.blocker_id = u.id AND b.blocked_id = :v)";
            case "event" -> "SELECT e.created_by AS owner, coalesce(e.created_by = :v OR EXISTS (SELECT 1 FROM irl.organizer_members om "
                    + "WHERE om.organizer_id = e.organizer_id AND om.user_id = :v), false) AS own FROM irl.events e "
                    + "WHERE e.id = :id AND e.status IN " + PUBLIC_EVENT + " AND (e.created_by IS NULL OR NOT EXISTS (SELECT 1 FROM irl.blocks b "
                    + "WHERE b.blocker_id = e.created_by AND b.blocked_id = :v))";
            case "venue" -> "SELECT v.created_by AS owner, coalesce(v.created_by = :v OR EXISTS (SELECT 1 FROM irl.venue_organizers vo "
                    + "JOIN irl.organizer_members om ON om.organizer_id = vo.organizer_id WHERE vo.venue_id = v.id AND om.user_id = :v), false) AS own "
                    + "FROM irl.venues v WHERE v.id = :id AND v.status = 'active'";
            case "venue_photo" -> "SELECT p.user_id AS owner, (p.user_id = :v) AS own FROM irl.venue_photos p JOIN irl.venues x ON x.id = p.venue_id "
                    + "WHERE p.media_id = :id AND p.status = 'visible' AND x.status = 'active'";
            case "community" -> "SELECT c.owner_id AS owner, coalesce(c.owner_id = :v, false) AS own FROM irl.communities c "
                    + "WHERE c.id = :id AND c.status = 'active' AND (c.visibility = 'public' OR EXISTS (SELECT 1 FROM irl.community_members m "
                    + "WHERE m.community_id = c.id AND m.user_id = :v AND m.status = 'active'))";
            case "community_post" -> "SELECT p.author_id AS owner, (p.author_id = :v) AS own FROM irl.community_posts p "
                    + "JOIN irl.communities c ON c.id = p.community_id WHERE p.id = :id AND p.status = 'visible' AND c.status = 'active' "
                    + "AND EXISTS (SELECT 1 FROM irl.community_members m WHERE m.community_id = c.id AND m.user_id = :v AND m.status = 'active') "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.blocks b WHERE b.blocker_id = p.author_id AND b.blocked_id = :v)";
            case "comment" -> "SELECT c.user_id AS owner, (c.user_id = :v) AS own FROM irl.event_comments c JOIN irl.events e ON e.id = c.event_id "
                    + "WHERE c.id = :id AND c.status = 'visible' AND e.status IN " + PUBLIC_EVENT + " "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.blocks b WHERE b.blocker_id = c.user_id AND b.blocked_id = :v)";
            case "message" -> "SELECT m.sender_id AS owner, coalesce(m.sender_id = :v, false) AS own FROM irl.messages m "
                    + "WHERE m.id = :id AND m.deleted_at IS NULL AND m.kind = 'text' AND EXISTS (SELECT 1 FROM irl.conversation_members cm "
                    + "WHERE cm.conversation_id = m.conversation_id AND cm.user_id = :v AND cm.left_at IS NULL)";
            case "plan" -> "SELECT p.creator_id AS owner, (p.creator_id = :v) AS own FROM irl.squad_plans p WHERE p.id = :id "
                    + "AND EXISTS (SELECT 1 FROM irl.squad_plan_members m WHERE m.plan_id = p.id AND m.user_id = :v AND m.status IN ('invited', 'joined'))";
            case "organizer" -> "SELECT o.owner_id AS owner, coalesce(o.owner_id = :v OR EXISTS (SELECT 1 FROM irl.organizer_members om "
                    + "WHERE om.organizer_id = o.id AND om.user_id = :v), false) AS own FROM irl.organizers o WHERE o.id = :id AND o.status = 'active'";
            default -> null;
        };
        if (sql == null) return Optional.empty();
        return db.one(sql, Db.p("id", key, "v", viewer), (rs, i) -> new Hit(Db.uuid(rs, "owner"), rs.getBoolean("own")));
    }

    /** Staff view: exists in any state. */
    public Optional<Info> info(String type, String id) {
        Object key = key(type, id);
        if (key == null) return Optional.empty();
        MapSqlParameterSource p = Db.p("id", key);
        return switch (type) {
            case "user" -> db.one("SELECT u.id, u.username, u.display_name, u.status FROM irl.users u WHERE u.id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "id"), rs.getString("display_name") + " (@" + rs.getString("username") + ")",
                            "/u/" + rs.getString("username"), rs.getString("status")));
            case "event" -> db.one("SELECT e.created_by, e.title, e.slug, e.status, c.slug AS city FROM irl.events e JOIN irl.cities c ON c.id = e.city_id "
                    + "WHERE e.id = :id", p, (rs, i) -> new Info(type, id, Db.uuid(rs, "created_by"), rs.getString("title"),
                    "/" + rs.getString("city") + "/events/" + rs.getString("slug"), rs.getString("status")));
            case "venue" -> db.one("SELECT v.created_by, v.name, v.slug, v.status, c.slug AS city FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id "
                    + "WHERE v.id = :id", p, (rs, i) -> new Info(type, id, Db.uuid(rs, "created_by"), rs.getString("name"),
                    "/" + rs.getString("city") + "/venues/" + rs.getString("slug"), rs.getString("status")));
            case "venue_photo" -> db.one("SELECT ph.user_id, ph.status, v.name, v.slug, c.slug AS city FROM irl.venue_photos ph "
                    + "JOIN irl.venues v ON v.id = ph.venue_id JOIN irl.cities c ON c.id = v.city_id WHERE ph.media_id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "user_id"), "Photo of " + rs.getString("name"),
                            "/" + rs.getString("city") + "/venues/" + rs.getString("slug"), rs.getString("status")));
            case "community" -> db.one("SELECT x.owner_id, x.name, x.slug, x.status, c.slug AS city FROM irl.communities x JOIN irl.cities c ON c.id = x.city_id "
                    + "WHERE x.id = :id", p, (rs, i) -> new Info(type, id, Db.uuid(rs, "owner_id"), rs.getString("name"),
                    "/" + rs.getString("city") + "/communities/" + rs.getString("slug"), rs.getString("status")));
            case "community_post" -> db.one("SELECT p.author_id, p.body, p.status, x.slug, c.slug AS city FROM irl.community_posts p "
                    + "JOIN irl.communities x ON x.id = p.community_id JOIN irl.cities c ON c.id = x.city_id WHERE p.id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "author_id"), excerpt(rs.getString("body")),
                            "/" + rs.getString("city") + "/communities/" + rs.getString("slug"), rs.getString("status")));
            case "comment" -> db.one("SELECT m.user_id, m.body, m.status, e.slug, c.slug AS city FROM irl.event_comments m "
                    + "JOIN irl.events e ON e.id = m.event_id JOIN irl.cities c ON c.id = e.city_id WHERE m.id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "user_id"), excerpt(rs.getString("body")),
                            "/" + rs.getString("city") + "/events/" + rs.getString("slug"), rs.getString("status")));
            case "message" -> db.one("SELECT m.sender_id, m.body, (m.deleted_at IS NOT NULL) AS deleted FROM irl.messages m WHERE m.id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "sender_id"), excerpt(rs.getString("body")), null,
                            rs.getBoolean("deleted") ? "removed" : "visible"));
            case "plan" -> db.one("SELECT p.creator_id, p.title, p.status FROM irl.squad_plans p WHERE p.id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "creator_id"), rs.getString("title"), null, rs.getString("status")));
            case "organizer" -> db.one("SELECT o.owner_id, o.name, o.slug, o.status FROM irl.organizers o WHERE o.id = :id", p,
                    (rs, i) -> new Info(type, id, Db.uuid(rs, "owner_id"), rs.getString("name"), "/o/" + rs.getString("slug"),
                            rs.getString("status")));
            default -> Optional.empty();
        };
    }

    /** The id in its canonical text form (lower case UUID, plain number), so one target never has two spellings; null when malformed. */
    public static String canonical(String type, String id) {
        Object key = key(type, id);
        return key == null ? null : key.toString();
    }

    /** UUID for most types, a number for messages; null when the id has the wrong shape. */
    private static Object key(String type, String id) {
        if (id == null || id.length() > 64 || !TYPES.contains(type)) return null;
        try {
            return type.equals("message") ? (Object) Long.parseLong(id) : UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    static String excerpt(String body) {
        if (body == null) return "";
        String flat = body.replaceAll("\\s+", " ").strip();
        return flat.length() <= 120 ? flat : flat.substring(0, 117) + "...";
    }
}
