package app.irlaround.api.media;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HexFormat;
import java.util.UUID;
import javax.imageio.ImageIO;
import app.irlaround.api.common.Db;
import app.irlaround.api.security.Tokens;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;

class StockPhotoTest extends IrlIntegrationTest {
    @Autowired StockPhotoLoader loader;
    @TempDir Path folder;

    @BeforeEach
    void standInsOn() {
        standIns(true);
    }

    /** Other tests must not get representative photos. */
    @AfterEach
    void emptyPools() {
        db.update("DELETE FROM irl.stock_photos", Db.p());
        standIns(false);
    }

    private void standIns(boolean on) {
        db.update("UPDATE irl.app_settings SET value = CAST(:v AS jsonb) WHERE key = 'standInPhotos'", Db.p("v", String.valueOf(on)));
    }

    private String photo(String name, int shade) throws IOException {
        BufferedImage image = new BufferedImage(64, 48, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < 64; x++) for (int y = 0; y < 48; y++) image.setRGB(x, y, shade * 0x010203);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        Files.write(folder.resolve(name), out.toByteArray());
        return HexFormat.of().formatHex(Tokens.sha256(out.toByteArray()));
    }

    private UUID venue(String type, String osmRef) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, location, category_ids, kind, status, confidence, venue_type, source, osm_ref) "
                        + "VALUES (:id, (SELECT id FROM irl.cities WHERE slug = 'blr'), :slug, 'Stock test', ST_SetSRID(ST_MakePoint(77.59, 12.97), 4326)::geography, "
                        + "'{food-cafes}', 'venue', 'active', 'confirmed', :type, 'osm', :osm)",
                Db.p("id", id, "slug", "stock-" + id, "type", type, "osm", osmRef));
        return id;
    }

    @Test
    void licencesAreKeptAndListedAsPhotoCredits() throws Exception {
        String sha = photo("credit.jpg", 220);
        String source = "https://commons.wikimedia.org/wiki/File:Credit_" + System.nanoTime() + ".jpg";
        Path manifest = folder.resolve("manifest.json");
        Files.writeString(manifest, """
                [{"file": "credit.jpg", "kind": "type", "type": "cinema", "sha256": "%s", "alt": "A screen", "attributionText": "Photo: C / CC BY 4.0",
                  "author": "C", "license": "CC BY 4.0", "licenseUrl": "https://creativecommons.org/licenses/by/4.0/", "sourceUrl": "%s"}]
                """.formatted(sha, source));
        loader.load(manifest);
        JsonNode cover = get("/v1/venues/" + venue("cinema", null), null).json().get("cover");
        assertTrue(cover.get("license").isNull() && cover.get("sourceUrl").isNull() && cover.get("attribution").isNull(),
                "apps show no credit with a photo: " + cover);

        JsonNode credit = null;
        for (String cursor = ""; credit == null && cursor != null; ) {
            Result page = get("/v1/credits/photos?limit=50" + (cursor.isEmpty() ? "" : "&cursor=" + cursor), null);
            assertEquals(200, page.status(), page.body());
            for (JsonNode item : page.json().get("items")) if (item.get("sourceUrl").asText().equals(source)) credit = item;
            JsonNode next = page.json().get("nextCursor");
            cursor = next.isNull() ? null : next.asText();
        }
        assertNotNull(credit, "listed in the credits");
        assertEquals("C", credit.get("author").asText());
        assertEquals("https://creativecommons.org/licenses/by/4.0/", credit.get("licenseUrl").asText());
        assertTrue(credit.get("thumbnailUrl").asText().endsWith("-sm.jpg"), credit.toString());
    }

    @Test
    void placesDropLibraryPhotosThatAreNoLongerListed() throws Exception {
        String oldSha = photo("old.jpg", 60), newSha = photo("new.jpg", 120), otherSha = photo("other.jpg", 180);
        String osmRef = "node/" + System.nanoTime();
        UUID place = venue("cafe", osmRef), uploaded = venue("cafe", null);
        Path manifest = folder.resolve("manifest.json");
        String item = "[{\"file\": \"%s\", \"kind\": \"place-osm\", \"osmRef\": \"%s\", \"sha256\": \"%s\", \"attributionText\": \"Photo: B / CC0\"}]";
        Files.writeString(manifest, item.formatted("old.jpg", osmRef, oldSha));
        loader.load(manifest);
        TestUser owner = newUser("uploader");
        UUID own = UUID.randomUUID();
        db.update("INSERT INTO irl.media_assets (id, owner_id, width, height, bytes, sha256, object_keys, attribution, status) "
                        + "VALUES (:id, :o, 64, 48, 100, :sha, CAST('{}' AS jsonb), 'Photo: me', 'ready')",
                Db.p("id", own, "o", owner.id(), "sha", "upload-" + own));
        db.update("UPDATE irl.venues SET cover_media_id = :m WHERE id = :v", Db.p("m", own, "v", uploaded));

        Files.writeString(manifest, item.formatted("new.jpg", osmRef, newSha));
        loader.load(manifest);
        assertEquals(newSha, db.value("SELECT m.sha256 FROM irl.venues v JOIN irl.media_assets m ON m.id = v.cover_media_id WHERE v.id = :v",
                Db.p("v", place), String.class), "a better file replaces the old one");

        Files.writeString(manifest, item.formatted("other.jpg", "node/0", otherSha));
        loader.load(manifest);
        assertEquals(1, db.count("SELECT count(*) FROM irl.venues WHERE id = :v AND cover_media_id IS NULL", Db.p("v", place)), "a removed photo leaves the place");
        assertEquals(1, db.count("SELECT count(*) FROM irl.venues WHERE id = :v AND cover_media_id = :m", Db.p("v", uploaded, "m", own)), "uploads stay");

        String madeSha = photo("made.jpg", 210);
        Files.writeString(manifest, "[{\"file\": \"made.jpg\", \"kind\": \"place-osm\", \"osmRef\": \"" + osmRef + "\", \"sha256\": \"" + madeSha
                + "\", \"ai\": true, \"license\": \"own\"}]");
        loader.load(manifest);
        assertEquals(0, db.count("SELECT count(*) FROM irl.venues WHERE id = :v AND cover_media_id IS NULL", Db.p("v", place)));
        Files.writeString(manifest, item.formatted("other.jpg", "node/0", otherSha));
        loader.load(manifest);
        assertEquals(1, db.count("SELECT count(*) FROM irl.venues WHERE id = :v AND cover_media_id IS NULL", Db.p("v", place)), "our own picture leaves too");
    }

    @Test
    void placesShowARepresentativePhotoUnlessTheyHaveTheirOwn() throws Exception {
        String cafeSha = photo("cafe.jpg", 40), ownSha = photo("own.jpg", 90);
        String osmRef = "node/" + System.nanoTime();
        UUID cafe = venue("cafe", null), landmark = venue("cafe", osmRef);
        Path manifest = folder.resolve("manifest.json");
        Files.writeString(manifest, """
                [{"file": "cafe.jpg", "kind": "type", "type": "cafe", "sha256": "%s", "alt": "A cafe", "attributionText": "Photo: A / CC0"},
                 {"file": "own.jpg", "kind": "place-osm", "osmRef": "%s", "sha256": "%s", "alt": "This place", "attributionText": "Photo: B / CC0"}]
                """.formatted(cafeSha, osmRef, ownSha));
        loader.load(manifest);
        loader.load(manifest);

        JsonNode generic = get("/v1/venues/" + cafe, null).json();
        assertNotNull(generic.get("cover").get("urls"), generic.toString());
        assertTrue(generic.get("cover").get("representative").asBoolean());
        assertTrue(generic.get("cover").get("attribution").isNull());
        assertEquals(1, generic.get("images").size(), "the gallery shows the same photo");
        JsonNode own = get("/v1/venues/" + landmark, null).json().get("cover");
        assertFalse(own.get("representative").asBoolean());
        assertTrue(own.get("attribution").isNull(), "library photos are credited on the credits page only");
        assertEquals(1, db.count("SELECT count(*) FROM irl.stock_photos WHERE pool = 'type:cafe'", Db.p()), "loading twice adds nothing");

        // switched off, nobody gets a stand-in, including apps that never check the flag
        standIns(false);
        JsonNode off = get("/v1/venues/" + cafe, null).json();
        assertTrue(off.get("cover").isNull() && off.get("images").isEmpty(), off.toString());
        standIns(true);

        Files.writeString(manifest, "[{\"file\": \"own.jpg\", \"kind\": \"type\", \"type\": \"park\", \"sha256\": \"" + ownSha + "\", \"attributionText\": \"Photo: B / CC0\"}]");
        loader.load(manifest);
        assertEquals(0, db.count("SELECT count(*) FROM irl.stock_photos WHERE pool = 'type:cafe'", Db.p()), "removed photos leave the pools");

        String madeSha = photo("made.jpg", 140), uncreditedSha = photo("uncredited.jpg", 190);
        UUID library = venue("bookstore", null), museum = venue("museum", null);
        Files.writeString(manifest, """
                [{"file": "made.jpg", "kind": "type", "type": "bookstore", "sha256": "%s", "alt": "A bookshop", "attributionText": null, "ai": true},
                 {"file": "uncredited.jpg", "kind": "type", "type": "museum", "sha256": "%s", "alt": "A museum", "attributionText": null}]
                """.formatted(madeSha, uncreditedSha));
        loader.load(manifest);
        JsonNode made = get("/v1/venues/" + library, null).json().get("cover");
        assertTrue(made.get("representative").asBoolean(), made.toString());
        assertTrue(made.path("attribution").isNull() || made.path("attribution").isMissingNode(), "our own picture has no credit");
        assertEquals(0, db.count("SELECT count(*) FROM irl.stock_photos WHERE pool = 'type:museum'", Db.p()), "a third-party photo needs its credit");
    }
}
