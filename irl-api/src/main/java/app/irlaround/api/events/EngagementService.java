package app.irlaround.api.events;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Growth;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.Comment;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.notify.NotificationService;
import app.irlaround.api.users.Users;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Saves, attendance, shares, comments, invitations, attendee lists and "my" lists. Counters change in the same transaction as the rows. */
@Component
public class EngagementService {
    private static final java.util.Set<String> SHARE_CHANNELS = java.util.Set.of("native", "copy_link", "whatsapp", "instagram_story", "instagram", "x", "other");
    private static final String OPEN = "e.status IN ('published', 'completed', 'cancelled')";

    private record Locked(UUID id, String status, String title, String slug, String citySlug, UUID createdBy, UUID organizerId, boolean canEdit) { }

    private final Db db;
    private final EventAccess access;
    private final EventCardsService cards;
    private final Users users;
    private final Growth growth;
    private final RateLimits limits;
    private final NotificationService notifications;
    private final IrlProperties properties;
    private final EventService events;

    public EngagementService(Db db, EventAccess access, EventCardsService cards, Users users, Growth growth, RateLimits limits,
                             NotificationService notifications, IrlProperties properties, EventService events) {
        this.db = db;
        this.access = access;
        this.cards = cards;
        this.users = users;
        this.growth = growth;
        this.limits = limits;
        this.notifications = notifications;
        this.properties = properties;
        this.events = events;
    }

    /** The event if the caller may see it (404 otherwise), optionally locking the row so counters serialise. */
    private Locked find(UUID id, Caller caller, boolean lock) {
        return db.one("SELECT e.id, e.status, e.title, e.slug, c.slug AS city_slug, e.created_by, e.organizer_id, " + EventAccess.canEdit("e", caller)
                        + " AS can_edit FROM irl.events e JOIN irl.cities c ON c.id = e.city_id WHERE e.id = :id AND " + EventAccess.visible("e", caller)
                        + (lock ? " FOR UPDATE OF e" : ""), EventAccess.bind(Db.p("id", id), caller),
                (rs, i) -> new Locked(Db.uuid(rs, "id"), rs.getString("status"), rs.getString("title"), rs.getString("slug"), rs.getString("city_slug"),
                        Db.uuid(rs, "created_by"), Db.uuid(rs, "organizer_id"), rs.getBoolean("can_edit"))).orElseThrow(ApiException::notFound);
    }

    private void lockExisting(UUID id) {
        db.one("SELECT id FROM irl.events WHERE id = :id FOR UPDATE", Db.p("id", id), (rs, i) -> Db.uuid(rs, "id")).orElseThrow(ApiException::notFound);
    }

    private void bump(UUID id, String column, int delta) {
        db.update("UPDATE irl.events SET " + column + " = greatest(0, " + column + " + :d) WHERE id = :id", Db.p("d", delta, "id", id));
    }

    // ------------------------------------------------------------------ save

    @Transactional
    public void save(UUID user, UUID id) {
        Locked event = find(id, access.caller(user), true);
        if (!"published".equals(event.status())) throw ApiException.conflict("Only upcoming events can be saved.");
        if (db.update("INSERT INTO irl.event_saves (event_id, user_id) VALUES (:e, :u) ON CONFLICT DO NOTHING", Db.p("e", id, "u", user)) == 1) {
            bump(id, "save_count", 1);
            growth.firstAction(user, "event_save");
        }
    }

    @Transactional
    public void unsave(UUID user, UUID id) {
        lockExisting(id);
        if (db.update("DELETE FROM irl.event_saves WHERE event_id = :e AND user_id = :u", Db.p("e", id, "u", user)) == 1) bump(id, "save_count", -1);
    }

    // ------------------------------------------------------------------ attendance

    @Transactional
    public void setAttendance(UUID user, UUID id, String status) {
        if (!"interested".equals(status) && !"going".equals(status)) throw ApiException.invalid("status", "Use interested or going.");
        Locked event = find(id, access.caller(user), true);
        if (!"published".equals(event.status())) throw ApiException.conflict("This event is not open for responses.");
        String previous = db.one("SELECT status FROM irl.event_attendees WHERE event_id = :e AND user_id = :u", Db.p("e", id, "u", user),
                (rs, i) -> rs.getString("status")).orElse(null);
        if (status.equals(previous)) return;
        db.update("INSERT INTO irl.event_attendees (event_id, user_id, status) VALUES (:e, :u, :s) ON CONFLICT (event_id, user_id) "
                + "DO UPDATE SET status = excluded.status, updated_at = now()", Db.p("e", id, "u", user, "s", status));
        if (previous != null) bump(id, previous + "_count", -1);
        bump(id, status + "_count", 1);
        growth.firstAction(user, "going".equals(status) ? "event_going" : "event_interest");
    }

    @Transactional
    public void clearAttendance(UUID user, UUID id) {
        lockExisting(id);
        String previous = db.one("DELETE FROM irl.event_attendees WHERE event_id = :e AND user_id = :u RETURNING status", Db.p("e", id, "u", user),
                (rs, i) -> rs.getString("status")).orElse(null);
        if (previous != null) bump(id, previous + "_count", -1);
    }

    // ------------------------------------------------------------------ share

    /** Counts a share (anonymous callers too, at most 20 per event and caller per hour) and returns the public link. */
    @Transactional
    public String share(UUID user, String clientKey, UUID id, String channel) {
        if (channel == null || !SHARE_CHANNELS.contains(channel)) throw ApiException.invalid("channel", "Choose a valid share channel.");
        Locked event = find(id, access.caller(user), false);
        if (!List.of("published", "completed", "cancelled").contains(event.status())) throw ApiException.notFound();
        boolean count = true;
        try {
            limits.require("share:" + clientKey + ":" + id, 20, 3600);
        } catch (ApiException e) {
            count = false;
        }
        if (count) {
            db.update("INSERT INTO irl.event_shares (event_id, user_id, channel) VALUES (:e, :u, :c)", Db.p("e", id, "u", user, "c", channel));
            bump(id, "share_count", 1);
        }
        return events.shareUrl(event.citySlug(), event.slug());
    }

    // ------------------------------------------------------------------ comments

    public Cursors.Page<Comment> comments(UUID id, Caller caller, String cursor, Integer requested) {
        Locked event = find(id, caller, false);
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        MapSqlParameterSource p = EventAccess.bind(Db.p("e", id, "limit", limit + 1), caller);
        String after = "";
        if (key != null) {
            Db.add(p, "t", key.time());
            p.addValue("cid", UUID.fromString(key.id()));
            after = " AND (c.created_at, c.id) < (:t, :cid)";
        }
        record Row(UUID id, UUID user, String body, java.time.Instant at, UUID parent) { }
        List<Row> rows = db.list("SELECT c.id, c.user_id, c.body, c.created_at, c.parent_id FROM irl.event_comments c JOIN irl.users u ON u.id = c.user_id AND u.status = 'active' "
                        + "WHERE c.event_id = :e AND c.status = 'visible' AND " + Users.notBlocked("c.user_id", caller.id()) + after
                        + " ORDER BY c.created_at DESC, c.id DESC LIMIT :limit", p,
                (rs, i) -> new Row(Db.uuid(rs, "id"), Db.uuid(rs, "user_id"), rs.getString("body"), Db.instant(rs, "created_at"), Db.uuid(rs, "parent_id")));
        boolean moderator = event.canEdit();
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.at(), r.id()), shown -> {
            Map<UUID, UserSummary> authors = users.summaries(shown.stream().map(Row::user).toList());
            List<Comment> items = new ArrayList<>();
            for (Row r : shown) {
                UserSummary author = authors.get(r.user());
                if (author != null) items.add(new Comment(r.id(), author, r.body(), r.at(), r.parent(), moderator || r.user().equals(caller.id())));
            }
            return items;
        });
    }

    @Transactional
    public Comment addComment(UUID user, UUID id, String body, UUID parentId) {
        Caller caller = access.caller(user);
        Locked event = find(id, caller, true);
        if (!List.of("published", "completed", "cancelled").contains(event.status())) throw ApiException.conflict("Comments are closed on this event.");
        String text = Text.clean(body);
        Text.checks().length(text == null ? "" : text, 1, 1000, "body").verify();
        limits.require("comment:" + user, 30, 3600);
        UUID parent = null;
        if (parentId != null) {
            var found = db.one("SELECT c.parent_id, c.user_id FROM irl.event_comments c WHERE c.id = :p AND c.event_id = :e AND c.status = 'visible'",
                    Db.p("p", parentId, "e", id), (rs, i) -> new UUID[]{Db.uuid(rs, "parent_id"), Db.uuid(rs, "user_id")})
                    .orElseThrow(() -> ApiException.invalid("parentId", "That comment no longer exists."));
            if (users.blockedEither(user, found[1])) throw ApiException.blocked();
            parent = found[0] != null ? found[0] : parentId;
        }
        UUID commentId = UUID.randomUUID();
        db.update("INSERT INTO irl.event_comments (id, event_id, user_id, parent_id, body) VALUES (:id, :e, :u, :p, :b)",
                Db.p("id", commentId, "e", id, "u", user, "p", parent, "b", text));
        bump(id, "comment_count", 1);
        return new Comment(commentId, users.summary(user), text, java.time.Instant.now(), parent, true);
    }

    @Transactional
    public void deleteComment(UUID user, UUID id, UUID commentId) {
        Caller caller = access.caller(user);
        Locked event = find(id, caller, true);
        UUID author = db.one("SELECT user_id FROM irl.event_comments WHERE id = :c AND event_id = :e AND status = 'visible'", Db.p("c", commentId, "e", id),
                (rs, i) -> Db.uuid(rs, "user_id")).orElseThrow(ApiException::notFound);
        if (!user.equals(author) && !event.canEdit()) throw ApiException.forbidden();
        db.update("UPDATE irl.event_comments SET status = 'removed' WHERE id = :c", Db.p("c", commentId));
        bump(id, "comment_count", -1);
    }

    // ------------------------------------------------------------------ invite

    /** Invites up to 20 people the caller follows or who follow the caller; each gets an invitation row and a notification. */
    @Transactional
    public int invite(UUID user, UUID id, List<UUID> requested) {
        List<UUID> ids = new ArrayList<>(new LinkedHashSet<>(requested == null ? List.<UUID>of() : requested.stream().filter(java.util.Objects::nonNull).toList()));
        ids.remove(user);
        if (ids.isEmpty()) throw ApiException.invalid("userIds", "Choose at least one person.");
        if (ids.size() > 20) throw ApiException.invalid("userIds", "You can invite at most 20 people at a time.");
        Caller caller = access.caller(user);
        Locked event = find(id, caller, false);
        if (!"published".equals(event.status())) throw ApiException.conflict("You can only invite people to upcoming events.");
        limits.require("event-invite:" + user, 100, 86400);
        List<UUID> related = db.column("SELECT u.id FROM irl.users u WHERE u.id IN (:ids) AND u.status = 'active' AND EXISTS (SELECT 1 FROM irl.follows f WHERE f.status = 'accepted' "
                + "AND ((f.follower_id = :me AND f.followee_id = u.id) OR (f.followee_id = :me AND f.follower_id = u.id)))", Db.p("ids", ids, "me", user), UUID.class);
        if (related.size() != ids.size()) {
            for (UUID other : ids) if (users.blockedEither(user, other)) throw ApiException.blocked();
            throw ApiException.invalid("userIds", "You can only invite people you follow or who follow you.");
        }
        UserSummary inviter = users.summary(user);
        TargetRef target = new TargetRef("event", id, event.citySlug(), event.slug(), null);
        int sent = 0;
        for (UUID invitee : ids) {
            if (users.blockedEither(user, invitee)) throw ApiException.blocked();
            int created = db.update("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, event_id) VALUES ('event', :i, :v, :e) ON CONFLICT DO NOTHING",
                    Db.p("i", user, "v", invitee, "e", id));
            if (created == 0) continue;
            String lang = Words.lang(db.one("SELECT locale FROM irl.users WHERE id = :u", Db.p("u", invitee), (rs, i) -> rs.getString("locale")).orElse("en"));
            notifications.create(invitee, "invitation", Words.inviteTitle(lang, inviter.displayName()), event.title(), user, target,
                    "event_invite:" + id + ":" + user);
            sent++;
        }
        return sent;
    }

    // ------------------------------------------------------------------ attendees

    /** People going or interested: those the caller follows first, then newest. Hidden activity is never listed. */
    public Cursors.Page<UserSummary> attendees(UUID id, Caller caller, String status, String cursor, Integer requested) {
        find(id, caller, false);
        if (status != null && !"going".equals(status) && !"interested".equals(status)) throw ApiException.invalid("status", "Use going or interested.");
        int limit = Cursors.limit(requested);
        int offset = Cursors.decodeOffset(cursor);
        MapSqlParameterSource p = EventAccess.bind(Db.p("e", id, "limit", limit + 1, "offset", offset, "s", status), caller);
        String followed = caller.signedIn() ? "LEFT JOIN irl.follows f ON f.follower_id = :viewer AND f.followee_id = a.user_id AND f.status = 'accepted'" : "";
        String visibleActivity = caller.signedIn()
                ? "(a.user_id = :viewer OR coalesce(p.activity_visibility, 'followers') = 'public' OR (coalesce(p.activity_visibility, 'followers') = 'followers' AND f.followee_id IS NOT NULL))"
                : "coalesce(p.activity_visibility, 'followers') = 'public'";
        String order = caller.signedIn() ? "(f.followee_id IS NOT NULL) DESC, a.updated_at DESC, a.user_id" : "a.updated_at DESC, a.user_id";
        List<UUID> rows = db.column("SELECT a.user_id FROM irl.event_attendees a JOIN irl.users u ON u.id = a.user_id AND u.status = 'active' "
                + "LEFT JOIN irl.user_profiles p ON p.user_id = u.id " + followed + " WHERE a.event_id = :e AND (cast(:s AS text) IS NULL OR a.status = :s) AND "
                + Users.notBlocked("a.user_id", caller.id()) + " AND " + visibleActivity + " ORDER BY " + order + " LIMIT :limit OFFSET :offset", p, UUID.class);
        boolean more = rows.size() > limit;
        List<UUID> shown = more ? rows.subList(0, limit) : rows;
        return new Cursors.Page<>(users.inOrder(shown), more ? Cursors.encodeOffset(offset + limit) : null);
    }

    // ------------------------------------------------------------------ my lists

    public Cursors.Page<EventCard> saved(UUID user, String cursor, Integer requested, LatLng near) {
        Caller caller = access.caller(user);
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        MapSqlParameterSource p = EventAccess.bind(Db.p("limit", limit + 1), caller);
        String after = "";
        if (key != null) {
            Db.add(p, "t", key.time());
            p.addValue("cid", UUID.fromString(key.id()));
            after = " AND (s.created_at, s.event_id) < (:t, :cid)";
        }
        record Row(UUID event, java.time.Instant at) { }
        List<Row> rows = db.list("SELECT s.event_id, s.created_at FROM irl.event_saves s JOIN irl.events e ON e.id = s.event_id WHERE s.user_id = :viewer AND "
                        + EventAccess.visible("e", caller) + after + " ORDER BY s.created_at DESC, s.event_id DESC LIMIT :limit", p,
                (rs, i) -> new Row(Db.uuid(rs, "event_id"), Db.instant(rs, "created_at")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.at(), r.event()),
                shown -> cards.load(shown.stream().map(Row::event).toList(), caller, near, Viewer.lang()));
    }

    /** Events the user is going to or interested in, upcoming (soonest first) or past (latest first). */
    public Cursors.Page<EventCard> myEvents(UUID user, String status, String when, String cursor, Integer requested, LatLng near) {
        if (status != null && !"going".equals(status) && !"interested".equals(status)) throw ApiException.invalid("status", "Use going or interested.");
        if (when != null && !"upcoming".equals(when) && !"past".equals(when)) throw ApiException.invalid("when", "Use upcoming or past.");
        boolean past = "past".equals(when);
        Caller caller = access.caller(user);
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        MapSqlParameterSource p = EventAccess.bind(Db.p("limit", limit + 1, "s", status), caller);
        String after = "";
        if (key != null) {
            Db.add(p, "t", key.time());
            p.addValue("cid", UUID.fromString(key.id()));
            after = past ? " AND (e.starts_at, e.id) < (:t, :cid)" : " AND (e.starts_at, e.id) > (:t, :cid)";
        }
        record Row(UUID event, java.time.Instant at) { }
        List<Row> rows = db.list("SELECT e.id, e.starts_at FROM irl.event_attendees a JOIN irl.events e ON e.id = a.event_id WHERE a.user_id = :viewer AND "
                        + "(cast(:s AS text) IS NULL OR a.status = :s) AND e.starts_at IS NOT NULL AND " + EventAccess.visible("e", caller)
                        + " AND coalesce(e.ends_at, e.starts_at + interval '6 hours') " + (past ? "< now()" : ">= now()") + after
                        + " ORDER BY e.starts_at " + (past ? "DESC, e.id DESC" : "ASC, e.id ASC") + " LIMIT :limit", p,
                (rs, i) -> new Row(Db.uuid(rs, "id"), Db.instant(rs, "starts_at")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.at(), r.event()),
                shown -> cards.load(shown.stream().map(Row::event).toList(), caller, near, Viewer.lang()));
    }
}
