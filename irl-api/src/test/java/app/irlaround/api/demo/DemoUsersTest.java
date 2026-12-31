package app.irlaround.api.demo;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.spi.Spi;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The demo cast: thirty-odd fake people across the eight metros who sign in through the normal flow. */
class DemoUsersTest extends CoreIntegrationTest {
    /** The cast only: the venue seeder's shared host account is on the same domain, and test order decides whether it exists. */
    private static final String DEMO = "email LIKE '%@demo.irlaround.invalid' AND email::text <> 'hosts@demo.irlaround.invalid'";
    @Autowired DemoUserSeeder seeder;
    @Autowired List<Spi.DemoSeeder> seeders;
    @Autowired IrlProperties properties;

    private long count(String sql) {
        return db.count(sql, Db.p());
    }

    @Test
    void theSeederRunsFirstAndIsIdempotent() {
        assertEquals(10, seeder.order());
        assertTrue(seeders.contains(seeder));
        seeder.seed();
        long people = count("SELECT count(*) FROM irl.users WHERE " + DEMO);
        long interests = count("SELECT count(*) FROM irl.user_interests ui JOIN irl.users u ON u.id = ui.user_id WHERE u." + DEMO);
        long avatars = count("SELECT count(*) FROM irl.media_assets m JOIN irl.users u ON u.id = m.owner_id WHERE u." + DEMO);
        assertTrue(people >= 30, "about thirty people: " + people);
        seeder.seed();
        assertEquals(people, count("SELECT count(*) FROM irl.users WHERE " + DEMO));
        assertEquals(interests, count("SELECT count(*) FROM irl.user_interests ui JOIN irl.users u ON u.id = ui.user_id WHERE u." + DEMO));
        assertEquals(avatars, count("SELECT count(*) FROM irl.media_assets m JOIN irl.users u ON u.id = m.owner_id WHERE u." + DEMO), "no duplicate avatars");
    }

    @Test
    void theCastIsClearlyFakeAndSpreadOverAllEightMetros() {
        seeder.seed();
        assertEquals(DemoPeople.ALL.size(), count("SELECT count(*) FROM irl.users WHERE " + DEMO));
        assertEquals(0, count("SELECT count(*) FROM irl.users WHERE " + DEMO + " AND (username::text NOT LIKE 'demo.%' OR email::text NOT LIKE 'demo.%@demo.irlaround.invalid')"));
        List<String> cities = db.column("SELECT DISTINCT c.slug FROM irl.users u JOIN irl.cities c ON c.id = u.city_id WHERE u." + DEMO, Db.p(), String.class);
        assertEquals(Set.of("blr", "bom", "del", "hyd", "pnq", "maa", "ccu", "amd"), new HashSet<>(cities));
        for (String city : cities)
            assertTrue(count("SELECT count(*) FROM irl.users u JOIN irl.cities c ON c.id = u.city_id WHERE u." + DEMO + " AND c.slug = '" + city + "'") >= 2, city);
        assertEquals("admin", db.value("SELECT role FROM irl.users WHERE username = 'demo.admin'", Db.p(), String.class));
        assertEquals("moderator", db.value("SELECT role FROM irl.users WHERE username = 'demo.mod'", Db.p(), String.class));
        assertEquals(DemoPeople.ALL.size() - 2, count("SELECT count(*) FROM irl.users WHERE " + DEMO + " AND role = 'user'"));
        assertTrue(count("SELECT count(*) FROM irl.user_profiles p JOIN irl.users u ON u.id = p.user_id WHERE u." + DEMO + " AND p.instagram_handle LIKE 'irlaround_demo_%'") >= 5);
        assertTrue(count("SELECT count(*) FROM irl.users WHERE " + DEMO + " AND locale = 'hi'") >= 3);
        assertTrue(count("SELECT count(*) FROM irl.user_profiles p JOIN irl.users u ON u.id = p.user_id WHERE u." + DEMO + " AND p.visibility = 'private'") >= 1);
        assertEquals(0, count("SELECT count(*) FROM irl.user_profiles p JOIN irl.users u ON u.id = p.user_id WHERE u." + DEMO
                + " AND p.bio NOT LIKE 'Sample profile, not a real person.%' AND p.bio NOT LIKE 'सैंपल प्रोफ़ाइल, कोई असली व्यक्ति नहीं।%'"), "every bio says it is a sample");
    }

    @Test
    void everyoneHasInterestsPreferencesAProfileAndAnInitialsAvatar() throws Exception {
        seeder.seed();
        assertEquals(0, count("SELECT count(*) FROM irl.users u WHERE u." + DEMO + " AND (SELECT count(*) FROM irl.user_interests WHERE user_id = u.id) < 3"),
                "every demo person has at least the three interests onboarding needs");
        assertEquals(0, count("SELECT count(*) FROM irl.users u WHERE u." + DEMO + " AND NOT EXISTS (SELECT 1 FROM irl.user_preferences WHERE user_id = u.id)"));
        assertEquals(0, count("SELECT count(*) FROM irl.users u WHERE u." + DEMO + " AND NOT EXISTS (SELECT 1 FROM irl.user_profiles WHERE user_id = u.id)"));
        assertEquals(0, count("SELECT count(*) FROM irl.users u WHERE u." + DEMO + " AND onboarding_done_at IS NULL"));
        assertEquals(0, count("SELECT count(*) FROM irl.users u WHERE u." + DEMO
                + " AND NOT EXISTS (SELECT 1 FROM irl.media_assets m WHERE m.id = u.avatar_media_id AND m.status = 'ready')"));
        String keys = db.value("SELECT m.object_keys::text FROM irl.media_assets m JOIN irl.users u ON u.avatar_media_id = m.id WHERE u.username = 'demo.aanya'",
                Db.p(), String.class);
        JsonNode sizes = json.readTree(keys);
        Path root = Path.of(properties.media().directory());
        for (String size : List.of("sm", "md", "lg")) {
            Path file = root.resolve(sizes.get(size).asText());
            assertTrue(Files.isRegularFile(file), "missing " + size);
            byte[] head = Files.readAllBytes(file);
            assertTrue((head[0] & 0xFF) == 0xFF && (head[1] & 0xFF) == 0xD8, "a JPEG: " + size);
        }
        assertFalse(db.value("SELECT m.alt_text FROM irl.media_assets m JOIN irl.users u ON u.avatar_media_id = m.id WHERE u.username = 'demo.aanya'",
                Db.p(), String.class).isBlank());
    }

    @Test
    void theyAreRealAccountsThatSignInThroughTheNormalEmailFlow() throws Exception {
        seeder.seed();
        JsonNode aanya = signIn("demo.aanya@demo.irlaround.invalid");
        assertFalse(aanya.get("isNewUser").asBoolean());
        assertEquals(DemoUserSeeder.idOf("demo.aanya").toString(), aanya.at("/user/id").asText());
        assertEquals("demo.aanya", aanya.at("/user/username").asText());
        assertEquals("blr", aanya.at("/user/citySlug").asText());
        assertTrue(aanya.at("/user/onboardingDone").asBoolean());
        assertTrue(aanya.at("/user/adultConfirmed").asBoolean());
        assertTrue(aanya.at("/user/avatar/urls/md").asText().startsWith("http"));
        assertTrue(aanya.at("/user/interestIds").size() >= 3);
        rateLimits.reset();
        JsonNode admin = signIn("demo.admin@demo.irlaround.invalid");
        assertEquals("admin", admin.at("/user/role").asText());
        UUID adminId = UUID.fromString(admin.at("/user/id").asText());
        assertEquals(200, get("/v1/me", new TestUser(adminId, "demo.admin", admin.get("accessToken").asText())).status());
    }
}
