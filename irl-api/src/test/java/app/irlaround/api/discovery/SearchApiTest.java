package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** GET /v1/search, /v1/search/suggest and the search history endpoints. */
class SearchApiTest extends DiscoveryTestSupport {

    private JsonNode search(String query, TestUser user) throws Exception {
        var response = get("/v1/search?" + query, user);
        assertEquals(200, response.status(), response.body());
        return response.json();
    }

    private static String unique() {
        return "zq" + Text.random("abcdefghjkmnpqrstuvwxyz", 7);
    }

    private UUID community(City city, TestUser owner, String name, String visibility, String status) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.communities (id, city_id, slug, name, visibility, status, owner_id, member_count) VALUES (:id, :c, :slug, :name, :v, :s, :o, 3)",
                Db.p("id", id, "c", city.id(), "slug", "c-" + Text.random("abcdefghjkmnpqrstuvwxyz", 10), "name", name, "v", visibility, "s", status, "o", owner == null ? null : owner.id()));
        return id;
    }

    private static List<String> ids(JsonNode results, String type) {
        return texts(results.get(type), "id");
    }

    @Test
    void findsEveryTypeAndHidesWhatTheViewerMayNotSee() throws Exception {
        City city = newCity("sall");
        String word = unique();
        TestUser author = newUser("author");
        TestUser viewer = newUser("viewer");

        UUID event = event(city).title(word + " open mic").save();
        UUID unlisted = event(city).title(word + " secret gig").visibility("unlisted").save();
        UUID pending = event(city).title(word + " waiting gig").status("pending_review").save();
        UUID past = event(city).title(word + " old gig").at(Instant.now().minus(Duration.ofDays(2))).save();
        UUID venue = venue(city, word + " Cafe", city.lat(), city.lng(), "cafe", 0.5);
        venue(city, word + " Hidden Bar", city.lat(), city.lng(), "bar", 0.9, "hidden", "user");
        UUID open = community(city, author, word + " readers", "public", "active");
        community(city, author, word + " private circle", "private", "active");
        UUID org = organizer(author, word + " Collective", false);
        TestUser person = newUser(word);
        TestUser privatePerson = newUser(word);
        setProfile(privatePerson, "private", "followers");

        JsonNode found = search("q=" + word + "&city=" + city.slug(), null);
        assertEquals(word, found.get("query").asText());
        assertEquals(List.of(event.toString()), ids(found, "events"));
        assertEquals(List.of(venue.toString()), ids(found, "venues"));
        assertEquals(List.of(open.toString()), ids(found, "communities"));
        assertEquals(List.of(org.toString()), ids(found, "organizers"));
        assertEquals(List.of(person.id().toString()), ids(found, "users"));
        assertFalse(found.toString().contains(unlisted.toString()), "unlisted events are link only");
        assertFalse(found.toString().contains(pending.toString()));
        assertFalse(found.toString().contains(past.toString()), "ended events are not suggested");

        // blocked in either direction: the person and their content disappear
        TestUser blockedAuthor = newUser("blocked");
        UUID theirs = event(city).title(word + " their show").by(blockedAuthor).save();
        UUID theirCommunity = community(city, blockedAuthor, word + " their club", "public", "active");
        assertTrue(ids(search("q=" + word + "&city=" + city.slug(), viewer), "events").contains(theirs.toString()));
        block(blockedAuthor, viewer);
        block(viewer, person);
        JsonNode after = search("q=" + word + "&city=" + city.slug(), viewer);
        assertFalse(ids(after, "events").contains(theirs.toString()));
        assertFalse(ids(after, "communities").contains(theirCommunity.toString()));
        assertEquals(List.of(), ids(after, "users"));

        // you never find yourself
        assertEquals(List.of(), ids(search("q=" + person.username(), person), "users"));
    }

    @Test
    void typesLimitCityAndInputAreHandled() throws Exception {
        City city = newCity("stype");
        City other = newCity("sother", "Asia/Kolkata", 19.0760, 72.8777);
        String word = unique();
        for (int i = 0; i < 7; i++) venue(city, word + " spot " + i, city.lat(), city.lng(), "cafe", i / 10.0);
        venue(other, word + " faraway", other.lat(), other.lng(), "cafe", 1);
        event(city).title(word + " meetup").save();

        JsonNode all = search("q=" + word + "&city=" + city.slug(), null);
        assertEquals(5, all.get("venues").size(), "the default is 5 per type");
        assertEquals(1, all.get("events").size());
        JsonNode narrow = search("q=" + word + "&city=" + city.slug() + "&types=venues&limit=2", null);
        assertEquals(2, narrow.get("venues").size());
        assertEquals(0, narrow.get("events").size());
        assertEquals(8, search("q=" + word + "&types=venues&limit=999", null).get("venues").size(), "no city: everywhere, at most 20");

        assertEquals(400, get("/v1/search?q=a&types=spaceships", null).status());
        assertEquals(400, get("/v1/search?q=a&lat=200&lng=1", null).status());
        assertEquals(404, get("/v1/search?q=a&city=nowhere-" + word, null).status());

        for (String odd : List.of("", "%", "' OR 1=1 --", "a&b|!(c):*", "\\\\_", "x".repeat(4000), "!!!", "'\"<script>")) {
            var response = call(MockMvcRequestBuilders.get("/v1/search").param("q", odd), null, null);
            assertEquals(200, response.status(), odd + " " + response.body());
            var suggest = call(MockMvcRequestBuilders.get("/v1/search/suggest").param("q", odd), null, null);
            assertEquals(200, suggest.status(), odd + " " + suggest.body());
        }
        JsonNode blank = search("q=   &city=" + city.slug(), null);
        assertEquals("", blank.get("query").asText());
        for (String type : List.of("events", "venues", "communities", "users", "organizers", "locations")) assertEquals(0, blank.get(type).size(), type);
    }

    @Test
    void toleratesTyposAndMatchesPrefixes() throws Exception {
        City city = newCity("stypo");
        UUID comedy = event(city).title("Standup Comedy Night").save();
        UUID venue = venue(city, "Botanical Garden", city.lat(), city.lng(), "park", 0.7);
        String scope = "&city=" + city.slug();

        assertEquals(List.of(comedy.toString()), ids(search("q=standup+comdy" + scope, null), "events"), "a typo in one word");
        assertEquals(List.of(comedy.toString()), ids(search("q=comdy" + scope, null), "events"), "a typo in a single word of a long title");
        assertEquals(List.of(comedy.toString()), ids(search("q=come" + scope, null), "events"), "prefix of the last word");
        assertEquals(List.of(venue.toString()), ids(search("q=botanicl+gard" + scope, null), "venues"));
        assertEquals(0, search("q=skydiving" + scope, null).get("events").size());
    }

    @Test
    void hindiSearchWorks() throws Exception {
        City city = newCity("shindi");
        UUID poetry = event(city).title("कविता की शाम").save();
        UUID garden = venue(city, "लालबाग वनस्पति उद्यान", city.lat(), city.lng(), "park", 0.7);
        String scope = "&city=" + city.slug();

        assertEquals(List.of(poetry.toString()), ids(search("q=कविता" + scope, null), "events"));
        assertEquals(List.of(poetry.toString()), ids(search("q=कवित" + scope, null), "events"), "prefix");
        assertEquals(List.of(poetry.toString()), ids(search("q=कविता शाम" + scope, null), "events"));
        assertEquals(List.of(garden.toString()), ids(search("q=लालबाग" + scope, null), "venues"));
        assertEquals(List.of(garden.toString()), ids(search("q=लालबग" + scope, null), "venues"), "typo");
        assertEquals(0, search("q=क्रिकेट" + scope, null).get("events").size());
    }

    @Test
    void locationsComeFromLocalitiesAndCities() throws Exception {
        City city = newCity("sloc");
        String locality = "Zq" + Text.random("abcdefghjkmnpqrstuvwxyz", 6) + "pura";
        for (int i = 0; i < 3; i++) {
            UUID id = venue(city, "Place " + i, city.lat(), city.lng(), "cafe", 0.1);
            db.update("UPDATE irl.venues SET locality = :l WHERE id = :id", Db.p("l", locality, "id", id));
        }
        JsonNode found = search("q=" + locality + "&types=locations&city=" + city.slug(), null).get("locations");
        assertEquals(1, found.size(), found.toString());
        assertEquals(locality, found.get(0).get("name").asText());
        assertEquals(city.slug(), found.get(0).get("citySlug").asText());
        assertEquals(3, found.get(0).get("venueCount").asInt());
        assertEquals(city.lat(), found.get(0).get("center").get("lat").asDouble(), 0.001);

        JsonNode mumbai = search("q=Mumbai&types=locations", null).get("locations");
        assertTrue(texts(mumbai, "citySlug").contains("bom"), mumbai.toString());
    }

    @Test
    void suggestMixesTypesWithPathsAndHonoursLanguageAndVisibility() throws Exception {
        City city = newCity("ssug");
        String word = unique();
        TestUser author = newUser("sauthor");
        TestUser viewer = newUser("sviewer");
        for (int i = 0; i < 5; i++) event(city).title(word + " show " + i).save();
        for (int i = 0; i < 5; i++) venue(city, word + " cafe " + i, city.lat(), city.lng(), "cafe", 0.2);
        community(city, author, word + " club", "public", "active");
        UUID hidden = event(city).title(word + " hidden").by(author).save();
        block(viewer, author);

        var response = get("/v1/search/suggest?q=" + word + "&city=" + city.slug(), viewer);
        JsonNode items = response.json();
        assertEquals(200, response.status(), response.body());
        assertTrue(items.size() <= 8 && items.size() >= 5, items.toString());
        List<String> types = texts(items, "type");
        assertTrue(types.contains("event") && types.contains("venue"), types.toString());
        for (JsonNode item : items) assertTrue(item.get("path").asText().startsWith("/" + city.slug() + "/"), item.toString());
        assertFalse(items.toString().contains("hidden"), "events from blocked people are not suggested " + hidden);
        assertEquals("private, no-store", response.header("Cache-Control"));
        assertTrue(get("/v1/search/suggest?q=" + word, null).header("Cache-Control").startsWith("public"));

        JsonNode categories = get("/v1/search/suggest?q=music&city=" + city.slug(), null).json();
        JsonNode category = categories.get(0);
        assertEquals("category", category.get("type").asText(), categories.toString());
        assertEquals("/" + city.slug() + "/events?category=music-concerts", category.get("path").asText());
        var hindi = call(MockMvcRequestBuilders.get("/v1/search/suggest?q=music").header("Accept-Language", "hi-IN"), null, null);
        String hiName = db.one("SELECT name_hi FROM irl.categories WHERE id = 'music-concerts'", Db.p(), (rs, i) -> rs.getString(1)).orElseThrow();
        assertEquals(hiName, hindi.json().get(0).get("label").asText(), hindi.body());
        assertEquals(0, get("/v1/search/suggest?q=", null).json().size());
    }

    @Test
    void historyIsPrivateDeduplicatedCappedAndErasable() throws Exception {
        TestUser user = newUser("hist");
        TestUser other = newUser("hist2");
        search("q=a", user);
        search("q=", user);
        search("q=Jazz+Night", user);
        search("q=yoga", user);
        search("q=jazz  NIGHT", user);
        search("q=private", other);
        assertEquals(List.of("jazz night", "yoga"), texts(get("/v1/me/search-history", user).json(), null));
        search("q=jazz", null);

        var suggested = get("/v1/search/suggest?q=jaz", user).json();
        assertEquals("query", suggested.get(0).get("type").asText(), suggested.toString());
        assertEquals("jazz night", suggested.get(0).get("label").asText());
        assertNotNull(suggested.get(0).get("path"));

        for (int i = 0; i < 25; i++) {
            rateLimits.reset();
            search("q=term" + i, user);
        }
        JsonNode history = get("/v1/me/search-history", user).json();
        assertEquals(20, history.size());
        assertEquals("term24", history.get(0).asText());

        assertEquals(204, delete("/v1/me/search-history/term24", user).status());
        assertEquals(204, delete("/v1/me/search-history/nothing-like-it", user).status());
        assertEquals("term23", get("/v1/me/search-history", user).json().get(0).asText());
        assertEquals(204, delete("/v1/me/search-history", user).status());
        assertEquals(0, get("/v1/me/search-history", user).json().size());
        assertEquals(List.of("private"), texts(get("/v1/me/search-history", other).json(), null));

        assertEquals(401, get("/v1/me/search-history", null).status());
        assertEquals(401, delete("/v1/me/search-history", null).status());
        assertEquals(401, delete("/v1/me/search-history/x", null).status());
    }

    @Test
    void searchingIsRateLimited() throws Exception {
        int limited = 0;
        for (int i = 0; i < 65; i++) if (get("/v1/search?q=abc", null).status() == 429) limited++;
        assertEquals(5, limited);
    }
}
