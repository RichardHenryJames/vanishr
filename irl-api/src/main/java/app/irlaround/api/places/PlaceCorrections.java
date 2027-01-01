package app.irlaround.api.places;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.ingest.Csv;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Hand-checked fixes to imported and curated places, {@code data/places/corrections.csv} with the columns city, place, fix,
 * value; a place is an OpenStreetMap id or {@code name:<name>} (the curated listing first). Applied at every start after the
 * loaders, and a fix already applied or naming a place that is not there changes nothing:
 * <ul>
 * <li>{@code same-as}: the place is the one in {@code value} listed twice. The kept place takes its events, visits, photos,
 * plan options and collection entries (and its photo if it has none); the extra listing is hidden and remembered, so later
 * curated loads use the kept place.</li>
 * <li>{@code closed}: the place no longer exists; it is hidden and its curated suggestions are removed.</li>
 * <li>{@code type}: the venue type is {@code value} (with that type's category).</li>
 * </ul>
 */
@Component
@Order(30)
public class PlaceCorrections implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(PlaceCorrections.class);

    private final Db db;
    private final TransactionTemplate tx;
    private final Path file;

    public PlaceCorrections(Db db, PlatformTransactionManager transactions, @Value("${irl.places.corrections-file:data/places/corrections.csv}") String file) {
        this.db = db;
        this.tx = new TransactionTemplate(transactions);
        this.file = Path.of(file);
    }

    @Override
    public void run(ApplicationArguments args) {
        apply(file);
    }

    /** @return how many places changed */
    public int apply(Path list) {
        if (!Files.isRegularFile(list)) return 0;
        List<List<String>> rows;
        try {
            rows = Csv.parse(Files.readString(list, StandardCharsets.UTF_8));
        } catch (IOException e) {
            log.warn("The place corrections could not be read: {}", e.getClass().getSimpleName());
            return 0;
        }
        int changed = 0;
        for (List<String> row : rows.subList(Math.min(1, rows.size()), rows.size())) {
            if (row.size() < 3) continue;
            String city = row.get(0).strip(), value = row.size() > 3 ? row.get(3).strip() : "";
            UUID place = find(city, row.get(1));
            if (place == null) continue;
            switch (row.get(2).strip()) {
                case "same-as" -> {
                    UUID keep = find(city, value);
                    if (keep == null || keep.equals(place)) continue;
                    tx.executeWithoutResult(status -> merge(keep, place));
                    changed++;
                }
                case "closed" -> {
                    tx.executeWithoutResult(status -> close(place));
                    changed++;
                }
                case "type" -> changed += retype(place, value);
                default -> log.warn("Unknown place correction: {}", row.get(2));
            }
        }
        if (changed > 0) log.info("Place corrections: {} places changed", changed);
        return changed;
    }

    private UUID find(String city, String ref) {
        String r = ref.strip();
        boolean byName = r.startsWith("name:");
        String match = byName ? "lower(v.name) = lower(:r)" : "v.osm_ref = :r";
        return db.one("SELECT v.id FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE c.slug = :city AND v.status = 'active' AND "
                        + match + " ORDER BY (v.source = 'curated') DESC, v.created_at, v.id LIMIT 1",
                Db.p("city", city, "r", byName ? r.substring("name:".length()).strip() : r), (rs, i) -> Db.uuid(rs, "id")).orElse(null);
    }

    private int retype(UUID place, String type) {
        // categories follow the type; ones added by curated suggestions stay
        return db.update("UPDATE irl.venues v SET venue_type = t.id, category_ids = ARRAY[t.category_id] || ARRAY(SELECT c FROM unnest(v.category_ids) AS c "
                + "WHERE c <> t.category_id AND c IS DISTINCT FROM (SELECT o.category_id FROM irl.venue_types o WHERE o.id = v.venue_type)), updated_at = now() "
                + "FROM irl.venue_types t WHERE v.id = :id AND t.id = :type AND v.venue_type <> t.id", Db.p("id", place, "type", type));
    }

    private void close(UUID place) {
        var p = Db.p("id", place);
        db.update("UPDATE irl.events SET status = 'removed', updated_at = now() WHERE venue_id = :id AND confidence = 'suggestion' AND status = 'published'", p);
        db.update("UPDATE irl.venues SET status = 'hidden', import_hidden = false, updated_at = now() WHERE id = :id", p);
    }

    private void merge(UUID keep, UUID drop) {
        var p = Db.p("keep", keep, "drop", drop);
        // a second curated suggestion for the same place would be listed twice
        db.update("UPDATE irl.events SET status = 'removed', duplicate_of = (SELECT k.id FROM irl.events k WHERE k.venue_id = :keep "
                + "AND k.confidence = 'suggestion' AND k.status = 'published' ORDER BY k.created_at, k.id LIMIT 1), updated_at = now() "
                + "WHERE venue_id = :drop AND confidence = 'suggestion' AND status = 'published' "
                + "AND EXISTS (SELECT 1 FROM irl.events k WHERE k.venue_id = :keep AND k.confidence = 'suggestion' AND k.status = 'published')", p);
        db.update("UPDATE irl.events SET venue_id = :keep, updated_at = now() WHERE venue_id = :drop", p);
        db.update("UPDATE irl.venue_visits d SET venue_id = :keep WHERE d.venue_id = :drop AND NOT EXISTS (SELECT 1 FROM irl.venue_visits k "
                + "WHERE k.venue_id = :keep AND k.user_id = d.user_id AND k.visit_date = d.visit_date)", p);
        db.update("DELETE FROM irl.venue_visits WHERE venue_id = :drop", p);
        db.update("UPDATE irl.venue_photos SET venue_id = :keep WHERE venue_id = :drop", p);
        db.update("UPDATE irl.venue_organizers d SET venue_id = :keep WHERE d.venue_id = :drop AND NOT EXISTS (SELECT 1 FROM irl.venue_organizers k "
                + "WHERE k.venue_id = :keep AND k.organizer_id = d.organizer_id)", p);
        db.update("DELETE FROM irl.venue_organizers WHERE venue_id = :drop", p);
        db.update("UPDATE irl.squad_plan_options SET venue_id = :keep WHERE venue_id = :drop", p);
        db.update("UPDATE irl.curated_collection_items d SET item_id = :keep WHERE d.item_type = 'venue' AND d.item_id = :drop AND NOT EXISTS "
                + "(SELECT 1 FROM irl.curated_collection_items k WHERE k.collection_id = d.collection_id AND k.item_type = 'venue' AND k.item_id = :keep)", p);
        db.update("DELETE FROM irl.curated_collection_items WHERE item_type = 'venue' AND item_id = :drop", p);
        db.update("UPDATE irl.venues k SET cover_media_id = coalesce(k.cover_media_id, d.cover_media_id), popularity = greatest(k.popularity, d.popularity), "
                + "updated_at = now() FROM irl.venues d WHERE k.id = :keep AND d.id = :drop", p);
        db.update("UPDATE irl.venues SET status = 'hidden', import_hidden = false, merged_into = :keep, updated_at = now() WHERE id = :drop", p);
    }
}
