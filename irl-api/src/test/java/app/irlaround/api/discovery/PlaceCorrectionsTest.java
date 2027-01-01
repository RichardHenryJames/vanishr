package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.ingest.CuratedSuggestionLoader;
import app.irlaround.api.places.PlaceCorrections;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;

class PlaceCorrectionsTest extends DiscoveryTestSupport {
    @Autowired PlaceCorrections corrections;
    @Autowired CuratedSuggestionLoader loader;
    @TempDir Path folder;

    private UUID listed(City city, String name, String type, String ref) {
        UUID id = venue(city, name, city.lat(), city.lng(), type, 0.4, "active", "osm");
        db.update("UPDATE irl.venues SET osm_ref = :r WHERE id = :id", Db.p("r", ref, "id", id));
        return id;
    }

    private Path list(String... rows) throws Exception {
        return Files.writeString(folder.resolve("corrections.csv"), "city,place,fix,value\n" + String.join("\n", rows) + "\n");
    }

    @Test
    void aPlaceListedTwiceIsKeptOnceAndStaysThatWay() throws Exception {
        City city = newCity("same");
        String keepRef = "way/" + System.nanoTime(), dropRef = "node/" + System.nanoTime();
        UUID keep = listed(city, "Vastrapur Lake", "lake", keepRef), drop = listed(city, "Narsinh Mehta Lake", "park", dropRef);
        UUID photo = UUID.randomUUID();
        db.update("INSERT INTO irl.media_assets (id, width, height, bytes, sha256, object_keys) VALUES (:id, 4, 3, 1, :sha, CAST('{}' AS jsonb))",
                Db.p("id", photo, "sha", photo.toString()));
        db.update("UPDATE irl.venues SET cover_media_id = :m WHERE id = :id", Db.p("m", photo, "id", drop));
        UUID event = event(city).save();
        db.update("UPDATE irl.events SET venue_id = :v WHERE id = :e", Db.p("v", drop, "e", event));
        TestUser visitor = newUser("visitor");
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date) VALUES (:v, :u, current_date)", Db.p("v", drop, "u", visitor.id()));

        Path list = list(city.slug() + "," + dropRef + ",same-as," + keepRef, city.slug() + ",way/0,same-as," + keepRef);
        assertEquals(1, corrections.apply(list), "a row naming a missing place changes nothing");

        assertEquals(1, db.count("SELECT count(*) FROM irl.venues WHERE id = :d AND status = 'hidden' AND merged_into = :k", Db.p("d", drop, "k", keep)));
        assertEquals(1, db.count("SELECT count(*) FROM irl.venues WHERE id = :k AND cover_media_id = :m", Db.p("k", keep, "m", photo)), "the photo comes along");
        assertEquals(keep, db.value("SELECT venue_id FROM irl.events WHERE id = :e", Db.p("e", event), UUID.class));
        assertEquals(1, db.count("SELECT count(*) FROM irl.venue_visits WHERE venue_id = :k", Db.p("k", keep)));
        assertEquals(0, corrections.apply(list), "applying again changes nothing");

        var result = loader.loadCsv("title,category,venue,city,lat,lng\nA lake walk,free-activities,Narsinh Mehta Lake," + city.slug() + ","
                + city.lat() + "," + city.lng() + "\n", "same.csv", null);
        assertEquals(0, result.venuesCreated(), result.errors().toString());
        assertEquals(1, db.count("SELECT count(*) FROM irl.events WHERE venue_id = :k AND title = 'A lake walk'", Db.p("k", keep)));
    }

    @Test
    void closedPlacesDisappearAndTypesAreCorrected() throws Exception {
        City city = newCity("fix");
        String cinemaRef = "way/" + System.nanoTime(), templeRef = "node/" + System.nanoTime();
        UUID cinema = listed(city, "Old Cinema", "cinema", cinemaRef), temple = listed(city, "Stone Temple", "other", templeRef);

        Path list = list(city.slug() + "," + cinemaRef + ",closed,", city.slug() + "," + templeRef + ",type,heritage");
        assertEquals(2, corrections.apply(list));

        assertEquals(1, db.count("SELECT count(*) FROM irl.venues WHERE id = :id AND status = 'hidden'", Db.p("id", cinema)));
        assertEquals("heritage", db.value("SELECT venue_type FROM irl.venues WHERE id = :id", Db.p("id", temple), String.class));
        assertEquals(1, db.count("SELECT count(*) FROM irl.venues v JOIN irl.venue_types t ON t.id = v.venue_type WHERE v.id = :id AND t.category_id = ANY (v.category_ids)", Db.p("id", temple)));
        assertEquals(0, corrections.apply(list), "applying again changes nothing");
    }
}
