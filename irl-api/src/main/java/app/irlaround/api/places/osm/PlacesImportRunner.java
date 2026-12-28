package app.irlaround.api.places.osm;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import app.irlaround.api.places.osm.OsmDataset.Data;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Loads the OSM datasets into the database when the application is started with {@code --irl.places.import=<slug|all|a,b>}.
 * Options: {@code --irl.places.dry-run=true} (report only), {@code --irl.places.data-dir=<dir>} (default data/places), and
 * {@code --irl.places.exit=true} (stop the application when done, for scripts). It never calls the network: datasets are
 * produced by scripts/import-places-fetch.mjs.
 */
@Component
@Order(10)
@ConditionalOnProperty(prefix = "irl.places", name = "import")
public class PlacesImportRunner implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(PlacesImportRunner.class);

    private final OsmImporter importer;
    private final ObjectMapper json;
    private final Environment environment;
    private final ConfigurableApplicationContext context;

    public PlacesImportRunner(OsmImporter importer, ObjectMapper json, Environment environment, ConfigurableApplicationContext context) {
        this.importer = importer;
        this.json = json;
        this.environment = environment;
        this.context = context;
    }

    @Override
    public void run(ApplicationArguments args) throws IOException {
        String selection = environment.getProperty("irl.places.import", "");
        boolean dryRun = Boolean.parseBoolean(environment.getProperty("irl.places.dry-run", "false"));
        Path directory = dataDirectory(environment.getProperty("irl.places.data-dir"));
        List<String> slugs = new ArrayList<>();
        if (selection.equalsIgnoreCase("all")) {
            try (var files = Files.list(directory)) {
                files.map(p -> p.getFileName().toString()).filter(n -> n.endsWith(".jsonl.gz")).map(n -> n.substring(0, n.length() - ".jsonl.gz".length()))
                        .sorted().forEach(slugs::add);
            }
        } else {
            for (String slug : selection.split(",")) if (!slug.isBlank()) slugs.add(slug.strip());
        }
        int failures = 0;
        for (String slug : slugs) {
            try {
                importOne(slug, directory, dryRun);
            } catch (IOException | RuntimeException e) {
                failures++;
                log.error("Places import for {} failed: {}", slug, e.getClass().getSimpleName() + " " + e.getMessage());
            }
        }
        log.info("Places import finished: {} city(ies), {} failed{}", slugs.size(), failures, dryRun ? " (dry run, nothing written)" : "");
        if (Boolean.parseBoolean(environment.getProperty("irl.places.exit", "false"))) {
            int code = failures == 0 ? 0 : 1;
            System.exit(SpringApplication.exit(context, () -> code));
        }
    }

    private void importOne(String slug, Path directory, boolean dryRun) throws IOException {
        CityArea city = importer.city(slug).orElseThrow(() -> new IllegalStateException("Unknown city " + slug));
        Path file = directory.resolve(slug + ".jsonl.gz");
        if (!Files.isRegularFile(file)) throw new IOException("No dataset at " + file + " (run scripts/import-places.ps1 -City " + slug + " -Fetch)");
        Data data = OsmDataset.readFile(file, json);
        log.info("Importing {} from {} ({} OSM objects, fetched {})", slug, file, data.elements().size(), data.meta().get("fetchedAt"));
        System.out.println(importer.importCity(city, data.elements(), dryRun));
    }

    private static Path dataDirectory(String configured) {
        if (configured != null && !configured.isBlank()) return Path.of(configured).toAbsolutePath();
        for (Path candidate : List.of(Path.of("data", "places"), Path.of("..", "data", "places"))) {
            if (Files.isDirectory(candidate)) return candidate.toAbsolutePath().normalize();
        }
        return Path.of("data", "places").toAbsolutePath();
    }
}
