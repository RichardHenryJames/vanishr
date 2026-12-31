package app.irlaround.api.places.osm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.places.osm.CityArea.Candidate;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** The cleaning and mapping rules, against a recorded Overpass response (src/test/resources/places/overpass-blr-sample.json) and hand-made tags. */
class OsmCleanerTest {
    static final CityArea BLR = new CityArea(UUID.randomUUID(), "blr", "Asia/Kolkata", 12.9716, 77.5946, 40);
    static final Map<String, String> CATEGORIES = Map.ofEntries(Map.entry("restaurant", "food-cafes"), Map.entry("cafe", "food-cafes"), Map.entry("bar", "nightlife"),
            Map.entry("pub", "nightlife"), Map.entry("brewery", "nightlife"), Map.entry("park", "free-activities"), Map.entry("lake", "travel-outdoors"),
            Map.entry("heritage", "art-culture"), Map.entry("fast_food", "food-cafes"), Map.entry("street_food", "food-cafes"), Map.entry("dessert", "food-cafes"));
    static final OsmCleaner CLEANER = new OsmCleaner(CATEGORIES);
    static final Map<String, OsmElement> BY_NAME = new HashMap<>();
    static List<OsmElement> fixture;

    @BeforeAll
    static void load() throws IOException {
        try (InputStream in = OsmCleanerTest.class.getResourceAsStream("/places/overpass-blr-sample.json")) {
            fixture = OsmDataset.read(in, new ObjectMapper()).elements();
        }
        for (OsmElement e : fixture) {
            String name = e.tag("name:en") != null ? e.tag("name:en") : e.tag("name");
            if (name != null) BY_NAME.putIfAbsent(name, e);
        }
    }

    static OsmCleaner.Result clean(String name) {
        OsmElement element = BY_NAME.get(name);
        assertNotNull(element, "fixture has no element named " + name);
        return CLEANER.clean(element, BLR);
    }

    static OsmCleaner.Result clean(Map<String, String> tags) {
        return CLEANER.clean(new OsmElement("node", 1, 12.97, 77.59, tags.size(), tags), BLR);
    }

    @Test
    void mapsTagsToTheVenueTypeKindAndCategoryOfTheTable() {
        record Case(Map<String, String> tags, String type, String kind, String group) { }
        List<Case> cases = List.of(
                new Case(Map.of("amenity", "restaurant", "name", "A1"), "restaurant", "venue", "restaurants"),
                new Case(Map.of("amenity", "cafe", "name", "A1"), "cafe", "venue", "cafes"),
                new Case(Map.of("amenity", "fast_food", "name", "A1"), "fast_food", "venue", "quick_bites"),
                new Case(Map.of("amenity", "fast_food", "cuisine", "street_food;chaat", "name", "A1"), "street_food", "venue", "quick_bites"),
                new Case(Map.of("amenity", "ice_cream", "name", "A1"), "dessert", "venue", "quick_bites"),
                new Case(Map.of("shop", "bakery", "name", "A1"), "dessert", "venue", "quick_bites"),
                new Case(Map.of("amenity", "bar", "name", "A1"), "bar", "venue", "nightlife"),
                new Case(Map.of("amenity", "pub", "name", "A1"), "pub", "venue", "nightlife"),
                new Case(Map.of("amenity", "pub", "microbrewery", "yes", "name", "A1"), "brewery", "venue", "nightlife"),
                new Case(Map.of("craft", "brewery", "name", "A1"), "brewery", "venue", "nightlife"),
                new Case(Map.of("amenity", "biergarten", "name", "A1"), "pub", "venue", "nightlife"),
                new Case(Map.of("amenity", "nightclub", "name", "A1"), "nightclub", "venue", "nightlife"),
                new Case(Map.of("leisure", "park", "name", "A1"), "park", "outdoor", "parks"),
                new Case(Map.of("leisure", "garden", "name", "A1"), "garden", "outdoor", "garden"),
                new Case(Map.of("leisure", "nature_reserve", "name", "A1"), "trail", "outdoor", "trail"),
                new Case(Map.of("natural", "beach", "name", "A1"), "beach", "outdoor", "beach"),
                new Case(Map.of("tourism", "viewpoint", "name", "A1"), "viewpoint", "outdoor", "viewpoint"),
                new Case(Map.of("natural", "water", "water", "lake", "name", "A1"), "lake", "outdoor", "lake"),
                new Case(Map.of("natural", "water", "water", "reservoir", "name", "A1"), "lake", "outdoor", "lake"),
                new Case(Map.of("tourism", "museum", "name", "A1"), "museum", "venue", "museum"),
                new Case(Map.of("tourism", "gallery", "name", "A1"), "art_gallery", "venue", "art_gallery"),
                new Case(Map.of("amenity", "arts_centre", "name", "A1"), "art_gallery", "venue", "art_gallery"),
                new Case(Map.of("amenity", "theatre", "name", "A1"), "theatre", "venue", "theatre"),
                new Case(Map.of("amenity", "cinema", "name", "A1"), "cinema", "venue", "cinema"),
                new Case(Map.of("historic", "fort", "name", "A1"), "heritage", "landmark", "heritage"),
                new Case(Map.of("historic", "monument", "name", "A1"), "heritage", "landmark", "heritage"),
                new Case(Map.of("tourism", "attraction", "historic", "memorial", "name", "A1"), "heritage", "landmark", "heritage"),
                new Case(Map.of("amenity", "marketplace", "name", "A1"), "market", "venue", "market"),
                new Case(Map.of("shop", "mall", "name", "A1"), "mall", "venue", "mall"),
                new Case(Map.of("leisure", "bowling_alley", "name", "A1"), "bowling", "venue", "bowling"),
                new Case(Map.of("leisure", "amusement_arcade", "name", "A1"), "arcade", "venue", "arcade"),
                new Case(Map.of("leisure", "trampoline_park", "name", "A1"), "arcade", "venue", "arcade"),
                new Case(Map.of("leisure", "stadium", "name", "A1"), "sports_venue", "venue", "sports_venue"),
                new Case(Map.of("leisure", "water_park", "name", "A1"), "amusement", "venue", "amusement"),
                new Case(Map.of("tourism", "zoo", "name", "A1"), "amusement", "venue", "amusement"),
                new Case(Map.of("tourism", "attraction", "historic", "monument", "name", "A1"), "heritage", "landmark", "heritage"),
                new Case(Map.of("tourism", "attraction", "name", "A1"), "other", "landmark", "other"),
                new Case(Map.of("shop", "books", "name", "A1"), "bookstore", "venue", "bookstore"),
                new Case(Map.of("amenity", "coworking_space", "name", "A1"), "coworking", "venue", "coworking"));
        for (Case c : cases) {
            PlaceTypes.Classified classified = PlaceTypes.classify(c.tags());
            assertNotNull(classified, c.tags().toString());
            assertEquals(c.type(), classified.venueType(), c.tags().toString());
            assertEquals(c.kind(), classified.kind(), c.tags().toString());
            assertEquals(c.group(), classified.group(), c.tags().toString());
        }
        assertEquals(List.of("food-cafes"), clean(Map.of("amenity", "cafe", "name", "Bean There")).candidate().categoryIds());
        assertEquals(List.of("nightlife"), clean(Map.of("amenity", "bar", "name", "Hop On")).candidate().categoryIds());
        assertEquals(List.of(), clean(Map.of("tourism", "attraction", "name", "Selfie Wall")).candidate().categoryIds(), "'other' has no category");
    }

    @Test
    void skipsWhatIsNotAnUsablePlace() {
        OsmElement unnamed = fixture.stream().filter(e -> e.tag("name") == null && "cafe".equals(e.tag("amenity"))).findFirst().orElseThrow();
        assertEquals(OsmCleaner.Skip.NO_NAME, CLEANER.clean(unnamed, BLR).skip());
        assertEquals(OsmCleaner.Skip.CLOSED_OR_PRIVATE, clean("Closed For Good").skip());
        assertEquals(OsmCleaner.Skip.CLOSED_OR_PRIVATE, clean("Gone Grill").skip());
        assertEquals(OsmCleaner.Skip.CLOSED_OR_PRIVATE, clean("Members Only Mess").skip());
        assertEquals(OsmCleaner.Skip.CLOSED_OR_PRIVATE, clean("Pulled Down Pizzeria").skip());
        assertEquals(OsmCleaner.Skip.OUTSIDE_AREA, clean("Too Far Away Dhaba").skip());
        assertEquals(OsmCleaner.Skip.NOT_A_PLACE, clean("Tiny Pond").skip(), "only lakes and reservoirs");
        assertEquals(OsmCleaner.Skip.NOT_A_PLACE, clean("Public Toilets").skip());
        assertEquals(OsmCleaner.Skip.NO_NAME, clean("X").skip(), "one character is not a name");
        assertEquals(OsmCleaner.Skip.NO_NAME, clean("12345").skip(), "a name needs letters");
        assertEquals(OsmCleaner.Skip.NO_NAME, clean(Map.of("shop", "bakery")).skip(), "unnamed bakeries are not imported");
        assertEquals(OsmCleaner.Skip.BAD_COORDINATES, CLEANER.clean(new OsmElement("node", 2, 0, 0, 2, Map.of("amenity", "cafe", "name", "Null Island Cafe")), BLR).skip());
        assertEquals(OsmCleaner.Skip.BAD_COORDINATES, CLEANER.clean(new OsmElement("node", 3, 91, 77, 2, Map.of("amenity", "cafe", "name", "Off The Globe")), BLR).skip());
    }

    @Test
    void prefersTheEnglishNameAndKeepsTheLocalNameInTheDescription() {
        Candidate both = clean("Coffee House Kannada").candidate();
        assertEquals("Coffee House Kannada", both.name());
        assertEquals("ಕಾಫಿ ಮನೆ", both.description());
        Candidate hindiOnly = clean("रसोई घर").candidate();
        assertEquals("रसोई घर", hindiOnly.name());
        assertNull(hindiOnly.description());
    }

    @Test
    void phoneNumbersAndEmailAddressesAreNeverKeptAndFreeTextIsScrubbed() {
        Candidate heavy = byNamePrefix("Contact Heavy Kitchen", null);
        for (String value : new String[]{heavy.name(), heavy.description(), heavy.address(), heavy.locality(), heavy.website(), heavy.cuisine(), heavy.openingHours()}) {
            if (value == null) continue;
            assertFalse(value.contains("@"), value);
            assertFalse(value.matches(".*\\d{5}.*"), value);
            assertFalse(value.contains("example.invalid"), value);
        }
        assertEquals("Contact Heavy Kitchen Call", heavy.name());
        assertEquals("Family run. Call or mail or see", heavy.description());
        assertEquals("https://contactheavy.example/", heavy.website());
        assertNull(OsmCleaner.text("+91 98765 43210", 50));
        assertEquals("Ask", OsmCleaner.text("Ask 080-2345-6789", 50));
        assertEquals("Tea", OsmCleaner.text("Tea chai@example.invalid", 50));
        assertEquals("Menu", OsmCleaner.text("Menu www.example.invalid/menu", 50));
    }

    @Test
    void onlyHttpsWebsitesAreKeptAndUnsafeOnesDropped() {
        assertNull(byNamePrefix("Secure Site Kitchen", null).website(), "http links are dropped");
        assertEquals("https://twinbrew.example/", byNamePrefix("Twin Brew Cafe", "https://twinbrew.example/").website());
        assertNull(OsmCleaner.website("http://plain.example/"));
        assertNull(OsmCleaner.website("https://user:pass@secret.example/"));
        assertNull(OsmCleaner.website("https://localhost/"), "needs a real host name");
        assertNull(OsmCleaner.website("https://" + "a".repeat(200) + ".example/"), "longer than the 200 character column");
        assertNull(OsmCleaner.website("ftp://files.example/"));
        assertNull(OsmCleaner.website("not a url"));
        assertEquals("https://ok.example/path?x=1", OsmCleaner.website("https://ok.example/path?x=1"));
    }

    @Test
    void controlCharactersAreStrippedButIndicJoinersSurvive() {
        assertEquals("Control Char Cafe", byNamePrefix("Control", null).name());
        assertEquals("क्\u200dष", OsmCleaner.text("क्\u200dष", 20), "zero width joiner is part of Indic scripts");
        assertEquals("a b", OsmCleaner.text("a\u0000\u0007b", 20));
        assertEquals("ab", OsmCleaner.text("  ab\u202e ", 20));
    }

    @Test
    void buildsAddressesAndLocalitiesFromAddrTags() {
        Candidate church = clean("रसोई घर").candidate();
        assertEquals("12, Church Street, Bengaluru 560001", church.address());
        assertNull(church.locality());
        assertEquals("Shivajinagar", byNamePrefix("Control", null).locality());
        assertNull(OsmCleaner.address(Map.of("addr:city", "Bengaluru", "addr:postcode", "560001")), "a city alone is not an address");
        assertEquals("Tower B, 4, MG Road", OsmCleaner.address(Map.of("addr:housename", "Tower B", "addr:housenumber", "4", "addr:street", "MG Road")));
    }

    @Test
    void tidiesTheCuisineList() {
        assertEquals("South Indian, Coffee Shop, Tiffin", clean("Coffee House Kannada").candidate().cuisine());
        assertEquals("Burger", OsmCleaner.cuisine("burger"));
        assertNull(OsmCleaner.cuisine(null));
    }

    @Test
    void wayAndRelationCentresAreUsed() {
        Candidate park = clean("Lakeside Green").candidate();
        assertEquals("park", park.venueType());
        assertEquals(12.978, park.lat(), 1e-9);
        assertTrue(park.osmRef().startsWith("way/"));
        assertTrue(clean("Reflection Lake").candidate().osmRef().startsWith("relation/"));
    }

    @Test
    void tagsAloneAreNotTrusted() {
        assertEquals("brewery", PlaceTypes.classify(Map.of("amenity", "restaurant", "name", "Toit Brewpub")).venueType());
        assertEquals("cafe", PlaceTypes.classify(Map.of("amenity", "restaurant", "cuisine", "coffee_shop", "name", "Third Wave")).venueType());
        assertEquals("dessert", PlaceTypes.classify(Map.of("amenity", "restaurant", "name", "Sharma Sweets")).venueType());
        assertEquals("restaurant", PlaceTypes.classify(Map.of("amenity", "restaurant", "name", "Sharma Sweets and Restaurant")).venueType());
        assertNull(PlaceTypes.classify(Map.of("amenity", "bar", "name", "Raj Wine Shop")), "a liquor store is not a bar");
        assertEquals("cinema", PlaceTypes.classify(Map.of("amenity", "theatre", "name", "PVR Cinemas")).venueType());
        assertNull(PlaceTypes.classify(Map.of("amenity", "place_of_worship", "name", "Street Shrine")));
        assertEquals("heritage", PlaceTypes.classify(Map.of("amenity", "place_of_worship", "name", "Old Temple", "wikidata", "Q1")).venueType());
        assertEquals("trail", PlaceTypes.classify(Map.of("tourism", "attraction", "name", "Hundru Falls")).venueType());
        assertNull(PlaceTypes.classify(Map.of("tourism", "attraction", "name", "City Circle")));
        assertEquals("comedy_club", PlaceTypes.classify(Map.of("amenity", "theatre", "name", "The Comedy Theatre")).venueType());
        assertEquals("live_music", PlaceTypes.classify(Map.of("amenity", "music_venue", "name", "Blue Note")).venueType());
    }

    @Test
    void leavesOutWhatNobodyWouldMeetAt() {
        assertEquals(OsmCleaner.Skip.GENERIC_NAME, clean(Map.of("leisure", "park", "name", "BBMP Park")).skip());
        assertEquals(OsmCleaner.Skip.NOT_A_HANGOUT, clean(Map.of("leisure", "park", "name", "Manyata Tech Park")).skip());
        assertEquals(OsmCleaner.Skip.NOT_A_HANGOUT, clean(Map.of("leisure", "sports_centre", "name", "Iron Gym")).skip());
        assertEquals(OsmCleaner.Skip.CLOSED_OR_PRIVATE, clean(Map.of("amenity", "cinema", "name", "Maya CINEMA -CLOSED")).skip());
        Box tiny = new Box(12.97000, 77.59000, 12.97020, 77.59020);                                     // about 500 square metres
        OsmElement lawn = new OsmElement("way", 9, 12.97, 77.59, 2, Map.of("leisure", "park", "name", "Lotus Lawn"), tiny);
        assertEquals(OsmCleaner.Skip.TOO_SMALL, CLEANER.clean(lawn, BLR).skip());
    }

    @Test
    void popularityRichnessFollowsTheDocumentedWeights() {
        Map<String, String> tags = new LinkedHashMap<>();
        assertEquals(0.0, Popularity.richness(tags, 0), 1e-9);
        tags.put("wikidata", "Q1");
        assertEquals(0.35, Popularity.richness(tags, 0), 1e-9);
        tags.put("wikipedia", "en:X");
        assertEquals(0.35, Popularity.richness(tags, 0), 1e-9, "wikidata and wikipedia count once");
        tags.put("website", "https://x.example");
        tags.put("opening_hours", "24/7");
        tags.put("cuisine", "indian");
        tags.put("brand", "B");
        assertEquals(0.35 + 0.10 + 0.05 + 0.05 + 0.10, Popularity.richness(tags, 0), 1e-9);
        tags.put("stars", "4");
        tags.put("outdoor_seating", "yes");
        tags.put("wheelchair", "no");
        tags.put("internet_access", "wlan");
        tags.put("reservation", "yes");
        assertEquals(0.65 + 0.02 * 4, Popularity.richness(tags, 0), 1e-9, "'no' does not count");
        assertEquals(0.65 + 0.08 + 0.15, Popularity.richness(tags, 40), 1e-9, "tag count adds 0.01 each, at most 15");
        assertEquals(1.0, Popularity.score(0.95, "heritage"), 1e-9, "the score is capped at 1");
        assertEquals(0.5 + 0.2 * 0.5, Popularity.score(0.5, "cafe"), 1e-9);
        assertEquals(0.7 * 1.0 + 0.3 * 0.5, Popularity.popularity(1.0, "cafe"), 1e-9);
    }

    private static Candidate byNamePrefix(String prefix, String website) {
        for (OsmElement e : fixture) {
            String name = e.tag("name:en") != null ? e.tag("name:en") : e.tag("name");
            if (name == null || !name.startsWith(prefix)) continue;
            if (website != null && !website.equals(e.tag("website"))) continue;
            OsmCleaner.Result result = CLEANER.clean(e, BLR);
            if (result.candidate() != null) return result.candidate();
        }
        throw new AssertionError("No usable fixture element starting with " + prefix);
    }
}
