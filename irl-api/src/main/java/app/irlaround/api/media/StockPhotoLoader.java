package app.irlaround.api.media;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * Keeps the photos in {@code data/photos/manifest.json} in step with the database at every start: {@code category} and {@code type}
 * photos fill the representative pools (table irl.stock_photos), {@code place-osm} photos become the cover of that
 * OpenStreetMap place when it has none, and every stored library photo gets its author, licence and source ({@link PhotoLicence}).
 * Photos removed from the manifest leave the pools and the places, so a takedown needs only a new file list.
 */
@Component
@Order(20) // after the places import, so that new places get their photo on the same start
public class StockPhotoLoader implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(StockPhotoLoader.class);
    private static final long MAX_BYTES = 5L * 1024 * 1024;

    private final Db db;
    private final MediaController media;
    private final ObjectMapper json;
    private final Path manifest;

    public StockPhotoLoader(Db db, MediaController media, ObjectMapper json, @Value("${irl.stock-photos.manifest:data/photos/manifest.json}") String manifest) {
        this.db = db;
        this.media = media;
        this.json = json;
        this.manifest = Path.of(manifest);
    }

    @Override
    public void run(ApplicationArguments args) {
        load(manifest);
    }

    /** A missing manifest changes nothing. */
    public void load(Path file) {
        if (!Files.isRegularFile(file)) return;
        JsonNode items;
        try {
            items = json.readTree(Files.readString(file));
        } catch (IOException e) {
            log.warn("The photo manifest could not be read: {}", e.getClass().getSimpleName());
            return;
        }
        Path base = file.toAbsolutePath().getParent().normalize();
        // A library photo no longer listed (taken down, or replaced by a better file) comes off its places; this run and the
        // curated lists then fill the empty covers again. Covers people uploaded (with an owner) are never touched.
        List<String> listed = new ArrayList<>();
        for (JsonNode item : items) listed.add(item.path("sha256").asText());
        int dropped = listed.isEmpty() ? 0 : db.update("UPDATE irl.venues v SET cover_media_id = NULL, updated_at = now() FROM irl.media_assets m "
                + "WHERE v.cover_media_id = m.id AND m.owner_id IS NULL AND (m.attribution IS NOT NULL OR m.license = 'own') AND m.sha256 NOT IN (:listed)",
                Db.p("listed", listed));
        Set<String> wanted = new LinkedHashSet<>();
        List<MapSqlParameterSource> licences = new ArrayList<>();
        int pooled = 0, places = 0, failed = 0;
        for (JsonNode item : items) {
            PhotoLicence licence = PhotoLicence.of(item);
            if (!licence.isEmpty()) licences.add(licence.params().addValue("sha", item.path("sha256").asText()));
            String kind = item.path("kind").asText();
            List<String> pools = pools(item);
            String osmRef = kind.equals("place-osm") ? item.path("osmRef").asText(null) : null;
            if (pools.isEmpty() && osmRef == null) continue;
            if (osmRef != null && !db.exists("SELECT 1 FROM irl.venues WHERE osm_ref = :r AND cover_media_id IS NULL", Db.p("r", osmRef))) continue;
            try {
                UUID id = store(base, item);
                if (id == null) {
                    failed++;
                    continue;
                }
                if (osmRef != null) {
                    places += db.update("UPDATE irl.venues SET cover_media_id = :m, updated_at = now() WHERE osm_ref = :r AND cover_media_id IS NULL",
                            Db.p("m", id, "r", osmRef));
                    continue;
                }
                db.update("UPDATE irl.media_assets SET stock = true WHERE id = :id AND NOT stock", Db.p("id", id));
                for (String pool : pools) {
                    pooled += db.update("INSERT INTO irl.stock_photos (pool, media_id) VALUES (:p, :m) ON CONFLICT DO NOTHING", Db.p("p", pool, "m", id));
                    wanted.add(pool + " " + id);
                }
            } catch (IOException | RuntimeException e) {
                failed++;
            }
        }
        // author, licence and source of every library photo stored so far, including those loaded before these were kept
        db.batch(PhotoLicence.BY_CONTENT, licences);
        int removed = wanted.isEmpty() ? 0
                : db.update("DELETE FROM irl.stock_photos WHERE pool || ' ' || media_id::text NOT IN (:keep)", Db.p("keep", wanted));
        if (pooled + places + removed + dropped + failed > 0)
            log.info("Photos: {} added to representative pools, {} removed, {} places given their own photo, {} old place photos dropped, {} unusable",
                    pooled, removed, places, dropped, failed);
    }

    private static List<String> pools(JsonNode item) {
        List<String> pools = new ArrayList<>();
        switch (item.path("kind").asText()) {
            case "category" -> pools.add("category:" + item.path("category").asText());
            case "type" -> pools.add("type:" + item.path("type").asText());
            default -> { }
        }
        item.path("pools").forEach(p -> pools.add(p.asText()));
        return pools;
    }

    private UUID store(Path base, JsonNode item) throws IOException {
        String sha = item.path("sha256").asText();
        var existing = db.one("SELECT id FROM irl.media_assets WHERE owner_id IS NULL AND sha256 = :s AND status = 'ready' LIMIT 1",
                Db.p("s", sha), (rs, i) -> Db.uuid(rs, "id"));
        if (existing.isPresent()) return existing.get();
        Path file = base.resolve(item.path("file").asText()).normalize();
        String credit = item.path("attributionText").asText(null);
        boolean ours = item.path("ai").asBoolean(); // generated pictures have nobody to credit; third-party photos always do
        if ((credit == null && !ours) || !file.startsWith(base) || !Files.isRegularFile(file) || Files.size(file) > MAX_BYTES) return null;
        return media.store(null, Files.readAllBytes(file), sha, item.path("alt").asText(null), credit).id();
    }
}
