package app.irlaround.api.places.osm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.GZIPOutputStream;
import app.irlaround.api.common.Geo;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** Reading datasets: JSONL (gz) as the fetcher writes it and raw Overpass JSON as recorded; and a privacy check of the committed files. */
class OsmDatasetTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void readsRawOverpassJson() throws IOException {
        try (InputStream in = OsmDatasetTest.class.getResourceAsStream("/places/overpass-blr-sample.json")) {
            OsmDataset.Data data = OsmDataset.read(in, JSON);
            assertTrue(data.elements().size() > 80);
            assertTrue(data.meta().isEmpty());
            OsmElement way = data.elements().stream().filter(e -> e.type().equals("way")).findFirst().orElseThrow();
            assertTrue(way.lat() > 12 && way.lon() > 77, "ways and relations use their centre point");
        }
    }

    @Test
    void readsTheFetchersJsonlGzWithItsMetaLine(@TempDir Path dir) throws IOException {
        String jsonl = "{\"meta\":{\"city\":\"blr\",\"fetchedAt\":\"2026-12-28T14:23:27.490Z\"}}\n"
                + "{\"type\":\"node\",\"id\":1,\"lat\":12.97,\"lon\":77.59,\"n\":9,\"tags\":{\"name\":\"A Cafe\",\"amenity\":\"cafe\"}}\n"
                + "{\"type\":\"way\",\"id\":2,\"center\":{\"lat\":12.98,\"lon\":77.6},\"n\":3,\"tags\":{\"name\":\"A Park\",\"leisure\":\"park\"}}\n"
                + "{\"type\":\"node\",\"id\":3,\"tags\":{\"name\":\"No Position\"}}\n";
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(bytes)) {
            gzip.write(jsonl.getBytes(StandardCharsets.UTF_8));
        }
        Path file = dir.resolve("blr.jsonl.gz");
        Files.write(file, bytes.toByteArray());
        OsmDataset.Data data = OsmDataset.readFile(file, JSON);
        assertEquals("blr", data.meta().get("city"));
        assertEquals(2, data.elements().size(), "objects without a position are dropped");
        assertEquals(9, data.elements().get(0).tagCount(), "the fetcher records how many tags the object had");
        assertEquals("way/2", data.elements().get(1).ref());
    }

    @Test
    void committedDatasetsAreWithinTheirCitiesAndCarryNoContactDetails() throws IOException {
        Path directory = Path.of("..", "data", "places");
        assumeTrue(Files.isDirectory(directory), "datasets are not in this checkout");
        int checked = 0;
        for (CityRegistry.Entry city : CityRegistry.read(directory.resolve(CityRegistry.FILE), JSON)) {
            Path file = directory.resolve(city.slug() + ".jsonl.gz");
            if (!Files.isRegularFile(file)) continue;
            OsmDataset.Data data = OsmDataset.readFile(file, JSON);
            assertFalse(data.elements().isEmpty(), file.toString());
            assertEquals(city.slug(), data.meta().get("city"));
            assertNotNull(data.meta().get("fetchedAt"));
            for (OsmElement e : data.elements()) {
                // nodes are inside the circle; the centre of a big way or relation (a lake, a park) can lie outside it (the importer then skips it)
                double slack = e.type().equals("node") ? 1.0 : 25.0;
                assertTrue(Geo.haversineKm(city.lat(), city.lng(), e.lat(), e.lon()) <= city.radiusKm() + slack, city.slug() + " " + e.ref());
                for (String key : e.tags().keySet()) {
                    assertFalse(key.contains("phone") || key.contains("mobile") || key.contains("email") || key.contains("fax") || key.startsWith("contact:") && !key.equals("contact:website"),
                            "contact detail tag in dataset: " + key);
                }
                assertTrue(e.tag("name") != null || e.tag("name:en") != null, e.ref());
            }
            checked++;
        }
        assumeTrue(checked > 0, "no dataset files");
    }
}
