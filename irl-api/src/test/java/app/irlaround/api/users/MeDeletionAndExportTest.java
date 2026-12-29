package app.irlaround.api.users;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.coretest.CoreTestConfig;
import app.irlaround.api.security.Tokens;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Account deletion (one transaction, everything erased, the address can register again) and the data export. */
class MeDeletionAndExportTest extends CoreIntegrationTest {
    private record Populated(Session session, TestUser friend, String pushToken, UUID avatar) { }

    private long rows(String table, String column, UUID id) {
        return db.count("SELECT count(*) FROM irl." + table + " WHERE " + column + " = :id", Db.p("id", id));
    }

    /** A user with something in every table the deletion has to clean. */
    private Populated populate(String stem) throws Exception {
        Session session = newSession(stem);
        TestUser me = session.user();
        TestUser friend = newUser("friend");
        UUID blr = db.value("SELECT id FROM irl.cities WHERE slug = 'blr'", Db.p(), UUID.class);
        UUID avatar = UUID.randomUUID();
        db.update("INSERT INTO irl.media_assets (id, owner_id, width, height, bytes, sha256, object_keys) VALUES (:id, :o, 64, 64, 10, :sha, CAST(:k AS jsonb))",
                Db.p("id", avatar, "o", me.id(), "sha", avatar.toString().replace("-", ""), "k", "{\"sm\":\"2026/12/" + avatar + "-sm.jpg\"}"));
        assertEquals(200, patch("/v1/me", me, Map.of("bio", "A private bio", "instagramHandle", "my_handle", "cityId", blr.toString(),
                "avatarImageId", avatar.toString(), "goingVisibility", "public")).status());
        assertEquals(200, put("/v1/me/interests", me, Map.of("interestIds", List.of("running", "yoga", "film"))).status());
        assertEquals(200, put("/v1/me/preferences", me, Map.of("notifications", Map.of("going", false))).status());
        String pushToken = "fcm:" + Text.random("abcdefghijklmnopqrstuvwxyz0123456789", 50);
        assertEquals(204, post("/v1/me/push-tokens", me, Map.of("token", pushToken, "platform", "android", "deviceLabel", "Pixel")).status());
        db.update("INSERT INTO irl.follows (follower_id, followee_id) VALUES (:a, :b), (:b, :a)", Db.p("a", me.id(), "b", friend.id()));
        db.update("INSERT INTO irl.blocks (blocker_id, blocked_id) VALUES (:a, :b)", Db.p("a", me.id(), "b", friend.id()));
        db.update("INSERT INTO irl.notifications (user_id, type, title, actor_id) VALUES (:me, 'follow', 'New follower', :f), (:f, 'follow', 'Followed by me', :me)",
                Db.p("me", me.id(), "f", friend.id()));
        db.update("INSERT INTO irl.search_history (user_id, query) VALUES (:u, 'secret query')", Db.p("u", me.id()));
        db.update("INSERT INTO irl.idempotency_keys (user_id, key, endpoint, status) VALUES (:u, 'abcdefgh12345678', 'POST /v1/x', 201)", Db.p("u", me.id()));
        db.update("INSERT INTO irl.city_waitlist (city_id, email) VALUES ((SELECT id FROM irl.cities WHERE slug = 'blr'), CAST(:e AS citext))", Db.p("e", session.email()));
        return new Populated(session, friend, pushToken, avatar);
    }

    // ------------------------------------------------------------------ deletion

    @Test
    void deletionNeedsTheExactConfirmation() throws Exception {
        Session session = newSession("careful");
        assertEquals(400, call(MockMvcRequestBuilders.delete("/v1/me"), session.user(), null).status());
        for (Object wrong : List.of(Map.of(), Map.of("confirm", "delete"), Map.of("confirm", "yes"), Map.of("confirm", true), List.of())) {
            Result result = delete("/v1/me", session.user(), wrong);
            assertEquals(400, result.status(), wrong.toString());
        }
        assertEquals(401, delete("/v1/me", null, Map.of("confirm", "DELETE")).status());
        assertEquals(200, get("/v1/me", session.user()).status(), "still there");
    }

    @Test
    void deletionErasesPersonalDataAndAnonymisesTheRow() throws Exception {
        Populated p = populate("leaving");
        UUID id = p.session().user().id();
        String oldEmail = p.session().email();
        String oldCode = p.session().auth().at("/user/referralCode").asText();
        UUID referrer = newUser("referrer").id();
        db.update("INSERT INTO irl.referral_signups (referee_id, referrer_id, code) VALUES (:r, :p, 'ABCDEFGH')", Db.p("r", id, "p", referrer));
        assertEquals(204, start(oldEmail).status());
        long friendsFollowing = rows("follows", "follower_id", p.friend().id());
        assertEquals(1, friendsFollowing);

        Result deleted = delete("/v1/me", p.session().user(), Map.of("confirm", "DELETE"));
        assertEquals(204, deleted.status(), deleted.body());

        var row = db.list("SELECT username::text AS username, display_name, email::text AS email, email_verified_at, avatar_media_id, referral_code, referred_by, "
                        + "status, deleted_at, city_id, role, onboarding_done_at, adult_confirmed_at FROM irl.users WHERE id = :id", Db.p("id", id),
                (rs, i) -> new Object[]{rs.getString("username"), rs.getString("display_name"), rs.getString("email"), rs.getObject("email_verified_at"),
                        rs.getObject("avatar_media_id"), rs.getString("referral_code"), rs.getObject("referred_by"), rs.getString("status"),
                        rs.getObject("deleted_at"), rs.getObject("city_id"), rs.getString("role"), rs.getObject("onboarding_done_at"),
                        rs.getObject("adult_confirmed_at")}).get(0);
        assertTrue(((String) row[0]).matches("deleted_[a-z0-9]{8}"), (String) row[0]);
        assertEquals("Deleted user", row[1]);
        assertEquals(null, row[2]);
        assertEquals(null, row[3]);
        assertEquals(null, row[4]);
        assertTrue(((String) row[5]).matches("[A-Z2-9]{8}"));
        assertNotEquals(oldCode, row[5]);
        assertEquals(null, row[6]);
        assertEquals("deleted", row[7]);
        assertNotNull(row[8]);
        assertEquals(null, row[9]);
        assertEquals("user", row[10]);
        assertEquals(null, row[11]);
        assertEquals(null, row[12]);

        for (String[] table : new String[][]{{"user_interests", "user_id"}, {"user_preferences", "user_id"}, {"user_profiles", "user_id"},
                {"push_tokens", "user_id"}, {"follows", "follower_id"}, {"follows", "followee_id"}, {"blocks", "blocker_id"}, {"blocks", "blocked_id"},
                {"notifications", "user_id"}, {"notifications", "actor_id"}, {"search_history", "user_id"}, {"idempotency_keys", "user_id"},
                {"auth_identities", "user_id"}, {"refresh_tokens", "user_id"}, {"referral_signups", "referee_id"}})
            assertEquals(0, rows(table[0], table[1], id), table[0] + "." + table[1]);
        assertEquals(0, db.count("SELECT count(*) FROM irl.email_otps WHERE email = CAST(:e AS citext)", Db.p("e", oldEmail)));
        assertEquals(0, db.count("SELECT count(*) FROM irl.city_waitlist WHERE email = CAST(:e AS citext)", Db.p("e", oldEmail)));
        assertEquals(0, db.count("SELECT count(*) FROM irl.users WHERE email = CAST(:e AS citext)", Db.p("e", oldEmail)));
        assertEquals("removed", db.value("SELECT status FROM irl.media_assets WHERE id = :id", Db.p("id", p.avatar()), String.class));
        assertEquals(0, rows("follows", "followee_id", p.friend().id()), "the friend's side of the relationship is gone too");
        assertEquals(1, rows("users", "id", p.friend().id()), "the friend's own account is untouched");
        assertEquals(200, get("/v1/me", p.friend()).status());
    }

    @Test
    void afterDeletionEveryCredentialIsDeadAndTheAddressAndUsernameAreFree() throws Exception {
        Session session = newSession("reborn");
        String oldRefresh = session.refreshToken();
        String oldUsername = session.user().username();
        assertEquals(204, delete("/v1/me", session.user(), Map.of("confirm", "DELETE")).status());
        assertEquals(401, get("/v1/me", session.user()).status(), "the access token stops working at once");
        assertEquals(401, post("/v1/auth/refresh", null, Map.of("refreshToken", oldRefresh)).status());
        assertEquals(401, delete("/v1/me", session.user(), Map.of("confirm", "DELETE")).status(), "nothing left to delete twice");

        JsonNode again = signIn(session.email());
        assertTrue(again.get("isNewUser").asBoolean(), "the old address registers a brand new account");
        assertNotEquals(session.user().id().toString(), again.at("/user/id").asText());
        assertEquals(oldUsername, again.at("/user/username").asText(), "the username was released");
        assertEquals(0, again.at("/user/interestIds").size());
    }

    @Test
    void aFailingContributorRollsTheWholeDeletionBack() throws Exception {
        Populated p = populate("survivor");
        UUID id = p.session().user().id();
        CoreTestConfig.FAIL_ERASURE.set(true);
        try {
            Result failed = delete("/v1/me", p.session().user(), Map.of("confirm", "DELETE"));
            assertEquals(500, failed.status());
            assertFalse(failed.body().contains("test failure"), "internal messages are not echoed");
        } finally {
            CoreTestConfig.FAIL_ERASURE.set(false);
        }
        assertEquals("active", db.value("SELECT status FROM irl.users WHERE id = :id", Db.p("id", id), String.class));
        assertEquals(p.session().email(), db.value("SELECT email::text FROM irl.users WHERE id = :id", Db.p("id", id), String.class));
        assertEquals(3, rows("user_interests", "user_id", id));
        assertEquals(1, rows("push_tokens", "user_id", id));
        assertEquals(1, rows("user_profiles", "user_id", id));
        assertTrue(rows("auth_identities", "user_id", id) >= 1);
        assertEquals(200, get("/v1/me", p.session().user()).status());
        assertEquals(204, delete("/v1/me", p.session().user(), Map.of("confirm", "DELETE")).status(), "and it works once the fault is gone");
    }

    // ------------------------------------------------------------------ export

    @Test
    void theExportHoldsEverythingStoredAboutTheUserAndNoSecrets() throws Exception {
        Populated p = populate("exporter");
        TestUser me = p.session().user();
        String code = lastCode(p.session().email());
        Result result = get("/v1/me/export", me);
        assertEquals(200, result.status(), result.body());
        assertEquals("private, no-store", result.header("Cache-Control"));
        assertTrue(result.header("Content-Disposition").startsWith("attachment"));
        JsonNode export = result.json();
        for (String section : List.of("exportedAt", "account", "profile", "interests", "preferences", "sessions", "pushDevices", "following", "followers",
                "blocks", "notifications", "searchHistory", "referral", "identities", "waitlist"))
            assertTrue(export.has(section), "missing section " + section);

        assertEquals(p.session().email(), export.at("/account/email").asText());
        assertEquals(me.username(), export.at("/account/username").asText());
        assertEquals("A private bio", export.at("/profile/bio").asText());
        assertEquals("public", export.at("/profile/goingVisibility").asText());
        assertEquals(3, export.get("interests").size());
        assertFalse(export.at("/preferences/notifications/going").asBoolean());
        assertEquals(1, export.get("sessions").size());
        assertEquals(1, export.get("pushDevices").size());
        assertEquals("Pixel", export.at("/pushDevices/0/deviceLabel").asText());
        assertEquals(1, export.get("following").size());
        assertEquals(1, export.get("followers").size());
        assertEquals(1, export.get("blocks").size());
        assertEquals(1, export.get("notifications").size());
        assertEquals("secret query", export.at("/searchHistory/0/query").asText());
        assertEquals("email", export.at("/identities/0/provider").asText());
        assertEquals(1, export.get("waitlist").size());

        String text = result.body();
        List<String> secrets = List.of(p.pushToken(), p.session().refreshToken(), me.token(), code, "token_hash", "code_hash", "tokenHash", "refreshToken",
                p.friend().token(), db.value("SELECT encode(token_hash, 'hex') FROM irl.refresh_tokens WHERE user_id = :u", Db.p("u", me.id()), String.class));
        for (String secret : secrets) assertFalse(text.contains(secret), "the export contains a secret: " + secret.substring(0, Math.min(8, secret.length())));
        assertFalse(text.contains(p.friend().username() + "@"), "no other user's address");
        assertEquals(List.of("createdAt", "deviceLabel"), fieldNames(export.at("/sessions/0")), "a session shows when and where, nothing else");
    }

    @Test
    void theExportListsOnlyLiveSessionsAndOnlyTheCallersData() throws Exception {
        Session phone = newSession("export-phone");
        JsonNode laptop = signIn(phone.email());
        post("/v1/auth/logout", null, Map.of("refreshToken", phone.refreshToken()));
        JsonNode export = get("/v1/me/export", phone.user()).json();
        assertEquals(1, export.get("sessions").size(), "the logged-out phone session is gone, the laptop remains");
        assertNotNull(laptop);
        Session other = newSession("export-other");
        assertFalse(get("/v1/me/export", other.user()).body().contains(phone.email()));
        assertEquals(401, get("/v1/me/export", null).status());
    }

    private static List<String> fieldNames(JsonNode node) {
        java.util.ArrayList<String> names = new java.util.ArrayList<>();
        node.fieldNames().forEachRemaining(names::add);
        return names;
    }
}
