package app.irlaround.api.safety;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = {"irl.moderation.auto-publish=true", "irl.admin-emails=owner@irl.test"})
class AutoModerationTest extends IrlIntegrationTest {

    private UUID createCommunity(TestUser owner) throws Exception {
        String city = db.value("SELECT id::text FROM irl.cities WHERE slug = 'blr'", Db.p(), String.class);
        Result created = post("/v1/communities", owner, Map.of("name", "Runners " + UUID.randomUUID().toString().substring(0, 8), "cityId", city));
        assertEquals(201, created.status(), created.body());
        return UUID.fromString(created.json().get("id").asText());
    }

    private String status(UUID community) {
        return db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", community), String.class);
    }

    private TestUser established(String name) {
        TestUser user = newUser(name);
        db.update("UPDATE irl.users SET created_at = now() - interval '3 days' WHERE id = :id", Db.p("id", user.id()));
        return user;
    }

    @Test
    void membersContentGoesLiveAtOnceUntilSomethingOfTheirsIsTakenDown() throws Exception {
        TestUser owner = newUser("owner");
        UUID first = createCommunity(owner);
        assertEquals("active", status(first));
        db.update("INSERT INTO irl.moderation_actions (action, target_type, target_id) VALUES ('remove', 'community', :id)", Db.p("id", first.toString()));
        db.update("UPDATE irl.communities SET status = 'removed' WHERE id = :id", Db.p("id", first));
        assertEquals("pending_review", status(createCommunity(owner)), "a recently sanctioned account waits for review");
    }

    @Test
    void severalEstablishedReportersHideAnItemAndTellTheOwnerAndAdmins() throws Exception {
        TestUser owner = newUser("owner");
        TestUser admin = newUser("boss", "admin");
        UUID community = createCommunity(owner);
        Map<String, Object> report = Map.of("targetType", "community", "targetId", community.toString(), "reason", "spam");
        for (int i = 0; i < 3; i++) assertEquals(204, post("/v1/reports", newUser("fresh"), report).status());
        assertEquals("active", status(community), "brand new accounts do not count");
        post("/v1/reports", established("one"), report);
        post("/v1/reports", established("two"), report);
        assertEquals("active", status(community));
        post("/v1/reports", established("three"), report);
        assertEquals("hidden", status(community));
        for (TestUser told : new TestUser[]{owner, admin})
            assertEquals(1, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'moderation'", Db.p("u", told.id())));
    }

    @Test
    void aVisitorsPhotoBecomesThePlacesCoverUntilReportsHideIt() throws Exception {
        TestUser visitor = newUser("visitor");
        TestUser admin = newUser("mod", "admin");
        UUID venue = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, location, category_ids, kind, status, confidence, venue_type, source) VALUES (:id, "
                + "(SELECT id FROM irl.cities WHERE slug = 'blr'), :slug, 'Photo cafe', ST_SetSRID(ST_MakePoint(77.59, 12.97), 4326)::geography, '{food-cafes}', 'venue', "
                + "'active', 'confirmed', 'cafe', 'osm')", Db.p("id", venue, "slug", "photo-cafe-" + venue));
        java.awt.image.BufferedImage picture = new java.awt.image.BufferedImage(640, 480, java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.io.ByteArrayOutputStream jpeg = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(picture, "jpg", jpeg);
        var upload = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/v1/uploads/images")
                .header("Authorization", "Bearer " + visitor.token()).contentType("image/jpeg").content(jpeg.toByteArray())).andReturn().getResponse();
        String image = json.readTree(upload.getContentAsString()).get("id").asText();

        Result added = post("/v1/venues/" + venue + "/photos", visitor, Map.of("imageId", image));
        assertEquals(201, added.status(), added.body());
        JsonNode place = added.json();
        assertEquals(image, place.get("cover").get("id").asText());
        assertEquals("Photo: @" + visitor.username(), place.get("cover").get("attribution").asText());
        assertEquals(image, place.get("visitorPhotoIds").get(0).asText());
        assertEquals(409, post("/v1/venues/" + venue + "/photos", visitor, Map.of("imageId", image)).status());
        assertEquals(400, post("/v1/venues/" + venue + "/photos", newUser("other"), Map.of("imageId", image)).status(), "only your own upload");

        Map<String, Object> report = Map.of("targetType", "venue_photo", "targetId", image, "reason", "sexual");
        post("/v1/reports", established("first"), report);
        assertEquals(204, post("/v1/reports", established("second"), report).status());
        assertEquals(0, get("/v1/venues/" + venue, null).json().get("visitorPhotoIds").size(), "hidden after two reports of sexual content");

        String reportId = db.value("SELECT id::text FROM irl.reports WHERE target_id = :t LIMIT 1", Db.p("t", image), String.class);
        assertEquals(200, post("/v1/admin/reports/" + reportId + "/resolve", admin, Map.of("action", "dismiss")).status());
        assertEquals(image, get("/v1/venues/" + venue, null).json().get("cover").get("id").asText(), "dismissing puts it back");
    }

    @Test
    void theOwnersAddressBecomesAdminOnSignIn() throws Exception {
        assertEquals(204, post("/v1/auth/email/start", null, Map.of("email", "owner@irl.test")).status());
        String code = get("/v1/dev/last-email-code?email=owner@irl.test", null).json().get("code").asText();
        Result signedIn = post("/v1/auth/email/verify", null, Map.of("email", "owner@irl.test", "code", code, "adultConfirmed", true));
        assertEquals(200, signedIn.status(), signedIn.body());
        JsonNode user = signedIn.json().get("user");
        assertNotNull(user);
        assertEquals("admin", db.value("SELECT role FROM irl.users WHERE email = 'owner@irl.test'", Db.p(), String.class));
    }
}
