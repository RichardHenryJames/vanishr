package app.irlaround.api.admin;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Autowired;

/** Fixtures and assertions shared by the admin, safety, analytics and importer tests. Rows are inserted directly with {@link Db}. */
public abstract class AdminTestSupport extends IrlIntegrationTest {
    @Autowired protected Accounts accounts;

    protected static String unique(String prefix) {
        return prefix + "-" + Text.random("abcdefghjkmnpqrstuvwxyz23456789", 8);
    }

    protected UUID cityId(String slug) {
        return db.value("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", slug), UUID.class);
    }

    protected TestUser moderator() {
        return newUser("mod", "moderator");
    }

    protected TestUser admin() {
        return newUser("adm", "admin");
    }

    /** Sets a role or status directly and clears the cached copy. */
    protected void setRole(UUID user, String role) {
        db.update("UPDATE irl.users SET role = :r WHERE id = :u", Db.p("r", role, "u", user));
        accounts.invalidate(user);
    }

    protected void setStatus(UUID user, String status) {
        db.update("UPDATE irl.users SET status = :s WHERE id = :u", Db.p("s", status, "u", user));
        accounts.invalidate(user);
    }

    protected UUID newEvent(UUID creator, String status) {
        return newEvent(creator, status, unique("Event"), "blr");
    }

    protected UUID newEvent(UUID creator, String status, String title, String city) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.events (id, city_id, slug, title, primary_category_id, created_by, status, starts_at, published_at) "
                        + "VALUES (:id, :city, :slug, :title, 'music-concerts', :by, :status, now() + interval '10 days', "
                        + "CASE WHEN :status IN ('published', 'completed', 'cancelled') THEN now() ELSE NULL END)",
                Db.p("id", id, "city", cityId(city), "slug", unique("e").toLowerCase(), "title", title, "by", creator, "status", status));
        return id;
    }

    protected UUID newOrganizer(UUID owner, String verification) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.organizers (id, owner_id, city_id, slug, name, verification_status) "
                        + "VALUES (:id, :o, :c, :slug, :name, :v)",
                Db.p("id", id, "o", owner, "c", cityId("blr"), "slug", unique("org").toLowerCase(), "name", unique("Org"), "v", verification));
        db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'owner')", Db.p("o", id, "u", owner));
        return id;
    }

    protected UUID newVenue(UUID creator, String status) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, location, created_by, status, source) VALUES "
                        + "(:id, :c, :slug, :name, ST_SetSRID(ST_MakePoint(77.6, 12.97), 4326)::geography, :by, :status, 'user')",
                Db.p("id", id, "c", cityId("blr"), "slug", unique("v").toLowerCase(), "name", unique("Venue"), "by", creator, "status", status));
        return id;
    }

    protected UUID newCommunity(UUID owner, String status) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.communities (id, city_id, slug, name, owner_id, status, member_count) VALUES (:id, :c, :slug, :name, :o, :status, 1)",
                Db.p("id", id, "c", cityId("blr"), "slug", unique("c").toLowerCase(), "name", unique("Community"), "o", owner, "status", status));
        db.update("INSERT INTO irl.community_members (community_id, user_id, role) VALUES (:c, :u, 'owner')", Db.p("c", id, "u", owner));
        return id;
    }

    protected void joinCommunity(UUID community, UUID user) {
        db.update("INSERT INTO irl.community_members (community_id, user_id) VALUES (:c, :u) ON CONFLICT DO NOTHING", Db.p("c", community, "u", user));
    }

    protected UUID newPost(UUID community, UUID author) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.community_posts (id, community_id, author_id, body) VALUES (:id, :c, :a, 'A post body')",
                Db.p("id", id, "c", community, "a", author));
        return id;
    }

    protected UUID newComment(UUID event, UUID author) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.event_comments (id, event_id, user_id, body) VALUES (:id, :e, :a, 'A comment body')",
                Db.p("id", id, "e", event, "a", author));
        db.update("UPDATE irl.events SET comment_count = (SELECT count(*) FROM irl.event_comments WHERE event_id = :e AND status = 'visible') WHERE id = :e",
                Db.p("e", event));
        return id;
    }

    protected UUID newPlan(UUID host, UUID... members) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.squad_plans (id, creator_id, city_id, title, share_token) VALUES (:id, :h, :c, :title, :t)",
                Db.p("id", id, "h", host, "c", cityId("blr"), "title", unique("Plan"), "t", Text.random("abcdefghjkmnpqrstuvwxyz23456789", 16)));
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role) VALUES (:p, :u, 'host')", Db.p("p", id, "u", host));
        for (UUID member : members)
            db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id) VALUES (:p, :u)", Db.p("p", id, "u", member));
        return id;
    }

    /** A direct conversation with the given members; returns the id of one message sent by the first member. */
    protected long newMessage(UUID sender, UUID other) {
        UUID conversation = UUID.randomUUID();
        db.update("INSERT INTO irl.conversations (id, kind, dm_key) VALUES (:id, 'dm', :k)", Db.p("id", conversation, "k", conversation.toString()));
        db.update("INSERT INTO irl.conversation_members (conversation_id, user_id) VALUES (:c, :u), (:c, :o)", Db.p("c", conversation, "u", sender, "o", other));
        return db.value("INSERT INTO irl.messages (conversation_id, sender_id, body) VALUES (:c, :s, 'A message body') RETURNING id",
                Db.p("c", conversation, "s", sender), Long.class);
    }

    protected void block(UUID blocker, UUID blocked) {
        db.update("INSERT INTO irl.blocks (blocker_id, blocked_id) VALUES (:a, :b) ON CONFLICT DO NOTHING", Db.p("a", blocker, "b", blocked));
    }

    protected String eventStatus(UUID id) {
        return db.value("SELECT status FROM irl.events WHERE id = :id", Db.p("id", id), String.class);
    }

    protected long auditCount(String action, Object targetId) {
        return db.count("SELECT count(*) FROM irl.audit_log WHERE action = :a AND target_id = :t", Db.p("a", action, "t", String.valueOf(targetId)));
    }

    protected long moderationCount(String action, Object targetId) {
        return db.count("SELECT count(*) FROM irl.moderation_actions WHERE action = :a AND target_id = :t", Db.p("a", action, "t", String.valueOf(targetId)));
    }

    protected long notifications(UUID user, String type) {
        return db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = :t", Db.p("u", user, "t", type));
    }

    protected JsonNode first(Result result) {
        JsonNode items = result.json().path("items");
        return items.isEmpty() ? null : items.get(0);
    }

    protected static List<String> ids(JsonNode items, String field) {
        List<String> ids = new java.util.ArrayList<>();
        items.forEach(item -> ids.add(item.path(field).asText()));
        return ids;
    }
}
