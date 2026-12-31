package app.irlaround.api.catalog;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.StreamSupport;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.coretest.CoreTestConfig;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Reference data for the clients: meta, cities and the coming-soon waitlist. */
class CatalogTest extends CoreIntegrationTest {
    @Autowired CatalogService catalog;
    @Autowired IrlProperties properties;
    @Autowired Clock clock;

    private String citySlug(String prefix, String status) {
        String slug = prefix + Text.random("abcdefghjkmnpqrstuvwxyz", 7);
        db.update("INSERT INTO irl.cities (slug, name, country_code, timezone, currency, center, status, sort_order) VALUES (:s, :n, 'IN', 'Asia/Kolkata', 'INR', "
                + "ST_SetSRID(ST_MakePoint(75, 15), 4326)::geography, :st, 900)", Db.p("s", slug, "n", "Test " + slug, "st", status));
        catalog.invalidate();
        return slug;
    }

    private static List<String> texts(JsonNode array, String field) {
        return StreamSupport.stream(array.spliterator(), false).map(n -> n.get(field).asText()).toList();
    }

    // ------------------------------------------------------------------ meta

    @Test
    void metaListsTheMetrosCategoriesInterestsAndVenueTypesInBothLanguages() throws Exception {
        Result result = get("/v1/meta", null);
        assertEquals(200, result.status());
        JsonNode meta = result.json();
        List<String> live = StreamSupport.stream(meta.get("cities").spliterator(), false)
                .filter(c -> c.get("status").asText().equals("live")).map(c -> c.get("slug").asText()).toList();
        assertTrue(live.containsAll(List.of("blr", "bom", "del", "hyd", "pnq", "maa", "ccu", "amd")), "all eight metros are live: " + live);
        JsonNode bengaluru = StreamSupport.stream(meta.get("cities").spliterator(), false).filter(c -> c.get("slug").asText().equals("blr")).findFirst().orElseThrow();
        assertEquals("Bengaluru", bengaluru.get("name").asText());
        assertEquals("Asia/Kolkata", bengaluru.get("timezone").asText());
        assertEquals("INR", bengaluru.get("currency").asText());
        assertTrue(bengaluru.at("/center/lat").asDouble() > 12 && bengaluru.at("/center/lat").asDouble() < 14);

        assertEquals(12, meta.get("categories").size());
        for (JsonNode category : meta.get("categories")) {
            assertFalse(category.at("/names/en").asText().isBlank());
            assertFalse(category.at("/names/hi").asText().isBlank());
            assertTrue(category.get("color").asText().matches("#[0-9A-Fa-f]{6}"));
        }
        assertTrue(meta.get("interests").size() >= 30);
        for (JsonNode interest : meta.get("interests")) {
            assertFalse(interest.at("/names/en").asText().isBlank());
            assertFalse(interest.at("/names/hi").asText().isBlank());
        }
        JsonNode venueTypes = meta.get("venueTypes");
        assertTrue(venueTypes.size() >= 30);
        assertTrue(texts(venueTypes, "id").containsAll(List.of("restaurant", "cafe", "bar", "park", "other")), texts(venueTypes, "id").toString());
        for (JsonNode type : venueTypes) {
            assertFalse(type.at("/names/en").asText().isBlank(), type.toString());
            assertFalse(type.at("/names/hi").asText().isBlank(), type.toString());
            assertFalse(type.get("icon").asText().isBlank());
        }
    }

    @Test
    void metaCarriesVersionsFeaturesAndUrlsFromConfiguration() throws Exception {
        JsonNode meta = get("/v1/meta", null).json();
        assertEquals("1.2.0", meta.at("/minAppVersion/android").asText());
        assertEquals("1.1.0", meta.at("/minAppVersion/ios").asText());
        assertEquals("1.0.0", meta.at("/minAppVersion/web").asText(), "the default when nothing is configured");
        assertTrue(meta.at("/features/map").asBoolean());
        assertTrue(meta.at("/features/messaging").asBoolean());
        assertTrue(meta.at("/features/phoneLogin").asBoolean(), "irl.features.phoneLogin=true overrides the default");
        assertEquals("https://irl.test", meta.get("webBaseUrl").asText());
        assertEquals(CoreTestConfig.GOOGLE_WEB_CLIENT, meta.get("googleClientId").asText(), "the first configured id is the web client");
    }

    @Test
    void environmentVariablesAndBadValuesAreHandled() {
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().replace("systemEnvironment", new SystemEnvironmentPropertySource("systemEnvironment", Map.of(
                "IRL_FEATURES_INSTAGRAMSHARE", "false", "IRL_FEATURES_PHONELOGIN", "true", "IRL_MIN_APP_VERSION_ANDROID", "2.0.1",
                "IRL_MIN_APP_VERSION_IOS", "not-a-version", "IRL_FEATURES_BRANDNEW", "true")));
        var meta = new CatalogService(db, json, properties, environment, clock).snapshot().meta();
        assertFalse(meta.features().get("instagramShare"), "upper case environment names reach camelCase flags");
        assertTrue(meta.features().get("phoneLogin"));
        assertTrue(meta.features().get("map"), "untouched flags keep their defaults");
        assertTrue(meta.features().get("brandnew"), "a flag the server does not know yet still reaches the clients");
        assertEquals("2.0.1", meta.minAppVersion().get("android"));
        assertEquals("1.0.0", meta.minAppVersion().get("ios"), "garbage falls back to the default so clients are not locked out");
        assertEquals("1.0.0", meta.minAppVersion().get("web"));
    }

    @Test
    void metaAndCitiesAreCacheableAndRevalidatedWithAnEtag() throws Exception {
        for (String path : List.of("/v1/meta", "/v1/cities", "/v1/cities/blr")) {
            Result first = get(path, null);
            assertEquals(200, first.status(), path);
            assertEquals("public, max-age=300", first.header("Cache-Control"), path);
            assertTrue(first.header("Vary").contains("Authorization") && first.header("Vary").contains("Accept-Language"), path);
            String etag = first.header("ETag");
            assertNotNull(etag, path);
            Result again = call(MockMvcRequestBuilders.get(path).header("If-None-Match", etag), null, null);
            assertEquals(304, again.status(), path);
            assertEquals("", again.body(), path);
            assertEquals(200, call(MockMvcRequestBuilders.get(path).header("If-None-Match", "\"stale\""), null, null).status(), path);
        }
    }

    @Test
    void metaIsTheSameForEveryone() throws Exception {
        TestUser user = newUser("viewer");
        assertEquals(get("/v1/meta", null).body(), get("/v1/meta", user).body());
    }

    // ------------------------------------------------------------------ cities

    @Test
    void eachCityListsOnlyTheCategoriesAndPlaceTypesItHas() throws Exception {
        String slug = citySlug("has", "live");
        db.update("INSERT INTO irl.venues (city_id, slug, name, location, category_ids, venue_type) "
                + "SELECT id, 'a-cafe', 'A Cafe', center, '{food-cafes}', 'cafe' FROM irl.cities WHERE slug = :s", Db.p("s", slug));
        db.update("INSERT INTO irl.venues (city_id, slug, name, location, category_ids, venue_type, status) "
                + "SELECT id, 'a-bar', 'A Bar', center, '{nightlife}', 'bar', 'hidden' FROM irl.cities WHERE slug = :s", Db.p("s", slug));
        catalog.invalidate();
        for (JsonNode city : List.of(findCity(get("/v1/meta", null).json().get("cities"), slug), get("/v1/cities/" + slug, null).json())) {
            assertEquals(List.of("food-cafes"), StreamSupport.stream(city.at("/content/categoryIds").spliterator(), false).map(JsonNode::asText).toList(),
                    "hidden places do not count");
            assertEquals(List.of("cafe"), StreamSupport.stream(city.at("/content/venueTypeIds").spliterator(), false).map(JsonNode::asText).toList());
        }
    }

    private static JsonNode findCity(JsonNode cities, String slug) {
        return StreamSupport.stream(cities.spliterator(), false).filter(c -> c.get("slug").asText().equals(slug)).findFirst().orElseThrow();
    }

    @Test
    void citiesListsLiveAndComingSoonButNeverHiddenOnes() throws Exception {
        String soon = citySlug("soon", "coming_soon");
        String hidden = citySlug("hid", "hidden");
        JsonNode cities = get("/v1/cities", null).json();
        List<String> slugs = texts(cities, "slug");
        assertTrue(slugs.contains("blr"));
        assertTrue(slugs.contains(soon));
        assertFalse(slugs.contains(hidden));
        assertTrue(texts(get("/v1/meta", null).json().get("cities"), "slug").contains(soon));
        assertFalse(texts(get("/v1/meta", null).json().get("cities"), "slug").contains(hidden));
        assertEquals("coming_soon", get("/v1/cities/" + soon, null).json().get("status").asText());
    }

    @Test
    void oneCityIsReadFreshAndHiddenOrUnknownOnesAre404() throws Exception {
        Result bengaluru = get("/v1/cities/blr", null);
        assertEquals(200, bengaluru.status());
        assertEquals("blr", bengaluru.json().get("slug").asText());
        String hidden = citySlug("hid", "hidden");
        for (String slug : List.of(hidden, "no-such-city", "BLR", "a", "x".repeat(40), "bad_slug!")) {
            Result result = get("/v1/cities/" + slug, null);
            assertEquals(404, result.status(), slug);
            assertEquals("not_found", result.json().at("/error/code").asText());
        }
    }

    // ------------------------------------------------------------------ waitlist

    private Result join(String slug, String email) throws Exception {
        return post("/v1/cities/" + slug + "/waitlist", null, Map.of("email", email));
    }

    @Test
    void joiningTheWaitlistIsIdempotentAndNeedsNoAccount() throws Exception {
        String slug = citySlug("wait", "coming_soon");
        String email = uniqueEmail("hopeful");
        Result first = join(slug, email);
        assertEquals(204, first.status());
        assertEquals("no-store", first.header("Cache-Control"));
        assertEquals(204, join(slug, email).status());
        assertEquals(204, join(slug, email.toUpperCase()).status());
        assertEquals(1, db.count("SELECT count(*) FROM irl.city_waitlist w JOIN irl.cities c ON c.id = w.city_id WHERE c.slug = :s AND w.email = CAST(:e AS citext)",
                Db.p("s", slug, "e", email)));
        assertEquals(204, join(slug, uniqueEmail("second")).status());
        assertEquals(2, db.count("SELECT count(*) FROM irl.city_waitlist w JOIN irl.cities c ON c.id = w.city_id WHERE c.slug = :s", Db.p("s", slug)));
    }

    @Test
    void theWaitlistIsOnlyForComingSoonCitiesAndNeedsAValidAddress() throws Exception {
        String soon = citySlug("wait", "coming_soon");
        String hidden = citySlug("hid", "hidden");
        assertEquals(404, join("no-such-city", uniqueEmail("a")).status());
        assertEquals(404, join(hidden, uniqueEmail("b")).status());
        assertEquals(409, join("blr", uniqueEmail("c")).status(), "Bengaluru is open, there is nothing to wait for");
        rateLimits.reset();
        for (String bad : List.of("", "nope", "a@b", "x@@y.zz")) {
            Result result = join(soon, bad);
            assertEquals(400, result.status(), bad);
            assertNotNull(result.json().at("/error/fields/email").textValue());
        }
        assertEquals(400, post("/v1/cities/" + soon + "/waitlist", null, "{}").status());
        assertEquals(0, db.count("SELECT count(*) FROM irl.city_waitlist w JOIN irl.cities c ON c.id = w.city_id WHERE c.slug IN (:s, :h)", Db.p("s", soon, "h", hidden)));
    }

    @Test
    void theWaitlistIsLimitedToFiveSignupsAnHourPerClient() throws Exception {
        String slug = citySlug("wait", "coming_soon");
        for (int i = 0; i < 5; i++) assertEquals(204, join(slug, uniqueEmail("burst")).status());
        Result limited = join(slug, uniqueEmail("burst"));
        assertEquals(429, limited.status());
        assertEquals("rate_limited", limited.json().at("/error/code").asText());
        assertNotNull(limited.header("Retry-After"));
        assertEquals(5, db.count("SELECT count(*) FROM irl.city_waitlist w JOIN irl.cities c ON c.id = w.city_id WHERE c.slug = :s", Db.p("s", slug)));
    }

    @Test
    void theWaitlistIsErasedWithTheAccountAndExported() throws Exception {
        Session session = newSession("waiter");
        String slug = citySlug("wait", "coming_soon");
        assertEquals(204, join(slug, session.email()).status());
        JsonNode export = get("/v1/me/export", session.user()).json();
        assertTrue(texts(export.get("waitlist"), "city").contains(slug));
        assertEquals(204, delete("/v1/me", session.user(), Map.of("confirm", "DELETE")).status());
        assertEquals(0, db.count("SELECT count(*) FROM irl.city_waitlist WHERE email = CAST(:e AS citext)", Db.p("e", session.email())));
    }

    @Test
    void theCatalogOfFeatureFlagsHasTheDocumentedKeys() throws Exception {
        Set<String> keys = new java.util.HashSet<>();
        get("/v1/meta", null).json().get("features").fieldNames().forEachRemaining(keys::add);
        assertEquals(Set.of("map", "plans", "communities", "messaging", "organizers", "instagramShare", "phoneLogin", "standInPhotos"), keys);
        assertFalse(get("/v1/meta", null).json().at("/features/standInPhotos").asBoolean(), "stand-in photos are off until switched on");
    }

    @Test
    void countriesAndCityIntroductionsAreServedInTheRequestLanguage() throws Exception {
        JsonNode india = StreamSupport.stream(get("/v1/meta", null).json().get("countries").spliterator(), false)
                .filter(c -> c.get("code").asText().equals("IN")).findFirst().orElseThrow();
        assertEquals("भारत", india.at("/names/hi").asText());
        assertEquals("INR", india.get("currency").asText());
        assertEquals("Asia/Kolkata", india.get("defaultTimezone").asText());
        assertTrue(get("/v1/cities/blr", null).json().get("intro").asText().startsWith("Bengaluru plans"));
        JsonNode hindi = call(MockMvcRequestBuilders.get("/v1/cities").header("Accept-Language", "hi"), null, null).json();
        String intro = StreamSupport.stream(hindi.spliterator(), false).filter(c -> c.get("slug").asText().equals("blr"))
                .map(c -> c.get("intro").asText()).findFirst().orElseThrow();
        assertTrue(intro.startsWith("बेंगलुरु"), intro);
    }
}
