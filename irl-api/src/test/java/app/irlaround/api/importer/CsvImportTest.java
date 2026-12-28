package app.irlaround.api.importer;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class CsvImportTest extends AdminTestSupport {
    private static final String HEADER = "title,description,category,starts_at,ends_at,venue,address,lat,lng,price_min,price_max,currency,booking_url,organizer,external_id,image_url\n";

    private UUID source(String kind, String permission) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.event_sources (id, kind, name, permission_status) VALUES (:id, :k, :n, :p)", Db.p("id", id, "k", kind, "n", unique("src"), "p", permission));
        return id;
    }

    private static String future(int days) {
        return LocalDate.now().plusDays(days) + " 19:30";
    }

    private Result upload(TestUser user, UUID source, String city, boolean dryRun, byte[] body) throws Exception {
        var request = MockMvcRequestBuilders.post("/v1/admin/imports/csv?sourceId=" + source + "&cityId=" + cityId(city) + "&dryRun=" + dryRun)
                .contentType("text/csv").content(body);
        if (user != null) request.header("Authorization", "Bearer " + user.token());
        var result = mvc.perform(request).andReturn();
        return new Result(result.getResponse().getStatus(), result.getResponse().getContentAsString(), result.getResponse(), json);
    }

    private Result upload(TestUser user, UUID source, boolean dryRun, String csv) throws Exception {
        return upload(user, source, "blr", dryRun, csv.getBytes(StandardCharsets.UTF_8));
    }

    private long eventsOf(UUID source) {
        return db.count("SELECT count(*) FROM irl.events WHERE source_id = :s", Db.p("s", source));
    }

    private static String errorsOf(Result result) {
        return result.json().path("errors").toString();
    }

    @Test
    void aValidFileCreatesPublishedEventsForAPermittedSource() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID source = source("csv", "permitted");
        UUID venue = newVenue(owner.id(), "active");
        String venueName = db.value("SELECT name FROM irl.venues WHERE id = :v", Db.p("v", venue), String.class);
        String csv = HEADER
                + "Open mic night,Bring your own jokes,comedy," + future(3) + "," + future(3).replace("19:30", "22:00") + "," + venueName + ",,,,0,0,,https://tickets.example/a,,ext-1,https://img.example/a.jpg\n"
                + "Sunday brunch,,Food & Cafes," + future(4) + ",,New Corner Cafe,12 Main Road,12.9716,77.5946,300,450,INR,,,ext-2,\n"
                + "संगीत की शाम,,संगीत और कॉन्सर्ट," + future(5) + ",,,,12.97,77.59,,,,,,,\n";
        Result result = upload(mod, source, false, csv);
        assertThat(result.status()).isEqualTo(200);
        assertThat(result.json().path("created").asInt()).isEqualTo(3);
        assertThat(result.json().path("updated").asInt()).isZero();
        assertThat(result.json().path("skipped").asInt()).isZero();
        assertThat(result.json().path("errors")).isEmpty();
        assertThat(eventsOf(source)).isEqualTo(3);
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND status = 'published' AND published_at IS NOT NULL AND confidence = 'confirmed' "
                + "AND created_by = :m AND visibility = 'public' AND location IS NOT NULL", Db.p("s", source, "m", mod.id()))).isEqualTo(3);
        assertThat(db.value("SELECT primary_category_id FROM irl.events WHERE source_id = :s AND external_id = 'ext-1'", Db.p("s", source), String.class)).isEqualTo("comedy");
        assertThat(db.value("SELECT primary_category_id FROM irl.events WHERE source_id = :s AND external_id = 'ext-2'", Db.p("s", source), String.class)).isEqualTo("food-cafes");
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND primary_category_id = 'music-concerts' AND title = 'संगीत की शाम'", Db.p("s", source))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND external_id = 'ext-1' AND venue_id = :v AND is_free AND booking_url = 'https://tickets.example/a' "
                + "AND ends_at IS NOT NULL AND cover_media_id IS NULL AND image_ids = '{}'", Db.p("s", source, "v", venue))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND external_id = 'ext-2' AND price_min = 300 AND price_max = 450 AND NOT is_free "
                + "AND currency = 'INR' AND location_name = 'New Corner Cafe' AND address = '12 Main Road' AND dedupe_key IS NOT NULL", Db.p("s", source))).isEqualTo(1);
        // the unknown venue had coordinates, so a place was created for review and the event points at it
        assertThat(db.count("SELECT count(*) FROM irl.venues v JOIN irl.events e ON e.venue_id = v.id WHERE e.source_id = :s AND v.name = 'New Corner Cafe' "
                + "AND v.status = 'pending_review' AND v.created_by = :m AND v.source = 'admin'", Db.p("s", source, "m", mod.id()))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.event_source_runs WHERE source_id = :s AND created_count = 3 AND updated_count = 0 AND error_count = 0", Db.p("s", source))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.event_sources WHERE id = :s AND last_synced_at IS NOT NULL", Db.p("s", source))).isEqualTo(1);
        assertThat(auditCount("source.import", source)).isEqualTo(1);
    }

    @Test
    void onlyPermittedSourcesOfTheRightKindPublishTheRestWaitForReview() throws Exception {
        TestUser mod = moderator();
        for (var combo : java.util.List.of(new String[]{"csv", "unknown", "pending_review"}, new String[]{"csv", "pending", "pending_review"},
                new String[]{"editorial", "permitted", "published"}, new String[]{"partner_api", "permitted", "published"},
                new String[]{"manual", "permitted", "pending_review"}, new String[]{"admin", "permitted", "pending_review"})) {
            String row = HEADER + unique("Late night jam") + ",,music-concerts," + future(6) + ",,,,12.97,77.59,,,,,,,\n";
            UUID source = source(combo[0], combo[1]);
            assertThat(upload(mod, source, false, row).json().path("created").asInt()).as(combo[0] + "/" + combo[1]).isEqualTo(1);
            assertThat(db.value("SELECT status FROM irl.events WHERE source_id = :s", Db.p("s", source), String.class)).as(combo[0] + "/" + combo[1]).isEqualTo(combo[2]);
            assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND (published_at IS NOT NULL) = (status = 'published')", Db.p("s", source))).isEqualTo(1);
        }
    }

    @Test
    void badRowsAreReportedWithTheirRowNumbersAndTheGoodOnesStillImport() throws Exception {
        TestUser mod = moderator();
        UUID source = source("csv", "permitted");
        String csv = HEADER
                + "Good one,,comedy," + future(2) + ",,,,12.97,77.59,,,,,,,\n"            // row 2 ok
                + ",,comedy," + future(2) + ",,,,12.97,77.59,,,,,,,\n"                    // row 3 no title
                + "Bad category,,knitting," + future(2) + ",,,,12.97,77.59,,,,,,,\n"      // row 4
                + "Bad date,,comedy,next friday,,,,12.97,77.59,,,,,,,\n"                  // row 5
                + "Past event,,comedy,2020-01-01 10:00,,,,12.97,77.59,,,,,,,\n"           // row 6 past, moderator
                + "Lat only,,comedy," + future(2) + ",,,,12.97,,,,,,,,\n"                 // row 7
                + "Lat range,,comedy," + future(2) + ",,,,123,77.59,,,,,,,\n"             // row 8
                + "Far away,,comedy," + future(2) + ",,,,28.61,77.20,,,,,,,\n"            // row 9 Delhi coordinates for Bengaluru
                + "Unknown venue,,comedy," + future(2) + ",,Nowhere Hall,,,,,,,,,,\n"     // row 10 no coordinates
                + "No place,,comedy," + future(2) + ",,,,,,,,,,,,\n"                      // row 11
                + "Negative price,,comedy," + future(2) + ",,,,12.97,77.59,-5,,,,,,\n"    // row 12
                + "Bad url,,comedy," + future(2) + ",,,,12.97,77.59,,,,http://x.example,,,\n" // row 13
                + "Ends early,,comedy," + future(2) + "," + future(1) + ",,,12.97,77.59,,,,,,,\n" // row 14
                + "Bad currency,,comedy," + future(2) + ",,,,12.97,77.59,,,ZZZ,,,,\n"     // row 15
                + "Too many,,comedy," + future(2) + ",,,,12.97,77.59,,,,,,,,extra,values\n" // row 16
                + "Another good,,comedy," + future(3) + ",,,,12.97,77.59,,,,,,,\n";       // row 17
        Result result = upload(mod, source, false, csv);
        assertThat(result.status()).isEqualTo(200);
        assertThat(result.json().path("created").asInt()).isEqualTo(2);
        assertThat(result.json().path("skipped").asInt()).isEqualTo(14);
        JsonNode errors = result.json().path("errors");
        assertThat(errors).hasSize(14);
        java.util.Map<Integer, String> byRow = new java.util.HashMap<>();
        errors.forEach(e -> byRow.put(e.path("row").asInt(), e.path("message").asText()));
        assertThat(byRow.keySet()).containsExactlyInAnyOrder(3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16);
        assertThat(byRow.get(3)).contains("title");
        assertThat(byRow.get(4)).contains("category").contains("knitting");
        assertThat(byRow.get(5)).contains("starts_at");
        assertThat(byRow.get(6)).contains("past");
        assertThat(byRow.get(7)).contains("both lat and lng");
        assertThat(byRow.get(8)).contains("valid location");
        assertThat(byRow.get(9)).contains("too far");
        assertThat(byRow.get(10)).contains("Nowhere Hall");
        assertThat(byRow.get(11)).contains("Say where");
        assertThat(byRow.get(12)).contains("price_min");
        assertThat(byRow.get(13)).contains("https");
        assertThat(byRow.get(14)).contains("end");
        assertThat(byRow.get(15)).contains("currency");
        assertThat(byRow.get(16)).contains("more values");
        assertThat(eventsOf(source)).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.event_source_runs WHERE source_id = :s AND created_count = 2 AND skipped_count = 14 AND error_count = 14", Db.p("s", source))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.venues WHERE name = 'Nowhere Hall'", Db.p())).isZero();
    }

    @Test
    void onlyAdminsMayImportPastEvents() throws Exception {
        UUID source = source("csv", "permitted");
        String csv = HEADER + "Old festival,,music-concerts,2024-03-01 18:00,,,,12.97,77.59,,,,,,,\n";
        assertThat(upload(moderator(), source, false, csv).json().path("created").asInt()).isZero();
        Result admin = upload(admin(), source, false, csv);
        assertThat(admin.json().path("created").asInt()).isEqualTo(1);
        assertThat(eventsOf(source)).isEqualTo(1);
    }

    @Test
    void byteOrderMarkQuotesAndLineBreaksInsideValuesAreRead() throws Exception {
        UUID source = source("csv", "permitted");
        String csv = "\uFEFF" + HEADER.replace("\n", "\r\n")
                + "\"Jazz, Wine & \"\"Soul\"\"\",\"Line one\r\nLine two, with comma\",comedy," + future(2) + ",,,,12.97,77.59,,,,,,,\r\n"
                + "\r\n"
                + "=SUM(1+1),,comedy," + future(2) + ",,,,12.97,77.59,,,,,,,\r\n";
        Result result = upload(moderator(), source, false, csv);
        assertThat(result.json().path("created").asInt()).isEqualTo(2);
        assertThat(result.json().path("errors")).isEmpty();
        assertThat(db.value("SELECT title FROM irl.events WHERE source_id = :s AND title LIKE 'Jazz%'", Db.p("s", source), String.class)).isEqualTo("Jazz, Wine & \"Soul\"");
        assertThat(db.value("SELECT description FROM irl.events WHERE source_id = :s AND title LIKE 'Jazz%'", Db.p("s", source), String.class)).isEqualTo("Line one\nLine two, with comma");
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND title = '=SUM(1+1)'", Db.p("s", source))).isEqualTo(1);
    }

    @Test
    void aDryRunReportsTheSameCountsAndChangesNothing() throws Exception {
        TestUser mod = moderator();
        UUID source = source("csv", "permitted");
        String csv = HEADER
                + "Dry one,,comedy," + future(2) + ",,Dry Venue Hall,,12.97,77.59,,,,,,,\n"
                + "Dry two,,comedy," + future(3) + ",,,,12.97,77.59,,,,,,,\n"
                + "Broken,,nothing," + future(3) + ",,,,12.97,77.59,,,,,,,\n";
        long venuesBefore = db.count("SELECT count(*) FROM irl.venues", Db.p());
        Result dry = upload(mod, source, true, csv);
        assertThat(dry.status()).isEqualTo(200);
        assertThat(dry.json().path("created").asInt()).isEqualTo(2);
        assertThat(dry.json().path("skipped").asInt()).isEqualTo(1);
        assertThat(eventsOf(source)).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.venues", Db.p())).isEqualTo(venuesBefore);
        assertThat(db.count("SELECT count(*) FROM irl.event_source_runs WHERE source_id = :s", Db.p("s", source))).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.event_sources WHERE id = :s AND last_synced_at IS NULL", Db.p("s", source))).isEqualTo(1);
        assertThat(auditCount("source.import", source)).isZero();
        // dry-run is only a preview: the real run now gives the same numbers
        Result real = upload(mod, source, false, csv);
        assertThat(real.json().path("created").asInt()).isEqualTo(2);
        assertThat(real.json().path("skipped").asInt()).isEqualTo(1);
        assertThat(eventsOf(source)).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.venues", Db.p())).isEqualTo(venuesBefore + 1);
    }

    @Test
    void duplicatesAreCountedAndTheFirstEventIsKept() throws Exception {
        TestUser mod = moderator();
        UUID source = source("csv", "permitted");
        String csv = HEADER
                + "Same show!,,comedy," + future(2) + ",,,,12.97,77.59,,,,,,,\n"
                + "same show,,comedy," + future(2) + ",,,,12.97,77.59,,,,,,,\n"      // same title (case and punctuation), date and place
                + "Same show,,comedy," + future(3) + ",,,,12.97,77.59,,,,,,,\n";     // another day: not a duplicate
        Result first = upload(mod, source, false, csv);
        assertThat(first.json().path("created").asInt()).isEqualTo(2);
        assertThat(first.json().path("duplicates").asInt()).isEqualTo(1);
        assertThat(first.json().path("skipped").asInt()).isZero();
        assertThat(db.value("SELECT title FROM irl.events WHERE source_id = :s ORDER BY starts_at LIMIT 1", Db.p("s", source), String.class)).isEqualTo("Same show!");
        Result again = upload(mod, source, false, csv);
        assertThat(again.json().path("created").asInt()).isZero();
        assertThat(again.json().path("duplicates").asInt()).isEqualTo(3);
        assertThat(eventsOf(source)).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.event_source_runs WHERE source_id = :s AND duplicate_count = 3", Db.p("s", source))).isEqualTo(1);
        // a removed event no longer blocks its twin
        db.update("UPDATE irl.events SET status = 'removed' WHERE source_id = :s", Db.p("s", source));
        assertThat(upload(mod, source, false, csv).json().path("created").asInt()).isEqualTo(2);
    }

    @Test
    void aRowWithAnExternalIdUpdatesTheEventItCreatedBefore() throws Exception {
        TestUser mod = moderator();
        UUID source = source("csv", "permitted");
        upload(mod, source, false, HEADER + "Original name,Old text,comedy," + future(2) + ",,,,12.97,77.59,100,200,INR,,,EXT-9,\n");
        UUID id = db.value("SELECT id FROM irl.events WHERE source_id = :s", Db.p("s", source), UUID.class);
        db.update("UPDATE irl.events SET going_count = 4, status = 'published' WHERE id = :e", Db.p("e", id));
        Result result = upload(mod, source, false, HEADER + "Better name,New text,music-concerts," + future(4) + ",,,,12.98,77.60,150,300,INR,https://t.example/x,,EXT-9,\n");
        assertThat(result.json().path("updated").asInt()).isEqualTo(1);
        assertThat(result.json().path("created").asInt()).isZero();
        assertThat(eventsOf(source)).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE id = :e AND title = 'Better name' AND description = 'New text' AND primary_category_id = 'music-concerts' "
                + "AND price_min = 150 AND price_max = 300 AND booking_url = 'https://t.example/x' AND going_count = 4 AND status = 'published'", Db.p("e", id))).isEqualTo(1);
        // the same external id in another source is a different event
        UUID other = source("csv", "permitted");
        assertThat(upload(mod, other, false, HEADER + "Better name,,comedy," + future(2) + ",,,,12.97,77.59,,,,,,EXT-9,\n").json().path("created").asInt()).isEqualTo(1);
    }

    @Test
    void organizersAreMatchedByNameAndUnknownOnesAreFlaggedNotInvented() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID organizer = newOrganizer(owner.id(), "verified");
        String name = db.value("SELECT name FROM irl.organizers WHERE id = :o", Db.p("o", organizer), String.class);
        UUID source = source("csv", "permitted");
        Result result = upload(mod, source, false, HEADER + "Hosted,,comedy," + future(2) + ",,,,12.97,77.59,,,,," + name.toUpperCase() + ",,\n"
                + "Unhosted,,comedy," + future(3) + ",,,,12.97,77.59,,,,,Ghost Collective,,\n");
        assertThat(result.json().path("created").asInt()).isEqualTo(2);
        assertThat(result.json().path("skipped").asInt()).isZero();
        assertThat(errorsOf(result)).contains("Ghost Collective").contains("Warning");
        assertThat(db.value("SELECT organizer_id FROM irl.events WHERE source_id = :s AND title = 'Hosted'", Db.p("s", source), UUID.class)).isEqualTo(organizer);
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE source_id = :s AND title = 'Unhosted' AND organizer_id IS NULL", Db.p("s", source))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.organizers WHERE name = 'Ghost Collective'", Db.p())).isZero();
    }

    @Test
    void headerAndFileProblemsAreRefusedWholesale() throws Exception {
        TestUser mod = moderator();
        UUID source = source("csv", "permitted");
        assertThat(upload(mod, source, false, "").status()).isEqualTo(400);
        Result missing = upload(mod, source, false, "title,description\nx,y\n");
        assertThat(missing.status()).isEqualTo(400);
        assertThat(missing.json().path("error").path("fields").path("header").asText()).contains("category").contains("starts_at");
        Result unknown = upload(mod, source, false, "title,category,starts_at,start_time\nx,comedy,2030-01-01,1\n");
        assertThat(unknown.status()).isEqualTo(400);
        assertThat(unknown.json().path("error").path("fields").path("header").asText()).contains("start_time");
        Result twice = upload(mod, source, false, "title,category,starts_at,title\nx,comedy,2030-01-01,1\n");
        assertThat(twice.json().path("error").path("fields").path("header").asText()).contains("twice");
        assertThat(upload(mod, source, false, "title,category,starts_at\n\"unclosed,comedy,2030-01-01\n").status()).isEqualTo(400);
        assertThat(upload(mod, source, "blr", false, new byte[]{'t', 'i', 't', 'l', 'e', ',', (byte) 0xE9, '\n'}).status()).isEqualTo(400);
        // header only: nothing to do
        Result headerOnly = upload(mod, source, false, HEADER);
        assertThat(headerOnly.status()).isEqualTo(200);
        assertThat(headerOnly.json().path("created").asInt()).isZero();
        assertThat(upload(mod, UUID.randomUUID(), false, HEADER).status()).isEqualTo(404);
        assertThat(upload(mod, source, "blr", false, HEADER.getBytes()).status()).isEqualTo(200);
        var noCity = mvc.perform(MockMvcRequestBuilders.post("/v1/admin/imports/csv?sourceId=" + source + "&cityId=" + UUID.randomUUID()).contentType("text/csv")
                .header("Authorization", "Bearer " + mod.token()).content(HEADER)).andReturn();
        assertThat(noCity.getResponse().getStatus()).isEqualTo(400);
        assertThat(upload(mod, source("demo", "unknown"), false, HEADER).status()).isEqualTo(400);
        assertThat(upload(mod, source("public_feed", "permitted"), false, HEADER).status()).isEqualTo(400);
    }

    @Test
    void limitsAre2000RowsAnd2Megabytes() throws Exception {
        TestUser mod = moderator();
        UUID source = source("csv", "permitted");
        String row = "Row %d,,comedy," + future(5) + ",,,,12.97,77.59,,,,,,,\n";
        StringBuilder exact = new StringBuilder(HEADER);
        for (int i = 0; i < 2000; i++) exact.append(String.format(row, i));
        Result ok = upload(mod, source, true, exact.toString());
        assertThat(ok.status()).isEqualTo(200);
        assertThat(ok.json().path("created").asInt()).isEqualTo(2000);
        assertThat(eventsOf(source)).isZero();
        Result tooMany = upload(mod, source, true, exact + String.format(row, 2000));
        assertThat(tooMany.status()).isEqualTo(413);
        assertThat(tooMany.json().path("error").path("code").asText()).isEqualTo("too_large");
        byte[] huge = (HEADER + "x".repeat(2 * 1024 * 1024)).getBytes(StandardCharsets.UTF_8);
        assertThat(upload(mod, source, "blr", true, huge).status()).isEqualTo(413);
    }
}
