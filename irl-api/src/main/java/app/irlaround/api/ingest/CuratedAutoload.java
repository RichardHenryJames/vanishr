package app.irlaround.api.ingest;

import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** Loads the curated suggestions at startup when {@code irl.curated.autoload=true} (directory: {@code irl.curated.dir}, default data/curated). */
@Component
@Order(25) // after places and their photos, before the place corrections
@ConditionalOnProperty(prefix = "irl.curated", name = "autoload", havingValue = "true")
public class CuratedAutoload implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(CuratedAutoload.class);
    private final CuratedSuggestionLoader loader;
    private final String directory;

    public CuratedAutoload(CuratedSuggestionLoader loader, @Value("${irl.curated.dir:data/curated}") String directory) {
        this.loader = loader;
        this.directory = directory;
    }

    @Override
    public void run(ApplicationArguments args) {
        var result = loader.loadDirectory(Path.of(directory));
        log.info("Curated suggestions: {} venues, {} suggestions created, {} updated, {} skipped", result.venuesCreated(), result.eventsCreated(), result.updated(), result.skipped());
    }
}
