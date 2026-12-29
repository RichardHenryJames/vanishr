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
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;

class StockPhotoTest extends IrlIntegrationTest {
    @Autowired StockPhotoLoader loader;
    @TempDir Path folder;

    /** Other tests must not get representative photos. */
    @AfterEach
    void emptyPools() {
        db.update("DELETE FROM irl.stock_photos", Db.p());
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
        assertEquals("Photo: A / CC0", generic.get("cover").get("attribution").asText());
        assertEquals(1, generic.get("images").size(), "the gallery shows the same photo");
        JsonNode own = get("/v1/venues/" + landmark, null).json().get("cover");
        assertFalse(own.get("representative").asBoolean());
        assertEquals("Photo: B / CC0", own.get("attribution").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.stock_photos WHERE pool = 'type:cafe'", Db.p()), "loading twice adds nothing");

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
