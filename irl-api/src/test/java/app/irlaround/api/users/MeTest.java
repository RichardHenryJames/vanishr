package app.irlaround.api.users;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.coretest.CoreIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** GET/PATCH /v1/me, interests and preferences: privacy, every validation, and that nothing outside the whitelist can be changed. */
class MeTest extends CoreIntegrationTest {
    @Autowired app.irlaround.api.security.Accounts accounts;

    private static Map<String, Object> body(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) map.put((String) pairs[i], pairs[i + 1]);
        return map;
    }

    private JsonNode patchOk(TestUser user, Map<String, Object> body) throws Exception {
        Result result = patch("/v1/me", user, body);
        assertEquals(200, result.status(), result.body());
        return result.json();
    }

    /** Asserts a 400 validation_failed that names every given field. */
    private void assertInvalid(TestUser user, Map<String, Object> body, String... fields) throws Exception {
        Result result = patch("/v1/me", user, body);
        assertEquals(400, result.status(), body + " -> " + result.body());
        assertEquals("validation_failed", result.json().at("/error/code").asText());
        for (String field : fields)
            assertTrue(result.json().at("/error/fields").has(field), field + " missing in " + result.body());
    }

    private UUID cityId(String slug) {
        return db.value("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", slug), UUID.class);
    }

    private UUID insertImage(UUID owner, String status) {
        UUID id = UUID.randomUUID();
        String keys = "{\"sm\":\"2026/12/" + id + "-sm.jpg\",\"md\":\"2026/12/" + id + "-md.jpg\",\"lg\":\"2026/12/" + id + "-lg.jpg\"}";
        db.update("INSERT INTO irl.media_assets (id, owner_id, width, height, bytes, sha256, object_keys, status) VALUES (:id, :o, 64, 64, 100, :sha, CAST(:k AS jsonb), :s)",
                Db.p("id", id, "o", owner, "sha", id.toString().replace("-", ""), "k", keys, "s", status));
        return id;
    }

    // ------------------------------------------------------------------ GET

    @Test
    void meReturnsTheOwnAccountAndIsPrivate() throws Exception {
        Session session = newSession("owner");
        Result result = get("/v1/me", session.user());
        assertEquals(200, result.status());
        assertEquals("private, no-store", result.header("Cache-Control"));
        JsonNode me = result.json();
        assertEquals(session.user().id().toString(), me.get("id").asText());
        assertEquals(session.email(), me.get("email").asText());
        assertTrue(me.get("emailVerified").asBoolean());
        assertEquals("user", me.get("role").asText());
        assertEquals("en", me.get("locale").asText());
        assertTrue(me.get("cityId").isNull());
        assertEquals(0, me.get("interestIds").size());
        assertEquals(0, me.get("organizerIds").size());
        assertEquals(0, me.at("/counts/followers").asInt());
        assertEquals("public", me.at("/profile/visibility").asText());
        assertEquals("followers", me.at("/profile/activityVisibility").asText());
        assertEquals("followers", me.at("/profile/goingVisibility").asText());
        assertFalse(me.at("/profile/showAttended").asBoolean());
        assertEquals(401, get("/v1/me", null).status());
    }

    @Test
    void nobodyElsesEmailAppearsInMyResponses() throws Exception {
        Session ana = newSession("ana");
        Session bo = newSession("bo");
        for (String path : List.of("/v1/me", "/v1/me/export", "/v1/me/preferences", "/v1/me/referral")) {
            String response = get(path, bo.user()).body();
            assertFalse(response.contains(ana.email()), path + " leaked another user's address");
            assertFalse(response.contains(ana.user().id().toString()), path + " mentions another user");
        }
        assertTrue(get("/v1/me", bo.user()).body().contains(bo.email()));
        for (String path : List.of("/v1/meta", "/v1/cities")) assertFalse(get(path, bo.user()).body().contains("@"), path);
    }

    // ------------------------------------------------------------------ PATCH

    @Test
    void patchChangesTheProfileFieldsAndOnlyThose() throws Exception {
        TestUser user = newUser("patcher");
        UUID image = insertImage(user.id(), "ready");
        UUID mumbai = cityId("bom");
        JsonNode me = patchOk(user, body("displayName", "  Prati   Ma ", "username", "Prati.Ma_" + Text.random("0123456789", 5), "bio", "Hello there\n\n\n\nfriends",
                "website", "https://prati.example/me", "instagramHandle", "@prati_ma", "visibility", "followers", "activityVisibility", "public",
                "goingVisibility", "private", "showAttended", true, "locale", "hi", "cityId", mumbai.toString(), "avatarImageId", image.toString()));
        assertEquals("Prati Ma", me.get("displayName").asText());
        assertTrue(me.get("username").asText().startsWith("prati.ma_"), "stored lower case");
        assertEquals("Hello there\n\nfriends", me.at("/profile/bio").asText());
        assertEquals("https://prati.example/me", me.at("/profile/website").asText());
        assertEquals("prati_ma", me.at("/profile/instagramHandle").asText());
        assertEquals("followers", me.at("/profile/visibility").asText());
        assertEquals("public", me.at("/profile/activityVisibility").asText());
        assertEquals("private", me.at("/profile/goingVisibility").asText());
        assertTrue(me.at("/profile/showAttended").asBoolean());
        assertEquals("hi", me.get("locale").asText());
        assertEquals("bom", me.get("citySlug").asText());
        assertEquals(image.toString(), me.at("/avatar/id").asText());
        assertEquals("Prati Ma", get("/v1/me", user).json().get("displayName").asText());

        JsonNode partial = patchOk(user, body("bio", "Only the bio changed"));
        assertEquals("Only the bio changed", partial.at("/profile/bio").asText());
        assertEquals("private", partial.at("/profile/goingVisibility").asText());
        assertEquals("Prati Ma", partial.get("displayName").asText());

        JsonNode cleared = patchOk(user, body("bio", null, "website", null, "instagramHandle", null, "avatarImageId", null, "cityId", null));
        assertTrue(cleared.at("/profile/bio").isNull());
        assertTrue(cleared.at("/profile/website").isNull());
        assertTrue(cleared.at("/profile/instagramHandle").isNull());
        assertTrue(cleared.get("avatar").isNull());
        assertTrue(cleared.get("cityId").isNull());
        assertEquals(200, patch("/v1/me", user, Map.of()).status(), "an empty patch is allowed and changes nothing");
    }

    @Test
    void everyFieldIsValidated() throws Exception {
        TestUser user = newUser("strict");
        assertInvalid(user, body("displayName", ""), "displayName");
        assertInvalid(user, body("displayName", "   "), "displayName");
        assertInvalid(user, body("displayName", "x".repeat(61)), "displayName");
        assertInvalid(user, body("displayName", 12), "displayName");
        assertInvalid(user, body("username", "ab"), "username");
        assertInvalid(user, body("username", "x".repeat(31)), "username");
        assertInvalid(user, body("username", "has space"), "username");
        assertInvalid(user, body("username", "bad!chars"), "username");
        assertInvalid(user, body("username", "ünïcode"), "username");
        assertInvalid(user, body("username", 7), "username");
        assertInvalid(user, body("bio", "x".repeat(281)), "bio");
        assertInvalid(user, body("bio", 5), "bio");
        assertInvalid(user, body("website", "http://insecure.example"), "website");
        assertInvalid(user, body("website", "javascript:alert(1)"), "website");
        assertInvalid(user, body("website", "https://" + "a".repeat(200) + ".example"), "website");
        assertInvalid(user, body("website", "https://user:pass@example.com"), "website");
        assertInvalid(user, body("instagramHandle", "no spaces allowed"), "instagramHandle");
        assertInvalid(user, body("instagramHandle", "x".repeat(31)), "instagramHandle");
        assertInvalid(user, body("visibility", "friends"), "visibility");
        assertInvalid(user, body("activityVisibility", "everyone"), "activityVisibility");
        assertInvalid(user, body("goingVisibility", "everyone"), "goingVisibility");
        assertInvalid(user, body("goingVisibility", null), "goingVisibility");
        assertInvalid(user, body("locale", "fr"), "locale");
        assertInvalid(user, body("showAttended", "yes"), "showAttended");
        assertInvalid(user, body("onboardingDone", "true"), "onboardingDone");
        assertInvalid(user, body("cityId", "not-a-uuid"), "cityId");
        assertInvalid(user, body("cityId", UUID.randomUUID().toString()), "cityId");
        assertInvalid(user, body("avatarImageId", "not-a-uuid"), "avatarImageId");
        assertInvalid(user, body("avatarImageId", UUID.randomUUID().toString()), "avatarImageId");
    }

    @Test
    void everyProblemIsReportedAtOnceAndNothingIsSavedWhenOneFails() throws Exception {
        TestUser user = newUser("atomic");
        assertInvalid(user, body("displayName", "Fine Name", "bio", "x".repeat(300), "locale", "xx"), "bio", "locale");
        assertEquals("atomic", get("/v1/me", user).json().get("displayName").asText(), "the valid field was not applied either");
    }

    @Test
    void fieldsOutsideTheWhitelistCannotBeChanged() throws Exception {
        TestUser user = newUser("mass");
        for (Map.Entry<String, Object> attempt : body("role", "admin", "status", "active", "email", "other@test.invalid", "id", UUID.randomUUID().toString(),
                "referralCode", "AAAAAAAA", "adultConfirmed", true, "counts", Map.of(), "organizerIds", List.of(), "emailVerified", true).entrySet()) {
            assertInvalid(user, Map.of(attempt.getKey(), attempt.getValue()), attempt.getKey());
        }
        assertEquals("user", get("/v1/me", user).json().get("role").asText());
        assertEquals(400, patch("/v1/me", user, "[]").status());
        assertEquals(400, patch("/v1/me", user, "\"text\"").status());
        assertEquals(400, patch("/v1/me", user, "not json").status());
    }

    @Test
    void usernamesAreUniqueCaseInsensitivelyAndReportedAsAConflict() throws Exception {
        TestUser first = newUser("first");
        TestUser second = newUser("second");
        String wanted = "taken." + Text.random("abcdefghjkmnpqrstuvwxyz", 6);
        patchOk(first, body("username", wanted));
        Result taken = patch("/v1/me", second, body("username", wanted));
        assertEquals(409, taken.status());
        assertEquals("conflict", taken.json().at("/error/code").asText());
        assertNotNull(taken.json().at("/error/fields/username").textValue());
        assertEquals(409, patch("/v1/me", second, body("username", wanted.toUpperCase())).status());
        assertEquals(200, patch("/v1/me", first, body("username", wanted.toUpperCase())).status(), "keeping your own name in another case is fine");
        assertEquals(409, patch("/v1/me", second, body("username", "admin")).status(), "reserved names are not available");
        assertEquals(second.username(), get("/v1/me", second).json().get("username").asText());
    }

    @Test
    void anAvatarMustBeAReadyImageTheUserOwns() throws Exception {
        TestUser owner = newUser("avatar");
        TestUser other = newUser("stranger");
        assertInvalid(owner, body("avatarImageId", insertImage(other.id(), "ready").toString()), "avatarImageId");
        assertInvalid(owner, body("avatarImageId", insertImage(owner.id(), "removed").toString()), "avatarImageId");
        UUID mine = insertImage(owner.id(), "ready");
        JsonNode me = patchOk(owner, body("avatarImageId", mine.toString()));
        assertEquals(mine.toString(), me.at("/avatar/id").asText());
        assertTrue(me.at("/avatar/urls/md").asText().endsWith(mine + "-md.jpg"));
    }

    @Test
    void aCityMustExistAndNotBeHidden() throws Exception {
        TestUser user = newUser("citizen");
        String slug = "hid" + Text.random("abcdefghjkmnpqrstuvwxyz", 6);
        db.update("INSERT INTO irl.cities (slug, name, country_code, timezone, currency, center, status) VALUES (:s, 'Hidden', 'IN', 'Asia/Kolkata', 'INR', "
                + "ST_SetSRID(ST_MakePoint(80, 20), 4326)::geography, 'hidden')", Db.p("s", slug));
        assertInvalid(user, body("cityId", cityId(slug).toString()), "cityId");
        assertEquals("maa", patchOk(user, body("cityId", cityId("maa").toString())).get("citySlug").asText());
    }

    @Test
    void onboardingNeedsAdultConfirmationACityAndThreeInterests() throws Exception {
        Session session = newSession("onboard");
        TestUser user = session.user();
        assertInvalid(user, body("onboardingDone", true), "onboardingDone");
        patchOk(user, body("cityId", cityId("del").toString()));
        assertInvalid(user, body("onboardingDone", true), "onboardingDone");
        assertEquals(200, put("/v1/me/interests", user, body("interestIds", List.of("running", "yoga"))).status());
        assertInvalid(user, body("onboardingDone", true), "onboardingDone");
        assertEquals(200, put("/v1/me/interests", user, body("interestIds", List.of("running", "yoga", "film"))).status());
        assertTrue(patchOk(user, body("onboardingDone", true)).get("onboardingDone").asBoolean());
        assertFalse(patchOk(user, body("onboardingDone", false)).get("onboardingDone").asBoolean());
        assertTrue(patchOk(user, body("onboardingDone", true, "bio", "back again")).get("onboardingDone").asBoolean());
    }

    @Test
    void aCityAndOnboardingCanBeSentTogetherButWithoutAdultConfirmationItFails() throws Exception {
        Session session = newSession("together");
        assertEquals(200, put("/v1/me/interests", session.user(), body("interestIds", List.of("running", "yoga", "film"))).status());
        assertTrue(patchOk(session.user(), body("cityId", cityId("pnq").toString(), "onboardingDone", true)).get("onboardingDone").asBoolean());

        UUID id = UUID.randomUUID();
        String name = "minor" + Text.random("abcdefghjkmnpqrstuvwxyz", 6);
        db.update("INSERT INTO irl.users (id, email, username, display_name, referral_code, city_id) VALUES (:id, CAST(:e AS citext), :u, 'Minor', :c, :city)",
                Db.p("id", id, "e", name + "@test.invalid", "u", name, "c", Text.code(8), "city", cityId("blr")));
        TestUser unconfirmed = new TestUser(id, name, tokens.issue(id).token());
        db.update("INSERT INTO irl.user_interests (user_id, interest_id) VALUES (:u, 'running'), (:u, 'yoga'), (:u, 'film')", Db.p("u", id));
        assertInvalid(unconfirmed, body("onboardingDone", true), "onboardingDone");
    }

    // ------------------------------------------------------------------ interests

    @Test
    void interestsAreReplacedAsASet() throws Exception {
        Session session = newSession("interests");
        TestUser user = session.user();
        JsonNode first = put("/v1/me/interests", user, body("interestIds", List.of("running", "yoga", "film", "yoga"))).json();
        assertEquals(List.of("running", "yoga", "film"), strings(first.get("interestIds")));
        JsonNode second = put("/v1/me/interests", user, body("interestIds", List.of("football"))).json();
        assertEquals(List.of("football"), strings(second.get("interestIds")));
        assertEquals(1, db.count("SELECT count(*) FROM irl.user_interests WHERE user_id = :u", Db.p("u", user.id())));
        assertEquals(0, put("/v1/me/interests", user, body("interestIds", List.of())).json().get("interestIds").size());
    }

    @Test
    void interestsAreValidatedAndAFailureChangesNothing() throws Exception {
        TestUser user = newUser("picky");
        assertEquals(200, put("/v1/me/interests", user, body("interestIds", List.of("running", "yoga"))).status());
        List<String> all = db.column("SELECT id FROM irl.interests ORDER BY id LIMIT 21", Db.p(), String.class);
        assertEquals(21, all.size(), "the catalogue has enough interests to test the limit");
        assertEquals(200, put("/v1/me/interests", user, body("interestIds", all.subList(0, 20))).status());
        for (Map<String, Object> bad : List.of(body("interestIds", all), body("interestIds", List.of("no-such-interest")), body("interestIds", List.of(1, 2)),
                body("interestIds", "running"), body("other", List.of("yoga")), body("interestIds", List.of("running"), "extra", 1), body())) {
            Result result = put("/v1/me/interests", user, bad);
            assertEquals(400, result.status(), bad.toString());
            assertEquals("validation_failed", result.json().at("/error/code").asText());
        }
        assertEquals(20, db.count("SELECT count(*) FROM irl.user_interests WHERE user_id = :u", Db.p("u", user.id())));
        assertEquals(401, put("/v1/me/interests", null, body("interestIds", List.of())).status());
    }

    private static List<String> strings(JsonNode array) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        array.forEach(n -> out.add(n.asText()));
        return out;
    }

    // ------------------------------------------------------------------ preferences

    @Test
    void preferencesStartWithEveryNotificationOnExceptEmail() throws Exception {
        Session session = newSession("prefs");
        JsonNode prefs = get("/v1/me/preferences", session.user()).json();
        assertEquals(List.of("community", "email", "follows", "going", "invites", "messages", "organizer", "plans", "reminders"),
                strings(sorted(prefs.get("notifications"))));
        for (String key : List.of("follows", "invites", "plans", "reminders", "community", "organizer", "messages", "going"))
            assertTrue(prefs.at("/notifications/" + key).asBoolean(), key);
        assertFalse(prefs.at("/notifications/email").asBoolean());
        assertEquals("metric", prefs.get("units").asText());
    }

    private JsonNode sorted(JsonNode object) {
        var names = new java.util.TreeSet<String>();
        object.fieldNames().forEachRemaining(names::add);
        var array = json.createArrayNode();
        names.forEach(array::add);
        return array;
    }

    @Test
    void preferencesMergeWhatIsSent() throws Exception {
        TestUser user = newUser("merge");
        JsonNode updated = put("/v1/me/preferences", user, body("notifications", body("going", false, "email", true))).json();
        assertFalse(updated.at("/notifications/going").asBoolean());
        assertTrue(updated.at("/notifications/email").asBoolean());
        assertTrue(updated.at("/notifications/follows").asBoolean());
        JsonNode units = put("/v1/me/preferences", user, body("units", "imperial")).json();
        assertEquals("imperial", units.get("units").asText());
        assertFalse(units.at("/notifications/going").asBoolean(), "a units-only update keeps the notification choices");
        JsonNode read = get("/v1/me/preferences", user).json();
        assertEquals(units, read);
        assertEquals(200, put("/v1/me/preferences", user, Map.of()).status());
    }

    @Test
    void storedPreferencesFromBeforeNewKeysExistAreFilledWithDefaults() throws Exception {
        TestUser user = newUser("legacy");
        db.update("INSERT INTO irl.user_preferences (user_id, notifications) VALUES (:u, CAST('{\"follows\":false,\"obsolete\":true}' AS jsonb)) "
                + "ON CONFLICT (user_id) DO UPDATE SET notifications = EXCLUDED.notifications", Db.p("u", user.id()));
        JsonNode prefs = get("/v1/me/preferences", user).json();
        assertFalse(prefs.at("/notifications/follows").asBoolean());
        assertTrue(prefs.at("/notifications/going").asBoolean());
        assertFalse(prefs.get("notifications").has("obsolete"));
    }

    @Test
    void preferencesRejectUnknownKeysAndWrongTypes() throws Exception {
        TestUser user = newUser("strictprefs");
        Result unknown = put("/v1/me/preferences", user, body("notifications", body("bogus", true)));
        assertEquals(400, unknown.status());
        assertTrue(unknown.json().at("/error/fields").has("notifications.bogus"));
        assertEquals(400, put("/v1/me/preferences", user, body("notifications", body("going", "yes"))).status());
        assertEquals(400, put("/v1/me/preferences", user, body("notifications", List.of(true))).status());
        assertEquals(400, put("/v1/me/preferences", user, body("units", "furlongs")).status());
        assertEquals(400, put("/v1/me/preferences", user, body("sneaky", true)).status());
        assertEquals(400, put("/v1/me/preferences", user, "[]").status());
        assertEquals(401, get("/v1/me/preferences", null).status());
    }

    // ------------------------------------------------------------------ push tokens

    private Result addToken(TestUser user, String token, String platform) throws Exception {
        return post("/v1/me/push-tokens", user, body("token", token, "platform", platform, "deviceLabel", "Pixel 8"));
    }

    private static String fcmToken() {
        return "fcm:" + Text.random("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-", 60);
    }

    @Test
    void aPushTokenIsRegisteredOnceAndMovesToTheLatestUser() throws Exception {
        TestUser first = newUser("phone1");
        TestUser second = newUser("phone2");
        String token = fcmToken();
        assertEquals(204, addToken(first, token, "android").status());
        assertEquals(204, addToken(first, token, "android").status());
        assertEquals(1, db.count("SELECT count(*) FROM irl.push_tokens WHERE token = :t", Db.p("t", token)));
        assertEquals(204, addToken(second, token, "ios").status(), "the phone was handed to someone else");
        assertEquals(second.id(), db.value("SELECT user_id FROM irl.push_tokens WHERE token = :t", Db.p("t", token), UUID.class));
        assertEquals("ios", db.value("SELECT platform FROM irl.push_tokens WHERE token = :t", Db.p("t", token), String.class));
        assertEquals(0, db.count("SELECT count(*) FROM irl.push_tokens WHERE user_id = :u", Db.p("u", first.id())));
        db.update("UPDATE irl.push_tokens SET disabled_at = now() WHERE token = :t", Db.p("t", token));
        assertEquals(204, addToken(second, token, "ios").status());
        assertNull(db.value("SELECT disabled_at FROM irl.push_tokens WHERE token = :t", Db.p("t", token), java.time.OffsetDateTime.class));
    }

    @Test
    void aPushTokenCanBeRemovedOnlyByItsOwner() throws Exception {
        TestUser owner = newUser("holder");
        TestUser other = newUser("intruder");
        String token = "ExponentPushToken[" + Text.random("abcdefghijklmnopqrstuvwxyz0123456789", 22) + "]";
        assertEquals(204, addToken(owner, token, "ios").status());
        var path = java.net.URI.create("/v1/me/push-tokens/" + token.replace("[", "%5B").replace("]", "%5D"));
        assertEquals(204, call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(path), other, null).status());
        assertEquals(1, db.count("SELECT count(*) FROM irl.push_tokens WHERE token = :t", Db.p("t", token)));
        assertEquals(204, call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(path), owner, null).status());
        assertEquals(0, db.count("SELECT count(*) FROM irl.push_tokens WHERE token = :t", Db.p("t", token)));
        assertEquals(204, call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(path), owner, null).status(), "repeatable");
    }

    @Test
    void pushTokensAreValidatedAndCappedPerUser() throws Exception {
        TestUser user = newUser("devices");
        assertEquals(400, addToken(user, "short", "android").status());
        assertEquals(400, addToken(user, "has a space in it 123456", "android").status());
        assertEquals(400, addToken(user, "x".repeat(600), "android").status());
        assertEquals(400, addToken(user, fcmToken(), "blackberry").status());
        assertEquals(400, post("/v1/me/push-tokens", user, body("token", fcmToken(), "platform", "web", "deviceLabel", "x".repeat(61))).status());
        assertEquals(400, post("/v1/me/push-tokens", user, body("token", fcmToken(), "platform", "web", "surprise", 1)).status());
        assertEquals(400, post("/v1/me/push-tokens", user, "{}").status());
        assertEquals(401, addToken(null, fcmToken(), "android").status());
        for (int i = 0; i < 12; i++) assertEquals(204, addToken(user, fcmToken(), "android").status());
        assertEquals(10, db.count("SELECT count(*) FROM irl.push_tokens WHERE user_id = :u", Db.p("u", user.id())));
    }

    // ------------------------------------------------------------------ referral

    @Test
    void theReferralLinkPointsAtTheWebApp() throws Exception {
        Session session = newSession("sharer");
        JsonNode info = get("/v1/me/referral", session.user()).json();
        String code = session.auth().at("/user/referralCode").asText();
        assertEquals(code, info.get("code").asText());
        assertEquals("https://irl.test/?ref=" + code, info.get("link").asText());
        assertEquals(0, info.get("signups").asInt());
        assertEquals(0, info.get("activated").asInt());
        assertEquals(401, get("/v1/me/referral", null).status());
    }
}
