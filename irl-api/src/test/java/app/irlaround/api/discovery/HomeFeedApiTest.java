package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.spi.Spi;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** GET /v1/cities/{slug}/home: sections, ranking inputs, sparse cities, privacy and sections from other modules. */
class HomeFeedApiTest extends DiscoveryTestSupport {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    /** The city whose feed the test providers add to. */
    static volatile String providerCity = "";

    @TestConfiguration
    static class OtherModules {
        @Bean
        Spi.HomeSectionProvider testSections() {
            return (cityId, citySlug, viewer, near) -> {
                if (!citySlug.equals(providerCity)) return List.of();
                List<Object> many = new ArrayList<>();
                for (int i = 0; i < 20; i++) many.add(java.util.Map.of("n", i));
                return List.of(new Spi.HomeSectionProvider.Positioned(150, new HomeSection("going-this-weekend", "hangouts", "carousel", "Out this weekend", null, null, many)),
                        new Spi.HomeSectionProvider.Positioned(5000, new HomeSection("viewer", "going", "carousel", viewer == null ? "anonymous" : viewer.toString(), null, null,
                                List.of(java.util.Map.of("lat", near == null ? 0 : near.lat())))),
                        new Spi.HomeSectionProvider.Positioned(160, new HomeSection("empty", "hangouts", "list", "Nothing", null, null, List.of())));
            };
        }

        @Bean
        Spi.HomeSectionProvider brokenSections() {
            return (cityId, citySlug, viewer, near) -> {
                if (citySlug.equals(providerCity)) throw new IllegalStateException("broken on purpose");
                return null;
            };
        }
    }

    private JsonNode feed(City city, String query, TestUser user) throws Exception {
        var response = get("/v1/cities/" + city.slug() + "/home" + query, user);
        assertEquals(200, response.status(), response.body());
        return response.json();
    }

    private static JsonNode section(JsonNode feed, String id) {
        for (JsonNode s : feed.get("sections")) if (s.get("id").asText().equals(id)) return s;
        return null;
    }

    private static List<String> itemIds(JsonNode feed, String id) {
        JsonNode s = section(feed, id);
        return s == null ? List.of() : texts(s.get("items"), "id");
    }

    private static Instant in(Duration d) {
        return Instant.now().plus(d).truncatedTo(ChronoUnit.SECONDS);
    }

    /** Time-of-day sections depend on when the tests run; PlacesHomeSectionsTest covers them with a fixed clock. */
    @BeforeEach
    void noMomentSections() {
        db.update("UPDATE irl.feed_moments SET enabled = false", Db.p());
    }

    @AfterEach
    void momentSectionsBack() {
        db.update("UPDATE irl.feed_moments SET enabled = true", Db.p());
    }

    /** Events and venues (separate id spaces) appear once across sections. */
    private static void assertEachItemOnce(JsonNode feed) {
        Set<String> seen = new HashSet<>();
        for (JsonNode s : feed.get("sections")) {
            String kind = s.get("kind").asText();
            if (!List.of("events", "venues", "hangouts").contains(kind)) continue;
            for (JsonNode item : s.get("items")) {
                String key = (kind.equals("events") ? "event " : "venue ") + item.get("id").asText();
                assertTrue(seen.add(key), s.get("id").asText() + " repeats " + key);
            }
        }
    }

    @Test
    void anonymousFeedHasTheDocumentedSectionsInOrder() throws Exception {
        City city = newCity("hfull");
        LocalDate today = LocalDate.now(IST);
        UUID tonight = event(city).at(today.atTime(23, 30).atZone(IST).toInstant()).counts(1, 0, 0, 0).save();
        UUID tomorrow = event(city).at(today.plusDays(1).atTime(0, 30).atZone(IST).toInstant()).save();
        UUID popular = event(city).at(in(Duration.ofDays(9))).counts(10, 5, 5, 1).save();
        UUID top = event(city).at(in(Duration.ofDays(3))).counts(60, 30, 30, 5).save();
        for (int i = 0; i < 15; i++) event(city).at(in(Duration.ofDays(20 + i))).counts(1, 0, 0, 0).save();
        UUID faraway = event(city).at(in(Duration.ofDays(70))).save();
        UUID buzz = event(city).at(in(Duration.ofDays(40))).save();
        for (int i = 0; i < 4; i++) venue(city, "Feed Hall " + i, city.lat(), city.lng(), "theatre", 0.9 - i * 0.1);
        db.update("UPDATE irl.venues SET created_at = now() - interval '30 days' WHERE city_id = :c", Db.p("c", city.id()));
        TestUser fan = newUser("fan");
        db.update("INSERT INTO irl.event_saves (event_id, user_id) VALUES (:e, :u)", Db.p("e", buzz, "u", fan.id()));
        JsonNode feed = feed(city, "", null);
        assertEquals(city.slug(), feed.get("city").get("slug").asText());
        assertFalse(feed.get("curatedOnly").asBoolean());
        assertNotNull(feed.get("generatedAt").asText());
        List<String> order = texts(feed.get("sections"), "id");
        List<String> expected = List.of("featured", "categories", "happening-today", "popular-near-you", "popular-hangouts", "trending", "venues");
        assertEquals(expected, order.stream().filter(expected::contains).toList(), order.toString());
        assertFalse(order.contains("curated-suggestions"));
        assertFalse(order.contains("friends-interested"));
        assertEachItemOnce(feed);
        assertEquals("hero", section(feed, "featured").get("layout").asText());
        assertEquals(List.of(top.toString()), itemIds(feed, "featured"), "without featured slots, the top ranked event");
        assertEquals(List.of(tonight.toString()), itemIds(feed, "happening-today"), "00:30 tomorrow is not today");
        assertEquals(popular.toString(), itemIds(feed, "popular-near-you").get(0));
        assertEquals(12, itemIds(feed, "popular-near-you").size(), "at most 12 items");
        assertFalse(itemIds(feed, "popular-near-you").contains(faraway.toString()), "beyond 60 days");
        assertEquals("Popular in Test " + city.slug(), section(feed, "popular-near-you").get("title").asText());
        assertEquals(List.of(buzz.toString()), itemIds(feed, "trending"));
        assertEquals(1, itemIds(feed, "venues").size(), "the other three halls are already under popular hangouts");
        assertEquals("chips", section(feed, "categories").get("layout").asText());
        assertEquals(12, section(feed, "categories").get("items").size());
        assertFalse(section(feed, "featured").get("items").get(0).get("reasons").isEmpty());
        assertTrue(section(feed, "featured").get("items").get(0).get("me").isNull());
        assertTrue(section(feed, "featured").get("items").get(0).get("distanceKm").isNull());
        assertNotNull(tomorrow);
    }

    @Test
    void theVariantRotatesTheChoiceRepeatably() throws Exception {
        City city = newCity("hvar");
        for (int i = 0; i < 30; i++) event(city).at(in(Duration.ofDays(10 + i % 20))).counts(1 + i, 0, 0, 0).save();
        for (int i = 0; i < 20; i++) venue(city, "Variant Cafe " + i, city.lat(), city.lng(), "cafe", 0.9 - i * 0.02);
        JsonNode three = feed(city, "?variant=3", null);
        assertEquals(3, three.get("variant").asInt());
        assertEachItemOnce(three);
        assertEquals(three.get("sections"), feed(city, "?variant=3", null).get("sections"), "the same variant gives the same feed");
        assertNotEquals(three.get("sections"), feed(city, "?variant=4", null).get("sections"), "another variant shows other things");
        int unnamed = feed(city, "", null).get("variant").asInt();
        assertTrue(unnamed >= 0 && unnamed < 16);
        assertEquals(400, get("/v1/cities/" + city.slug() + "/home?variant=16", null).status());
        assertEquals(400, get("/v1/cities/" + city.slug() + "/home?variant=-1", null).status());
    }

    @Test
    void realPhotosComeBeforeStandInsInEverySection() throws Exception {
        City city = newCity("hpho");
        slot(city, event(city).at(in(Duration.ofDays(50))).save(), 0, -1, 5);
        UUID standIn = media(true);
        UUID big = event(city).at(in(Duration.ofDays(20))).counts(40, 0, 0, 0).save();
        UUID photographed = event(city).at(in(Duration.ofDays(20))).counts(2, 0, 0, 0).save();
        db.update("UPDATE irl.events SET cover_media_id = :m WHERE id = :e", Db.p("m", standIn, "e", big));
        db.update("UPDATE irl.events SET cover_media_id = :m WHERE id = :e", Db.p("m", media(false), "e", photographed));
        UUID busy = venue(city, "Busy Cafe", city.lat(), city.lng(), "cafe", 0.9);
        UUID pretty = venue(city, "Pretty Cafe", city.lat(), city.lng(), "cafe", 0.1);
        UUID visited = venue(city, "Visited Cafe", city.lat(), city.lng(), "cafe", 0.05);
        db.update("UPDATE irl.venues SET cover_media_id = :m WHERE id = :v", Db.p("m", standIn, "v", busy));
        db.update("UPDATE irl.venues SET cover_media_id = :m WHERE id = :v", Db.p("m", media(false), "v", pretty));
        db.update("INSERT INTO irl.venue_photos (media_id, venue_id, user_id) VALUES (:m, :v, :u)", Db.p("m", media(false), "v", visited, "u", newUser("visitor").id()));
        JsonNode feed = feed(city, "", null);
        assertEquals(List.of(photographed.toString(), big.toString()), itemIds(feed, "popular-near-you"));
        assertEquals(List.of(pretty.toString(), visited.toString(), busy.toString()), itemIds(feed, "popular-hangouts"));
        assertFalse(section(feed, "popular-near-you").get("items").get(0).get("cover").get("representative").asBoolean());
        db.update("DELETE FROM irl.featured_slots WHERE city_id = :c", Db.p("c", city.id()));
        assertEquals(List.of(photographed.toString()), itemIds(feed(city, "", null), "featured"), "the hero prefers a real photo");
    }

    private UUID media(boolean standIn) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.media_assets (id, width, height, bytes, sha256, object_keys, stock) VALUES (:id, 4, 3, 1, :sha, "
                        + "CAST('{\"sm\":\"a-sm.jpg\",\"md\":\"a-md.jpg\",\"lg\":\"a-lg.jpg\"}' AS jsonb), :stock)",
                Db.p("id", id, "sha", id.toString(), "stock", standIn));
        return id;
    }

    @Test
    void newThisWeekListsRecentlyPublishedEvents() throws Exception {
        City city = newCity("hnew");
        slot(city, event(city).at(in(Duration.ofDays(50))).save(), 0, -1, 5);
        UUID fresh = event(city).at(in(Duration.ofDays(20))).published(Instant.now().minus(Duration.ofDays(2))).save();
        event(city).at(in(Duration.ofDays(20))).save(); // published ten days ago
        event(city).suggestion().published(Instant.now()).save(); // an idea is not news
        JsonNode feed = feed(city, "", null);
        assertEquals(List.of(fresh.toString()), itemIds(feed, "new-this-week"));
        assertEquals("New this week", section(feed, "new-this-week").get("title").asText());
    }

    @Test
    void thisWeekendSectionFollowsTheCityClock() throws Exception {
        City city = newCity("hwk");
        slot(city, event(city).at(in(Duration.ofDays(30))).save(), 0, -1, 5);
        var window = app.irlaround.api.events.Windows.weekend(Instant.now(), IST);
        UUID inside = event(city).at(window.end().minus(Duration.ofMinutes(5))).save();
        UUID after = event(city).at(window.end().plus(Duration.ofMinutes(5))).save();
        JsonNode feed = feed(city, "", null);
        // on Sunday it is already listed under "happening today", and nothing is listed twice
        assertTrue(itemIds(feed, "this-weekend").contains(inside.toString()) || itemIds(feed, "happening-today").contains(inside.toString()));
        assertFalse(itemIds(feed, "this-weekend").contains(after.toString()));
    }

    @Test
    void activeFeaturedSlotsWinAndHiddenOrExpiredOnesAreSkipped() throws Exception {
        City city = newCity("hfea");
        UUID a = event(city).at(in(Duration.ofDays(30))).save();
        UUID b = event(city).at(in(Duration.ofDays(31))).save();
        UUID expired = event(city).at(in(Duration.ofDays(32))).save();
        UUID unlisted = event(city).visibility("unlisted").save();
        UUID top = event(city).at(in(Duration.ofHours(1))).counts(50, 0, 0, 0).save();
        slot(city, b, 1, -1, 5);
        slot(city, a, 0, -1, 5);
        slot(city, expired, 0, -10, -1);
        slot(city, unlisted, 2, -1, 5);
        assertEquals(List.of(a.toString(), b.toString()), itemIds(feed(city, "", null), "featured"), "by slot position");
        db.update("DELETE FROM irl.featured_slots WHERE city_id = :c", Db.p("c", city.id()));
        assertEquals(List.of(top.toString()), itemIds(feed(city, "", null), "featured"));
    }

    private void slot(City city, UUID event, int position, int fromDays, int toDays) {
        db.update("INSERT INTO irl.featured_slots (city_id, event_id, position, starts_at, ends_at) VALUES (:c, :e, :p, now() + (:f || ' days')::interval, now() + (:t || ' days')::interval)",
                Db.p("c", city.id(), "e", event, "p", position, "f", String.valueOf(fromDays), "t", String.valueOf(toDays)));
    }

    @Test
    void popularNearYouUsesTheRadiusWhenCoordinatesAreSent() throws Exception {
        City city = newCity("hnear");
        slot(city, event(city).at(in(Duration.ofDays(50))).save(), 0, -1, 5);
        UUID close = event(city).at(in(Duration.ofDays(20))).counts(1, 0, 0, 0).save();
        UUID far = event(city).at(in(Duration.ofDays(20))).where(city.lat() + 0.4, city.lng()).counts(30, 0, 0, 0).save();
        JsonNode feed = feed(city, "?lat=" + city.lat() + "&lng=" + city.lng(), null);
        assertEquals(List.of(close.toString()), itemIds(feed, "popular-near-you"));
        assertEquals("Popular near you", section(feed, "popular-near-you").get("title").asText());
        assertEquals(0.0, section(feed, "popular-near-you").get("items").get(0).get("distanceKm").asDouble(), 0.1);
        assertEquals(List.of(far.toString(), close.toString()), itemIds(feed(city, "?lat=" + city.lat() + "&lng=" + city.lng() + "&radiusKm=100", null), "popular-near-you"));
        var response = get("/v1/cities/" + city.slug() + "/home?lat=" + city.lat() + "&lng=" + city.lng(), null);
        assertEquals("private, no-store", response.header("Cache-Control"));
        assertEquals(400, get("/v1/cities/" + city.slug() + "/home?lat=95&lng=0", null).status());
    }

    @Test
    void signedInViewersGetFriendsAndInterestSectionsWithoutBlockedAuthors() throws Exception {
        City city = newCity("hme");
        TestUser ana = newUser("ana");
        TestUser friend = newUser("friend");
        TestUser privateFriend = newUser("shy");
        TestUser troll = newUser("troll");
        friends(ana, friend);
        friends(ana, privateFriend);
        setProfile(privateFriend, "public", "private");
        List<String> interests = db.column("SELECT DISTINCT ON (category_id) id FROM irl.interests WHERE category_id IN ('comedy', 'music-concerts') ORDER BY category_id, id", Db.p(), String.class);
        for (String interest : interests) db.update("INSERT INTO irl.user_interests (user_id, interest_id) VALUES (:u, :i)", Db.p("u", ana.id(), "i", interest));
        slot(city, event(city).category("sports-fitness").at(in(Duration.ofDays(50))).save(), 0, -1, 5);
        UUID liked = event(city).category("comedy").at(in(Duration.ofDays(20))).save();
        UUID followed = event(city).category("food-cafes").at(in(Duration.ofDays(20))).save();
        UUID shy = event(city).category("food-cafes").at(in(Duration.ofDays(20))).save();
        UUID trolls = event(city).category("comedy").by(troll).at(in(Duration.ofDays(20))).save();
        attend(followed, friend, "interested");
        attend(shy, privateFriend, "going");
        block(ana, troll);
        JsonNode feed = feed(city, "", ana);
        assertEquals(List.of(followed.toString()), itemIds(feed, "friends-interested"));
        assertEquals(1, section(feed, "friends-interested").get("items").get(0).get("friendsGoing").get("count").asInt());
        String comedyInterest = db.value("SELECT id FROM irl.interests WHERE category_id = 'comedy' AND id IN (:i)", Db.p("i", interests), String.class);
        assertEquals(List.of(liked.toString()), itemIds(feed, "interest-" + comedyInterest));
        for (JsonNode s : feed.get("sections")) assertFalse(texts(s.get("items"), null).toString().contains(trolls.toString()), s.get("id").asText());
        assertNotNull(section(feed, "featured").get("items").get(0).get("me").get("saved"));
        assertTrue(texts(feed(city, "", null).get("sections"), "id").stream().noneMatch(id -> id.startsWith("interest-") || id.equals("friends-interested")));
        var response = get("/v1/cities/" + city.slug() + "/home", ana);
        assertEquals("private, no-store", response.header("Cache-Control"));
        assertTrue(get("/v1/cities/" + city.slug() + "/home", null).header("Cache-Control").startsWith("public"));
    }

    @Test
    void aSparseCityIsFilledWithPlacesAndCuratedSuggestionsAndSaysSo() throws Exception {
        City city = newCity("hsparse");
        UUID idea = event(city).suggestion().title("Sunrise walk idea").save();
        UUID hall = venue(city, "Quiet Park", city.lat(), city.lng(), "park", 0.8);
        venue(city, "Hidden Spot", city.lat(), city.lng(), "park", 0.99, "hidden", "user");
        JsonNode feed = feed(city, "", null);
        assertTrue(feed.get("curatedOnly").asBoolean());
        assertEquals(List.of("categories", "curated-suggestions", "popular-hangouts"), texts(feed.get("sections"), "id"), "the one park is listed once");
        assertEquals(List.of(idea.toString()), itemIds(feed, "curated-suggestions"));
        assertEquals("suggestion", section(feed, "curated-suggestions").get("items").get(0).get("confidence").asText());
        assertEquals("Ideas for you", section(feed, "curated-suggestions").get("title").asText());
        assertTrue(section(feed, "curated-suggestions").get("subtitle").isNull());
        assertEquals(List.of(hall.toString()), itemIds(feed, "popular-hangouts"));
        assertEquals("park", section(feed, "popular-hangouts").get("items").get(0).get("venueType").asText());
    }

    @Test
    void anEmptyCityStillRendersAndHiddenOrUnknownCitiesDoNot() throws Exception {
        City city = newCity("hempty");
        JsonNode feed = feed(city, "", null);
        assertEquals(List.of("categories"), texts(feed.get("sections"), "id"));
        assertTrue(feed.get("curatedOnly").asBoolean());
        db.update("UPDATE irl.cities SET status = 'coming_soon' WHERE id = :c", Db.p("c", city.id()));
        assertEquals(200, get("/v1/cities/" + city.slug() + "/home", null).status());
        db.update("UPDATE irl.cities SET status = 'hidden' WHERE id = :c", Db.p("c", city.id()));
        assertEquals(404, get("/v1/cities/" + city.slug() + "/home", null).status());
        assertEquals(404, get("/v1/cities/nowhere/home", null).status());
    }

    @Test
    void hindiRequestsGetHindiTitlesAndReasons() throws Exception {
        City city = newCity("hhin");
        for (int i = 0; i < 3; i++) event(city).at(in(Duration.ofHours(1))).counts(0, 0, 2, 0).save();
        var response = call(MockMvcRequestBuilders.get("/v1/cities/" + city.slug() + "/home").header("Accept-Language", "hi"), null, null);
        JsonNode feed = response.json();
        assertEquals("ख़ास चुनिंदा", section(feed, "featured").get("title").asText());
        assertTrue(texts(section(feed, "featured").get("items").get(0).get("reasons"), null).contains("2 लोग जा रहे हैं"), response.body());
        assertEquals("अपनी पसंद चुनिए", section(feed, "categories").get("title").asText());
        String hindiName = db.value("SELECT name_hi FROM irl.categories WHERE id = 'music-concerts'", Db.p(), String.class);
        assertTrue(texts(section(feed, "categories").get("items"), "name").contains(hindiName));
    }

    @Test
    void sectionsFromOtherModulesAreMergedByPositionAndAFailureDoesNotBreakTheFeed() throws Exception {
        City city = newCity("hprov");
        venue(city, "Provider Park", city.lat(), city.lng(), "park", 0.5);
        event(city).suggestion().save();
        providerCity = city.slug();
        try {
            JsonNode feed = feed(city, "", null);
            List<String> ids = texts(feed.get("sections"), "id");
            assertEquals("going-this-weekend", ids.get(0), "position 150 comes before the categories at 200: " + ids);
            assertEquals("viewer", ids.get(ids.size() - 1));
            assertFalse(ids.contains("empty"));
            assertEquals(12, section(feed, "going-this-weekend").get("items").size(), "provider sections are capped too");
            assertEquals("anonymous", section(feed, "viewer").get("title").asText());
            TestUser ana = newUser("ana");
            JsonNode mine = feed(city, "?lat=" + city.lat() + "&lng=" + city.lng(), ana);
            assertEquals(ana.id().toString(), section(mine, "viewer").get("title").asText());
            assertEquals(city.lat(), section(mine, "viewer").get("items").get(0).get("lat").asDouble(), 1e-6);
        } finally {
            providerCity = "";
        }
    }

    @Test
    void communitiesAndPlansComeFromTheSocialModuleWithItsVisibilityRules() throws Exception {
        City city = newCity("hsoc");
        TestUser ana = newUser("ana");
        TestUser friend = newUser("friend");
        TestUser stranger = newUser("stranger");
        TestUser blocked = newUser("blocked");
        friends(ana, friend);
        friends(ana, blocked);
        block(blocked, ana);
        UUID open = community(city, "public", null);
        community(city, "private", null);
        UUID blockedOwner = community(city, "public", blocked);
        UUID friendsPlan = plan(city, friend, "voting");
        UUID myPlan = plan(city, ana, "voting");
        plan(city, stranger, "voting");
        plan(city, friend, "cancelled");
        plan(city, blocked, "voting");
        JsonNode feed = feed(city, "", ana);
        assertEquals(List.of(open.toString()), itemIds(feed, "communities"), "private and blocked owners excluded");
        assertEquals(java.util.Set.of(friendsPlan.toString(), myPlan.toString()), java.util.Set.copyOf(itemIds(feed, "spontaneous-plans")));
        JsonNode anonymous = feed(city, "", null);
        assertEquals(java.util.Set.of(open.toString(), blockedOwner.toString()), java.util.Set.copyOf(itemIds(anonymous, "communities")));
        assertEquals(List.of(), itemIds(anonymous, "spontaneous-plans"));
    }

    private UUID community(City city, String visibility, TestUser owner) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.communities (id, city_id, slug, name, visibility, owner_id) VALUES (:id, :c, :slug, 'Some Circle', :v, :o)",
                Db.p("id", id, "c", city.id(), "slug", "c-" + Text.random("abcdefghjkmnpqrstuvwxyz", 10), "v", visibility, "o", owner == null ? null : owner.id()));
        return id;
    }

    private UUID plan(City city, TestUser creator, String status) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.squad_plans (id, creator_id, city_id, title, status, share_token) VALUES (:id, :u, :c, 'Some plan', :s, :t)",
                Db.p("id", id, "u", creator.id(), "c", city.id(), "s", status, "t", Text.random("abcdefghjkmnpqrstuvwxyz", 24)));
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role, status) VALUES (:p, :u, 'host', 'joined')", Db.p("p", id, "u", creator.id()));
        return id;
    }

    @Test
    void publishedCollectionsAreListed() throws Exception {
        City city = newCity("hcol");
        db.update("INSERT INTO irl.curated_collections (city_id, slug, title, subtitle, status, position) VALUES (:c, 'monsoon', 'Monsoon picks', 'Stay dry', 'published', 0)", Db.p("c", city.id()));
        db.update("INSERT INTO irl.curated_collections (city_id, slug, title, status) VALUES (:c, 'secret', 'Draft picks', 'draft')", Db.p("c", city.id()));
        JsonNode feed = feed(city, "", null);
        assertEquals(List.of("monsoon"), texts(section(feed, "collections").get("items"), "slug"));
    }

    @Test
    void aPublishedCollectionListsItsPublicItemsInOrder() throws Exception {
        City city = newCity("hcit");
        TestUser viewer = newUser("viewer");
        TestUser troll = newUser("troll");
        TestUser staff = newUser("mod", "moderator");
        UUID event = event(city).title("Listed gig").save();
        UUID pending = event(city).status("pending_review").save();
        UUID hall = venue(city, "Collection Hall", city.lat(), city.lng(), "theatre", 0.5);
        UUID closed = venue(city, "Hidden Hall", city.lat(), city.lng(), "theatre", 0.5, "hidden", "user");
        UUID open = community(city, "public", null);
        UUID secret = community(city, "private", null);
        UUID trolls = community(city, "public", troll);
        UUID id = collection(city, "published");
        int position = 0;
        for (var item : List.of(java.util.Map.entry("community", trolls), java.util.Map.entry("venue", hall), java.util.Map.entry("event", pending),
                java.util.Map.entry("event", event), java.util.Map.entry("community", secret), java.util.Map.entry("venue", closed),
                java.util.Map.entry("community", open))) {
            db.update("INSERT INTO irl.curated_collection_items (collection_id, item_type, item_id, position) VALUES (:c, :t, :i, :p)",
                    Db.p("c", id, "t", item.getKey(), "i", item.getValue(), "p", position++));
        }

        var anonymous = get("/v1/collections/" + id, null);
        assertEquals(200, anonymous.status(), anonymous.body());
        assertEquals("public, max-age=30, stale-while-revalidate=120", anonymous.header("Cache-Control"));
        JsonNode body = anonymous.json();
        assertEquals(city.slug(), body.get("citySlug").asText());
        assertEquals("Monsoon picks", body.get("title").asText());
        assertEquals(List.of("community", "venue", "event", "community"), texts(body.get("items"), "type"));
        assertEquals(trolls.toString(), body.at("/items/0/community/id").asText());
        assertEquals(hall.toString(), body.at("/items/1/venue/id").asText());
        assertEquals("Listed gig", body.at("/items/2/event/title").asText());
        assertEquals(open.toString(), body.at("/items/3/community/id").asText());
        assertFalse(body.at("/items/2").has("venue"), "only the matching field is present");
        assertEquals(4, get("/v1/collections/" + id, staff).json().get("items").size(), "staff see what the public sees");

        block(viewer, troll);
        assertEquals(List.of("venue", "event", "community"), texts(get("/v1/collections/" + id, viewer).json().get("items"), "type"));

        assertEquals(404, get("/v1/collections/" + collection(city, "draft"), staff).status());
        assertEquals(404, get("/v1/collections/" + UUID.randomUUID(), null).status());
        db.update("UPDATE irl.cities SET status = 'hidden' WHERE id = :c", Db.p("c", city.id()));
        assertEquals(404, get("/v1/collections/" + id, null).status());
    }

    private UUID collection(City city, String status) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.curated_collections (id, city_id, slug, title, status) VALUES (:id, :c, :s, 'Monsoon picks', :st)",
                Db.p("id", id, "c", city.id(), "s", "k-" + Text.random("abcdefghjkmnpqrstuvwxyz", 10), "st", status));
        return id;
    }
}
