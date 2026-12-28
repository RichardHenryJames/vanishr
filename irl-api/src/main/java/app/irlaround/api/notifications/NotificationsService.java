package app.irlaround.api.notifications;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.AppNotification;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.users.Users;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The caller's activity feed: keyset pages, unread counts, read state and target resolution. */
@Service
public class NotificationsService {
    static final int MAX_READ_IDS = 100;
    private static final Set<String> KINDS = Set.of("event", "plan", "community", "user", "conversation", "organizer", "venue", "none");

    private final Db db;
    private final Users users;
    private final ObjectMapper json;

    public NotificationsService(Db db, Users users, ObjectMapper json) {
        this.db = db;
        this.users = users;
        this.json = json;
    }

    private record Row(UUID id, String type, String title, String body, UUID actorId, String target, Instant readAt, Instant createdAt) { }

    public Page<AppNotification> list(UUID me, boolean unreadOnly, String cursor, Integer requested) {
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        var params = Db.p("viewer", me, "unread", unreadOnly, "limit", limit + 1);
        String paging = "";
        if (key != null) {
            paging = " AND (n.created_at, n.id) < (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        List<Row> rows = db.list("SELECT n.id, n.type, n.title, n.body, n.actor_id, n.target::text AS target, n.read_at, n.created_at "
                        + "FROM irl.notifications n WHERE n.user_id = :viewer AND (NOT :unread OR n.read_at IS NULL) AND "
                        + Users.notBlocked("n.actor_id", me) + paging + " ORDER BY n.created_at DESC, n.id DESC LIMIT :limit", params,
                (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getString("type"), rs.getString("title"), rs.getString("body"),
                        Db.uuid(rs, "actor_id"), rs.getString("target"), Db.instant(rs, "read_at"), Db.instant(rs, "created_at")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.createdAt(), r.id()), this::map);
    }

    private List<AppNotification> map(List<Row> rows) {
        Map<UUID, UserSummary> actors = users.summaries(rows.stream().map(Row::actorId).toList());
        List<TargetRef> targets = resolve(rows.stream().map(r -> parse(r.target())).toList());
        List<AppNotification> items = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            Row r = rows.get(i);
            items.add(new AppNotification(r.id(), r.type(), r.title(), r.body(), r.actorId() == null ? null : actors.get(r.actorId()),
                    targets.get(i), r.readAt(), r.createdAt()));
        }
        return items;
    }

    private TargetRef parse(String raw) {
        try {
            JsonNode node = json.readTree(raw == null ? "{}" : raw);
            String kind = node.path("kind").asText("none");
            if (!KINDS.contains(kind)) return Targets.none();
            UUID id = null;
            try {
                if (node.hasNonNull("id")) id = UUID.fromString(node.get("id").asText());
            } catch (IllegalArgumentException ignored) {
                return Targets.none();
            }
            return new TargetRef(kind, id, text(node, "citySlug"), text(node, "slug"), text(node, "username"));
        } catch (java.io.IOException e) {
            return Targets.none();
        }
    }

    private static String text(JsonNode node, String field) {
        return node.hasNonNull(field) ? node.get(field).asText() : null;
    }

    /** Fills citySlug, slug and username from the current rows so that targets stored with only an id still open the right page. */
    private List<TargetRef> resolve(List<TargetRef> targets) {
        Map<String, Set<UUID>> wanted = new HashMap<>();
        for (TargetRef t : targets) if (t.id() != null) wanted.computeIfAbsent(t.kind(), k -> new LinkedHashSet<>()).add(t.id());
        Map<UUID, String[]> events = lookup("event", wanted, "SELECT x.id, c.slug AS a, x.slug AS b FROM irl.events x JOIN irl.cities c ON c.id = x.city_id WHERE x.id IN (:ids)");
        Map<UUID, String[]> venues = lookup("venue", wanted, "SELECT x.id, c.slug AS a, x.slug AS b FROM irl.venues x JOIN irl.cities c ON c.id = x.city_id WHERE x.id IN (:ids)");
        Map<UUID, String[]> communities = lookup("community", wanted, "SELECT x.id, c.slug AS a, x.slug AS b FROM irl.communities x JOIN irl.cities c ON c.id = x.city_id WHERE x.id IN (:ids)");
        Map<UUID, String[]> organizers = lookup("organizer", wanted, "SELECT x.id, NULL AS a, x.slug AS b FROM irl.organizers x WHERE x.id IN (:ids)");
        Map<UUID, String[]> people = lookup("user", wanted, "SELECT x.id, NULL AS a, x.username::text AS b FROM irl.users x WHERE x.id IN (:ids) AND x.status = 'active'");
        List<TargetRef> out = new ArrayList<>();
        for (TargetRef t : targets) {
            String[] found = t.id() == null ? null : switch (t.kind()) {
                case "event" -> events.get(t.id());
                case "venue" -> venues.get(t.id());
                case "community" -> communities.get(t.id());
                case "organizer" -> organizers.get(t.id());
                case "user" -> people.get(t.id());
                default -> null;
            };
            if (found == null) {
                out.add(t);
            } else if (t.kind().equals("user")) {
                out.add(new TargetRef(t.kind(), t.id(), null, null, found[1]));
            } else {
                out.add(new TargetRef(t.kind(), t.id(), found[0], found[1], null));
            }
        }
        return out;
    }

    private Map<UUID, String[]> lookup(String kind, Map<String, Set<UUID>> wanted, String sql) {
        Map<UUID, String[]> found = new HashMap<>();
        Set<UUID> ids = wanted.get(kind);
        if (ids == null || ids.isEmpty()) return found;
        db.list(sql, Db.p("ids", ids), (rs, i) -> new Object[]{Db.uuid(rs, "id"), rs.getString("a"), rs.getString("b")})
                .forEach(r -> found.put((UUID) r[0], new String[]{(String) r[1], (String) r[2]}));
        return found;
    }

    public long unreadCount(UUID me) {
        return db.count("SELECT count(*) FROM irl.notifications n WHERE n.user_id = :viewer AND n.read_at IS NULL AND "
                + Users.notBlocked("n.actor_id", me), Db.p("viewer", me));
    }

    @Transactional
    public void markRead(UUID me, List<UUID> ids, boolean all) {
        if (all) {
            db.update("UPDATE irl.notifications SET read_at = now() WHERE user_id = :u AND read_at IS NULL", Db.p("u", me));
            return;
        }
        if (ids == null || ids.isEmpty()) throw ApiException.invalid("ids", "Choose notifications to mark as read, or set all.");
        if (ids.size() > MAX_READ_IDS) throw ApiException.invalid("ids", "Mark at most " + MAX_READ_IDS + " notifications at a time.");
        db.update("UPDATE irl.notifications SET read_at = now() WHERE user_id = :u AND read_at IS NULL AND id IN (:ids)",
                Db.p("u", me, "ids", ids));
    }
}
