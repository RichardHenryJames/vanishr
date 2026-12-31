package app.irlaround.api.places.osm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.places.PlacesIntegrationTest;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;

/** The importer against a recorded Overpass response and a real PostGIS database: mapping, cleaning, idempotency and the rules that protect people's edits. */
class OsmImporterTest extends PlacesIntegrationTest {
    @Autowired OsmImporter importer;
    @Autowired CityRegistry registry;
    @Autowired ObjectMapper objectMapper;

    List<OsmElement> fixture() throws IOException {
        try (InputStream in = OsmImporterTest.class.getResourceAsStream("/places/overpass-blr-sample.json")) {
            return OsmDataset.read(in, objectMapper).elements();
        }
    }

    /** osm_ref is unique across cities, so every test starts without the places an earlier test imported from the same recording. */
    @BeforeEach
    void forgetEarlierImports() throws IOException {
        db.update("DELETE FROM irl.venues WHERE osm_ref IN (:refs)", Db.p("refs", fixture().stream().map(OsmElement::ref).toList()));
    }

    CityArea scratchCity() {
        return importer.city(citySlug(newCity(IST))).orElseThrow();
    }

    List<Map<String, Object>> rows(CityArea city) {
        return db.list("SELECT id, name, description, address, locality, website, cuisine, opening_hours_raw, venue_type, kind, category_ids, slug, osm_ref, source, "
                        + "attribution, confidence, status, popularity, last_imported_at, updated_at, import_hidden, osm_missed_imports FROM irl.venues WHERE city_id = :c ORDER BY osm_ref",
                Db.p("c", city.id()), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (String column : List.of("id", "name", "description", "address", "locality", "website", "cuisine", "opening_hours_raw", "venue_type", "kind", "slug",
                            "osm_ref", "source", "attribution", "confidence", "status", "popularity", "last_imported_at", "updated_at", "import_hidden", "osm_missed_imports")) {
                        row.put(column, rs.getObject(column));
                    }
                    row.put("category_ids", Db.strings(rs, "category_ids"));
                    return row;
                });
    }

    Map<String, Object> row(CityArea city, String ref) {
        return rows(city).stream().filter(r -> ref.equals(r.get("osm_ref"))).findFirst().orElseThrow();
    }

    static OsmElement withTag(OsmElement e, String key, String value) {
        Map<String, String> tags = new LinkedHashMap<>(e.tags());
        tags.put(key, value);
        return new OsmElement(e.type(), e.id(), e.lat(), e.lon(), e.tagCount(), tags);
    }

    OsmElement named(List<OsmElement> elements, String name) {
        return elements.stream().filter(e -> name.equals(e.tag("name:en") != null ? e.tag("name:en") : e.tag("name"))).findFirst().orElseThrow();
    }

    @Test
    void importsTheRecordedResponseWithSourceAttributionAndMapping() throws Exception {
        CityArea city = scratchCity();
        ImportSummary summary = importer.importCity(city, fixture(), false);

        List<Map<String, Object>> rows = rows(city);
        assertEquals(summary.created(), rows.size());
        assertEquals(summary.selected(), rows.size());
        assertTrue(rows.size() > 55, "most of the recorded places are importable: " + summary);
        assertEquals(4, summary.skipped().get("no_name"), summary.toString());
        assertEquals(4, summary.skipped().get("closed_or_private"), summary.toString());
        assertEquals(1, summary.skipped().get("outside_area"), summary.toString());
        assertEquals(3, summary.skipped().get("not_a_place"), summary.toString()); // includes the Queen Victoria statue
        assertTrue(summary.duplicates() >= 1, "the Twin Brew duplicate collapses: " + summary);
        Set<String> slugs = new HashSet<>();
        for (Map<String, Object> row : rows) {
            assertEquals("osm", row.get("source"));
            assertEquals("© OpenStreetMap contributors", row.get("attribution"));
            assertEquals("confirmed", row.get("confidence"));
            assertEquals("active", row.get("status"));
            assertTrue(((String) row.get("osm_ref")).matches("(node|way|relation)/\\d+"), row.get("osm_ref").toString());
            assertTrue(((String) row.get("slug")).matches("[a-z0-9-]{2,80}"), row.get("slug").toString());
            assertTrue(slugs.add((String) row.get("slug")), "slug unique per city: " + row.get("slug"));
            double popularity = ((Number) row.get("popularity")).doubleValue();
            assertTrue(popularity >= 0 && popularity <= 1, row.get("name") + " " + popularity);
            assertEquals(false, row.get("import_hidden"));
            assertTrue(row.get("last_imported_at") != null);
        }

        Map<String, Object> pub = byName(rows, "Home Brew Pub");
        assertEquals("brewery", pub.get("venue_type"), "a pub with microbrewery=yes is a brewery");
        assertEquals(List.of("nightlife"), pub.get("category_ids"));
        assertEquals("street_food", byName(rows, "Pani Puri Corner").get("venue_type"));
        assertEquals("dessert", byName(rows, "Fresh Loaf Bakery").get("venue_type"));
        assertEquals("heritage", byName(rows, "Old Pillar").get("venue_type"));
        assertEquals("landmark", byName(rows, "Old Pillar").get("kind"));
        assertEquals("other", byName(rows, "Giant Selfie Wall").get("venue_type"));
        assertEquals(List.of(), byName(rows, "Giant Selfie Wall").get("category_ids"));
        assertEquals("lake", byName(rows, "Reflection Lake").get("venue_type"));
        assertEquals("outdoor", byName(rows, "Reflection Lake").get("kind"));
        assertEquals("Coffee House Kannada", byName(rows, "Coffee House Kannada").get("name"));
        assertEquals("ಕಾಫಿ ಮನೆ", byName(rows, "Coffee House Kannada").get("description"));
        assertEquals("South Indian, Coffee Shop, Tiffin", byName(rows, "Coffee House Kannada").get("cuisine"));
        assertEquals("market", byName(rows, "Sunday Flea").get("venue_type"));
        assertEquals("https://twinbrew.example/", byName(rows, "Twin Brew Cafe").get("website"));
        assertEquals("Mo-Su 08:00-22:00", byName(rows, "Twin Brew Cafe").get("opening_hours_raw"));
    }

    static Map<String, Object> byName(List<Map<String, Object>> rows, String name) {
        List<Map<String, Object>> found = rows.stream().filter(r -> name.equals(r.get("name"))).toList();
        assertFalse(found.isEmpty(), "no imported place named " + name);
        return found.get(0);
    }

    @Test
    void noPhoneNumberOrEmailAddressIsEverStored() throws Exception {
        CityArea city = scratchCity();
        importer.importCity(city, fixture(), false);
        for (Map<String, Object> row : rows(city)) {
            for (String column : List.of("name", "description", "address", "locality", "website", "cuisine", "opening_hours_raw")) {
                Object value = row.get(column);
                if (value == null) continue;
                String text = value.toString();
                assertFalse(text.contains("@"), column + ": " + text);
                assertFalse(text.contains("98765") || text.contains("2345 6789") || text.contains("example.invalid"), column + ": " + text);
                if (column.equals("website")) assertTrue(text.startsWith("https://"), "only https links are kept: " + text);
            }
        }
        assertEquals("Contact Heavy Kitchen Call", byName(rows(city), "Contact Heavy Kitchen Call").get("name"));
    }

    @Test
    void aDryRunReportsWithoutWriting() throws Exception {
        CityArea city = scratchCity();
        ImportSummary dry = importer.importCity(city, fixture(), true);
        assertTrue(dry.dryRun());
        assertTrue(dry.created() > 50);
        assertEquals(0, rows(city).size());
        ImportSummary real = importer.importCity(city, fixture(), false);
        assertEquals(dry.created(), real.created());
        assertEquals(dry.selected(), real.selected());
    }

    @Test
    void importingTheSameDataAgainChangesNothing() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        ImportSummary first = importer.importCity(city, elements, false);
        List<Map<String, Object>> before = rows(city);
        ImportSummary second = importer.importCity(city, elements, false);
        assertEquals(0, second.created(), second.toString());
        assertEquals(0, second.updated(), second.toString());
        assertEquals(0, second.protectedEdits());
        assertEquals(first.selected(), second.unchanged(), second.toString());
        List<Map<String, Object>> after = rows(city);
        assertEquals(before.size(), after.size());
        for (int i = 0; i < before.size(); i++) {
            assertEquals(before.get(i).get("id"), after.get(i).get("id"));
            assertEquals(before.get(i).get("slug"), after.get(i).get("slug"));
            assertEquals(before.get(i).get("updated_at"), after.get(i).get("updated_at"), "unchanged rows are not rewritten");
        }
    }

    @Test
    void changedOsmDataUpdatesPlacesThatNobodyEdited() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        String slug = (String) row(city, flea.ref()).get("slug");
        List<OsmElement> changed = new ArrayList<>(elements);
        changed.set(changed.indexOf(flea), withTag(withTag(flea, "description:en", "Weekly flea market"), "name", "Sunday Flea Market"));
        ImportSummary summary = importer.importCity(city, changed, false);
        assertEquals(1, summary.updated(), summary.toString());
        Map<String, Object> row = row(city, flea.ref());
        assertEquals("Sunday Flea Market", row.get("name"));
        assertEquals("Weekly flea market", row.get("description"));
        assertEquals(slug, row.get("slug"), "a place keeps its address when OSM renames it");
        assertEquals(summary.selected(), importer.importCity(city, changed, false).unchanged());
    }

    /** Curated suggestions add categories (V1801); the import must keep them and still treat the place as unedited. */
    @Test
    void categoriesAddedByCuratedSuggestionsStayAndNeverFreezeThePlace() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        db.update("UPDATE irl.venues SET category_ids = array_append(category_ids, 'networking') WHERE osm_ref = :r", Db.p("r", flea.ref()));
        List<OsmElement> changed = new ArrayList<>(elements);
        changed.set(changed.indexOf(flea), withTag(flea, "name", "Sunday Flea Market"));
        ImportSummary summary = importer.importCity(city, changed, false);
        assertEquals(1, summary.updated(), summary.toString());
        assertEquals(0, summary.protectedEdits(), summary.toString());
        assertEquals(List.of("free-activities", "networking"), row(city, flea.ref()).get("category_ids"));
    }

    @Test
    void editsMadeByPeopleAreNeverOverwritten() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        db.update("UPDATE irl.venues SET name = 'Sunday Flea (hand written)', description = 'Edited by an admin' WHERE osm_ref = :r", Db.p("r", flea.ref()));
        OsmElement twin = named(elements, "Brand Bites");
        db.update("UPDATE irl.venues SET source = 'admin' WHERE osm_ref = :r", Db.p("r", twin.ref()));

        List<OsmElement> changed = new ArrayList<>(elements);
        changed.set(changed.indexOf(flea), withTag(withTag(flea, "name", "OSM Renamed Flea"), "description:en", "OSM description"));
        changed.set(changed.indexOf(twin), withTag(twin, "name", "OSM Renamed Bites"));
        ImportSummary summary = importer.importCity(city, changed, false);

        assertEquals(2, summary.protectedEdits(), summary.toString());
        assertEquals(0, summary.updated(), summary.toString());
        Map<String, Object> flearow = row(city, flea.ref());
        assertEquals("Sunday Flea (hand written)", flearow.get("name"));
        assertEquals("Edited by an admin", flearow.get("description"));
        assertEquals("Brand Bites", row(city, twin.ref()).get("name"));
        assertEquals("admin", row(city, twin.ref()).get("source"), "the importer never takes a place back from an admin");
    }

    @Test
    void placesAnAdminHidActuallyStayHidden() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        db.update("UPDATE irl.venues SET status = 'hidden' WHERE osm_ref = :r", Db.p("r", flea.ref()));
        for (int run = 0; run < 3; run++) {
            ImportSummary summary = importer.importCity(city, elements, false);
            assertEquals(1, summary.adminHidden(), summary.toString());
            assertEquals("hidden", row(city, flea.ref()).get("status"));
            assertEquals(false, row(city, flea.ref()).get("import_hidden"));
        }
    }

    @Test
    void aPlaceMissingFromTwoConsecutiveImportsIsHiddenAndComesBackWhenListedAgain() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        List<OsmElement> without = elements.stream().filter(e -> !e.ref().equals(flea.ref())).toList();

        ImportSummary once = importer.importCity(city, without, false);
        assertEquals(1, once.missedOnce(), once.toString());
        assertEquals(0, once.hiddenMissing());
        assertEquals("active", row(city, flea.ref()).get("status"), "one missed import is not enough");
        assertEquals(1, ((Number) row(city, flea.ref()).get("osm_missed_imports")).intValue());

        ImportSummary twice = importer.importCity(city, without, false);
        assertEquals(1, twice.hiddenMissing(), twice.toString());
        assertEquals("hidden", row(city, flea.ref()).get("status"));
        assertEquals(true, row(city, flea.ref()).get("import_hidden"));
        assertEquals("sunday-flea", ((String) row(city, flea.ref()).get("slug")).substring(0, 11), "the row is kept, only hidden");

        ImportSummary back = importer.importCity(city, elements, false);
        assertEquals(1, back.reappeared(), back.toString());
        assertEquals("active", row(city, flea.ref()).get("status"));
        assertEquals(false, row(city, flea.ref()).get("import_hidden"));
        assertEquals(0, ((Number) row(city, flea.ref()).get("osm_missed_imports")).intValue());
    }

    @Test
    void aMissedPlaceIsResetWhenItReturnsBetweenImports() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        importer.importCity(city, elements.stream().filter(e -> !e.ref().equals(flea.ref())).toList(), false);
        assertEquals(1, ((Number) row(city, flea.ref()).get("osm_missed_imports")).intValue());
        importer.importCity(city, elements, false);
        assertEquals(0, ((Number) row(city, flea.ref()).get("osm_missed_imports")).intValue(), "the two misses must be consecutive");
        importer.importCity(city, elements.stream().filter(e -> !e.ref().equals(flea.ref())).toList(), false);
        assertEquals("active", row(city, flea.ref()).get("status"));
    }

    @Test
    void aMissingPlaceWithPlansIsNotHidden() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        OsmElement flea = named(elements, "Sunday Flea");
        UUID venue = (UUID) row(city, flea.ref()).get("id");
        TestUser person = newUser("planner");
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility) VALUES (:v, :u, current_date + 2, 'followers')", Db.p("v", venue, "u", person.id()));
        List<OsmElement> without = elements.stream().filter(e -> !e.ref().equals(flea.ref())).toList();
        importer.importCity(city, without, false);
        ImportSummary second = importer.importCity(city, without, false);
        assertEquals(1, second.keptInUse(), second.toString());
        assertEquals("active", row(city, flea.ref()).get("status"));
    }

    @Test
    void aPartialDatasetNeverHidesAnything() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(city, elements, false);
        List<OsmElement> sample = elements.subList(0, 5);
        for (int run = 0; run < 3; run++) {
            ImportSummary summary = importer.importCity(city, sample, false);
            assertTrue(summary.missingCheckSkipped(), summary.toString());
            assertEquals(0, summary.hiddenMissing());
        }
        assertEquals(0, rows(city).stream().filter(r -> "hidden".equals(r.get("status"))).count());
    }

    @Test
    void aPlaceAlreadyImportedForAnotherCityIsSkippedNotDuplicated() throws Exception {
        CityArea first = scratchCity();
        CityArea second = scratchCity();
        List<OsmElement> elements = fixture();
        importer.importCity(first, elements, false);
        ImportSummary summary = importer.importCity(second, elements, false);
        assertEquals(0, summary.created(), summary.toString());
        assertTrue(summary.otherCity() > 50, summary.toString());
        assertEquals(0, rows(second).size());
    }

    @Test
    void aCuratedPlaceIsLinkedOrShadowsTheImportedCopyButNeverImportedTwice() throws Exception {
        CityArea city = scratchCity();
        List<OsmElement> elements = fixture();
        OsmElement flea = named(elements, "Sunday Flea");
        UUID curated = curatedVenue(city, "Sunday Flea Market", flea);
        ImportSummary first = importer.importCity(city, elements, false);
        assertEquals(1, first.matched(), first.toString());
        assertEquals("Sunday Flea Market", row(city, flea.ref()).get("name"), "the curated place keeps its content and takes the OSM reference");
        assertEquals("curated", row(city, flea.ref()).get("source"));
        assertEquals(0, rows(city).stream().filter(r -> "Sunday Flea".equals(r.get("name"))).count(), "no second copy");

        db.update("DELETE FROM irl.venues WHERE id = :id", Db.p("id", curated));
        importer.importCity(city, elements, false);
        curatedVenue(city, "Sunday Flea Market", flea);
        for (int run = 0; run < 2; run++) {
            ImportSummary summary = importer.importCity(city, elements, false);
            assertEquals(1, summary.matched(), summary.toString());
            assertEquals("hidden", row(city, flea.ref()).get("status"), "the earlier imported copy is hidden");
            assertEquals(true, row(city, flea.ref()).get("import_hidden"));
        }
    }

    private UUID curatedVenue(CityArea city, String name, OsmElement at) {
        UUID id = newVenue(city.id(), name, "market", 0.5, at.lat(), at.lon());
        db.update("UPDATE irl.venues SET source = 'curated', osm_ref = NULL WHERE id = :id", Db.p("id", id));
        return id;
    }

    @Test
    void aCityListedInTheRegistryIsCreatedOnceWithItsCountry(@TempDir Path dir) throws Exception {
        Files.writeString(dir.resolve(CityRegistry.FILE), """
                {"countries":{"ZZ":{"names":{"en":"Testland"},"currency":"NPR","timezone":"Asia/Kathmandu","languages":["en"]}},
                 "cities":[{"slug":"testville","name":"Testville","country":"ZZ","lat":27.7172,"lng":85.324,"radiusKm":20,"status":"coming_soon"}]}
                """);
        try {
            assertTrue(registry.createMissing(dir, "testville"));
            assertTrue(registry.createMissing(dir, "testville"), "an existing city is left as it is");
            assertEquals("Asia/Kathmandu", importer.city("testville").orElseThrow().timezone(), "defaults come from the country");
            assertEquals(1, db.count("SELECT count(*) FROM irl.cities WHERE slug = 'testville' AND country_code = 'ZZ'", Db.p()));
            assertFalse(registry.createMissing(dir, "nowhere"));
        } finally {
            db.update("DELETE FROM irl.cities WHERE slug = 'testville'", Db.p());
            db.update("DELETE FROM irl.countries WHERE code = 'ZZ'", Db.p());
        }
    }

    @Test
    void theCitysOwnNameDoesNotTellPlacesApart() {
        assertEquals("Maidan", OsmImporter.withoutCityName("Kolkata Maidan", "Kolkata"));
        assertEquals("Jama Masjid,", OsmImporter.withoutCityName("Jama Masjid, Delhi", "Delhi NCR"));
        assertEquals("Punekar", OsmImporter.withoutCityName("Punekar", "Pune"), "only whole words");
        assertEquals("Delhi", OsmImporter.withoutCityName("Delhi", "Delhi NCR"), "a name that is only the city stays");
    }

    @Test
    void slugsAreStablePerOsmReferenceAndUniquePerCity() {
        CityArea.Candidate cafe = new CityArea.Candidate("node/42", "Toit Brewpub", null, "brewery", "venue", "nightlife", List.of(), 12.97, 77.59, null, null, null, null, null, 5, 0.5, 0.5);
        String one = OsmImporter.slugFor(cafe, new HashSet<>());
        assertEquals(one, OsmImporter.slugFor(cafe, new HashSet<>()), "deterministic");
        assertTrue(one.matches("toit-brewpub-[a-z0-9]{4}"), one);
        Set<String> used = new HashSet<>(Set.of(one));
        String other = OsmImporter.slugFor(cafe, used);
        assertNotEquals(one, other, "a collision gets another suffix");
        assertTrue(other.matches("toit-brewpub-[a-z0-9]{4}"), other);
        CityArea.Candidate local = new CityArea.Candidate("node/43", "ಕಾಫಿ ಮನೆ", null, "cafe", "venue", "cafes", List.of(), 12.97, 77.59, null, null, null, null, null, 5, 0.5, 0.5);
        assertTrue(OsmImporter.slugFor(local, new HashSet<>()).matches("cafe-[a-z0-9]{4}"), "names without Latin letters fall back to the type");
    }
}
