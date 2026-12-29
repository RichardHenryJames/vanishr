package app.irlaround.api.social;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Growth;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.notifications.Notifier;
import app.irlaround.api.notifications.Notifier.Copy;
import app.irlaround.api.notifications.Targets;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Follows, follow requests, blocks and the follower lists. Privacy: private profiles need approval, blocks remove every tie. */
@Service
public class SocialService {
    public record FollowResult(String following) { }

    private final Db db;
    private final Users users;
    private final Notifier notifier;
    private final Growth growth;

    public SocialService(Db db, Users users, Notifier notifier, Growth growth) {
        this.db = db;
        this.users = users;
        this.notifier = notifier;
        this.growth = growth;
    }

    /** Resolves a username or id to an active user id; 404 otherwise. */
    public UUID resolve(String usernameOrId) {
        UUID id = parse(usernameOrId);
        var found = id != null
                ? db.one("SELECT id FROM irl.users WHERE id = :id AND status = 'active'", Db.p("id", id), (rs, i) -> Db.uuid(rs, "id"))
                : db.one("SELECT id FROM irl.users WHERE username = cast(:u AS citext) AND status = 'active'",
                Db.p("u", usernameOrId == null ? "" : usernameOrId.strip().toLowerCase()), (rs, i) -> Db.uuid(rs, "id"));
        return found.orElseThrow(ApiException::notFound);
    }

    static UUID parse(String value) {
        if (value == null || value.length() != 36) return null;
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    @Transactional
    public FollowResult follow(UUID me, UUID target) {
        if (me.equals(target)) throw ApiException.invalid("id", "You can't follow yourself.");
        users.requireActive(target);
        if (users.blockedEither(me, target)) throw ApiException.blocked();
        String visibility = db.one("SELECT visibility FROM irl.user_profiles WHERE user_id = :u", Db.p("u", target),
                (rs, i) -> rs.getString(1)).orElse("public");
        String status = "private".equals(visibility) ? "pending" : "accepted";
        int inserted = db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, :s) ON CONFLICT DO NOTHING",
                Db.p("a", me, "b", target, "s", status));
        if (inserted == 0) {
            String current = db.value("SELECT status FROM irl.follows WHERE follower_id = :a AND followee_id = :b", Db.p("a", me, "b", target), String.class);
            return new FollowResult(current);
        }
        String name = notifier.displayName(me);
        String username = username(me);
        if (status.equals("accepted")) {
            notifier.send(target, "follow", Copy.of(name + " started following you", name + " ने आपको फ़ॉलो करना शुरू किया"), null, me,
                    Targets.user(me, username), "follow:" + me);
        } else {
            notifier.send(target, "follow_request", Copy.of(name + " wants to follow you", name + " आपको फ़ॉलो करने का अनुरोध भेज रहे हैं"), null, me,
                    Targets.user(me, username), "follow_request:" + me);
        }
        growth.firstAction(me, "follow");
        return new FollowResult(status);
    }

    @Transactional
    public void unfollow(UUID me, UUID target) {
        db.update("DELETE FROM irl.follows WHERE follower_id = :a AND followee_id = :b", Db.p("a", me, "b", target));
    }

    public List<UserSummary> followRequests(UUID me) {
        List<UUID> ids = db.column("SELECT f.follower_id FROM irl.follows f JOIN irl.users u ON u.id = f.follower_id AND u.status = 'active' "
                + "WHERE f.followee_id = :viewer AND f.status = 'pending' AND " + Users.notBlocked("f.follower_id", me)
                + " ORDER BY f.created_at DESC, f.follower_id LIMIT 200", Db.p("viewer", me), UUID.class);
        return users.inOrder(ids);
    }

    @Transactional
    public void answerFollowRequest(UUID me, UUID requester, boolean accept) {
        if (accept) {
            int updated = db.update("UPDATE irl.follows SET status = 'accepted' WHERE follower_id = :a AND followee_id = :b AND status = 'pending'",
                    Db.p("a", requester, "b", me));
            if (updated == 0) throw ApiException.notFound();
            String name = notifier.displayName(me);
            notifier.send(requester, "follow", Copy.of(name + " accepted your follow request", name + " ने आपका फ़ॉलो अनुरोध स्वीकार किया"), null, me,
                    Targets.user(me, username(me)), "follow_accepted:" + me);
        } else {
            int removed = db.update("DELETE FROM irl.follows WHERE follower_id = :a AND followee_id = :b AND status = 'pending'",
                    Db.p("a", requester, "b", me));
            if (removed == 0) throw ApiException.notFound();
        }
    }

    @Transactional
    public void block(UUID me, UUID target) {
        if (me.equals(target)) throw ApiException.invalid("id", "You can't block yourself.");
        if (!db.exists("SELECT 1 FROM irl.users WHERE id = :id AND status = 'active'", Db.p("id", target))) throw ApiException.notFound();
        db.update("INSERT INTO irl.blocks (blocker_id, blocked_id) VALUES (:a, :b) ON CONFLICT DO NOTHING", Db.p("a", me, "b", target));
        db.update("DELETE FROM irl.follows WHERE (follower_id = :a AND followee_id = :b) OR (follower_id = :b AND followee_id = :a)",
                Db.p("a", me, "b", target));
        // Shared-plan invites go away in both directions, together with the "invited" membership rows they created.
        db.update("DELETE FROM irl.squad_plan_members m USING irl.invitations i WHERE i.kind = 'plan' AND i.status = 'pending' "
                + "AND i.plan_id = m.plan_id AND i.invitee_id = m.user_id AND m.status = 'invited' "
                + "AND ((i.inviter_id = :a AND i.invitee_id = :b) OR (i.inviter_id = :b AND i.invitee_id = :a))", Db.p("a", me, "b", target));
        db.update("UPDATE irl.invitations SET status = 'revoked', responded_at = now() WHERE status = 'pending' "
                + "AND ((inviter_id = :a AND invitee_id = :b) OR (inviter_id = :b AND invitee_id = :a))", Db.p("a", me, "b", target));
        // Neither stays in a plan the other hosts: their votes, place in the plan chat and membership go, in both directions.
        String guests = "(SELECT m.plan_id, m.user_id FROM irl.squad_plan_members m JOIN irl.squad_plan_members h ON h.plan_id = m.plan_id AND h.role = 'host' "
                + "WHERE m.role = 'member' AND m.status IN ('joined', 'invited') AND ((h.user_id = :a AND m.user_id = :b) OR (h.user_id = :b AND m.user_id = :a)))";
        var pair = Db.p("a", me, "b", target);
        db.update("DELETE FROM irl.squad_plan_votes v USING " + guests + " g WHERE v.plan_id = g.plan_id AND v.user_id = g.user_id", pair);
        db.update("UPDATE irl.conversation_members cm SET left_at = now() FROM irl.conversations c, " + guests + " g WHERE cm.conversation_id = c.id "
                + "AND c.kind = 'plan' AND c.plan_id = g.plan_id AND cm.user_id = g.user_id AND cm.left_at IS NULL", pair);
        db.update("UPDATE irl.squad_plan_members m SET status = 'left' FROM " + guests + " g WHERE m.plan_id = g.plan_id AND m.user_id = g.user_id", pair);
    }

    @Transactional
    public void unblock(UUID me, UUID target) {
        db.update("DELETE FROM irl.blocks WHERE blocker_id = :a AND blocked_id = :b", Db.p("a", me, "b", target));
    }

    public List<UserSummary> blocks(UUID me) {
        List<UUID> ids = db.column("SELECT b.blocked_id FROM irl.blocks b JOIN irl.users u ON u.id = b.blocked_id AND u.status = 'active' "
                + "WHERE b.blocker_id = :me ORDER BY b.created_at DESC, b.blocked_id LIMIT 500", Db.p("me", me), UUID.class);
        return users.inOrder(ids);
    }

    /**
     * Followers or following of {@code owner}. Blocked pairs get 404; a profile the viewer may not see yields an empty page
     * (counts stay on the profile, the people do not).
     */
    public Page<UserSummary> list(UUID viewer, UUID owner, boolean followers, String cursor, Integer requested) {
        if (viewer != null && !viewer.equals(owner) && users.blockedEither(viewer, owner)) throw ApiException.notFound();
        if (!canSeeProfile(viewer, owner)) return new Page<>(List.of(), null);
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        String column = followers ? "f.follower_id" : "f.followee_id";
        String owned = followers ? "f.followee_id" : "f.follower_id";
        var params = Db.p("owner", owner, "viewer", viewer, "limit", limit + 1);
        String paging = "";
        if (key != null) {
            paging = " AND (f.created_at, " + column + ") < (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        record Row(UUID user, java.time.Instant at) { }
        List<Row> rows = db.list("SELECT " + column + " AS other, f.created_at FROM irl.follows f JOIN irl.users u ON u.id = " + column
                        + " AND u.status = 'active' WHERE " + owned + " = :owner AND f.status = 'accepted' AND " + Users.notBlocked(column, viewer)
                        + paging + " ORDER BY f.created_at DESC, " + column + " DESC LIMIT :limit", params,
                (rs, i) -> new Row(Db.uuid(rs, "other"), Db.instant(rs, "created_at")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.at(), r.user()), shown -> users.inOrder(shown.stream().map(Row::user).toList()));
    }

    /** Public profiles are open; followers-only and private ones need the owner's accepted follow (private ones also need approval to get it). */
    boolean canSeeProfile(UUID viewer, UUID owner) {
        if (owner.equals(viewer)) return true;
        String visibility = db.one("SELECT visibility FROM irl.user_profiles WHERE user_id = :u", Db.p("u", owner), (rs, i) -> rs.getString(1))
                .orElse("public");
        return "public".equals(visibility) || users.follows(viewer, owner);
    }

    private String username(UUID user) {
        return db.one("SELECT username::text FROM irl.users WHERE id = :id", Db.p("id", user), (rs, i) -> rs.getString(1)).orElse(null);
    }
}
