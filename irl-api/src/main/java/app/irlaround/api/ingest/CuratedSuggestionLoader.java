package app.irlaround.api.ingest;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Stream;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import app.irlaround.api.events.Cities;
import app.irlaround.api.media.MediaController;
import app.irlaround.api.media.PhotoLicence;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.places.osm.OsmImporter;
import app.irlaround.api.venues.VenueService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

/**
 * Loads the curated suggestions in {@code data/curated/*.csv} (public landmarks, outdoor places and ideas: no dates, no prices). Columns:
 * title, description, category, venue, address, locality, lat, lng, kind, image_file, attribution (the photo credit, kept on the image),
 * source_note (where the data came from; naming OpenStreetMap puts its credit on the venue), an optional type (an irl.venue_types id;
 * without it outdoor places are parks and landmarks heritage sites) and an optional city (default the first live city).
 * Each row becomes a venue (confidence suggestion, source curated) and an undated suggestion event at it. Safe to run again: rows are matched
 * by a stable external id and by place name, never duplicated. Files named {@code *.hi.csv} (city, title, description_hi) add the Hindi text,
 * matched by city and title. Photos listed in the image directory's manifest.json keep their author, licence and source.
 */
@Component
public class CuratedSuggestionLoader {
    private static final String SOURCE_NAME = "IRL Around curated suggestions";
    private static final Set<String> KINDS = Set.of("venue", "landmark", "outdoor");
    private static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;

    public record Result(int venuesCreated, int eventsCreated, int updated, int skipped, List<String> errors) { }

    private final Db db;
    private final Cities cities;
    private final EventIngestionService ingestion;
    private final MediaController media;
    private final ObjectMapper json;

    public CuratedSuggestionLoader(Db db, Cities cities, EventIngestionService ingestion, MediaController media, ObjectMapper json) {
        this.db = db;
        this.cities = cities;
        this.ingestion = ingestion;
        this.media = media;
        this.json = json;
    }

    /** Every *.csv in the directory, in name order. A missing directory loads nothing. Photos come from the sibling {@code photos} directory if present. */
    public Result loadDirectory(Path dir) {
        Path photos = dir == null || dir.toAbsolutePath().getParent() == null ? null : dir.toAbsolutePath().resolveSibling("photos");
        return loadDirectory(dir, photos != null && Files.isDirectory(photos) ? photos : dir);
    }

    public Result loadDirectory(Path dir, Path images) {
        Counts total = new Counts();
        if (dir == null || !Files.isDirectory(dir)) return total.result();
        total.licences = licences(images);
        List<Path> files;
        try (Stream<Path> stream = Files.list(dir)) {
            files = stream.filter(f -> f.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".csv")).sorted().toList();
        } catch (IOException e) {
            total.errors.add(dir.getFileName() + ": the directory could not be read");
            return total.result();
        }
        List<Path> translations = files.stream().filter(f -> isTranslation(f.getFileName().toString())).toList();
        for (Path file : translations) read(file, total, text -> addHindi(text, file.getFileName().toString(), total));
        for (Path file : files) {
            if (!translations.contains(file)) read(file, total, text -> load(text, file.getFileName().toString(), images, total));
        }
        return total.result();
    }

    public Result loadCsv(String csv, String label, Path images) {
        Counts total = new Counts();
        total.licences = licences(images);
        load(csv, label, images, total);
        return total.result();
    }

    private Map<String, PhotoLicence> licences(Path images) {
        return images == null ? Map.of() : PhotoLicence.byContent(images.resolve("manifest.json"), json);
    }

    private static boolean isTranslation(String name) {
        return name.toLowerCase(Locale.ROOT).endsWith(".hi.csv");
    }

    private static void read(Path file, Counts total, Consumer<String> use) {
        try {
            use.accept(Files.readString(file, StandardCharsets.UTF_8));
        } catch (IOException e) {
            total.errors.add(file.getFileName() + ": the file could not be read");
        }
    }

    private static void addHindi(String csv, String label, Counts out) {
        List<List<String>> rows = Csv.parse(csv);
        if (rows.isEmpty()) return;
        Map<String, Integer> col = header(rows.get(0));
        if (!col.containsKey("city") || !col.containsKey("title") || !col.containsKey("description_hi")) {
            out.errors.add(label + ": expected the columns city, title, description_hi");
            return;
        }
        for (List<String> row : rows.subList(1, rows.size())) {
            String city = cell(row, col, "city"), title = cell(row, col, "title"), text = cell(row, col, "description_hi");
            if (city != null && title != null && text != null) out.hindi.put(key(city, title), truncate(text, 3000));
        }
    }

    private static Map<String, Integer> header(List<String> row) {
        Map<String, Integer> col = new HashMap<>();
        for (int i = 0; i < row.size(); i++) col.put(row.get(i).strip().toLowerCase(Locale.ROOT), i);
        return col;
    }

    private static String key(String city, String title) {
        return (city + "|" + title).toLowerCase(Locale.ROOT);
    }

    private static final class Counts {
        int venues, events, updated, skipped;
        final List<String> errors = new ArrayList<>();
        final Map<String, String> hindi = new HashMap<>();
        Map<String, PhotoLicence> licences = Map.of();

        Result result() {
            return new Result(venues, events, updated, skipped, List.copyOf(errors));
        }
    }

    private void load(String csv, String label, Path images, Counts out) {
        List<List<String>> rows = Csv.parse(csv);
        if (rows.isEmpty()) return;
        Map<String, Integer> col = header(rows.get(0));
        for (String required : List.of("title", "category", "lat", "lng")) {
            if (!col.containsKey(required)) {
                out.errors.add(label + ": missing column " + required);
                return;
            }
        }
        UUID source = ensureSource();
        Map<String, String> categories = categories();
        Set<String> types = new HashSet<>(db.column("SELECT id FROM irl.venue_types", Db.p(), String.class));
        for (int r = 1; r < rows.size(); r++) {
            List<String> row = rows.get(r);
            String at = label + ":" + (r + 1);
            try {
                String message = importRow(source, categories, types, row, col, images, out);
                if (message != null) {
                    out.skipped++;
                    out.errors.add(at + ": " + message);
                }
            } catch (RuntimeException e) {
                out.skipped++;
                out.errors.add(at + ": " + (e.getMessage() == null ? "the row could not be loaded" : e.getMessage()));
            }
        }
    }

    private UUID ensureSource() {
        return db.one("INSERT INTO irl.event_sources (kind, name, permission_status, enabled, license_note) VALUES ('editorial', :n, 'permitted', true, "
                        + "'Curated by the IRL Around team from public places; no third-party event data.') ON CONFLICT (kind, name) DO UPDATE SET enabled = true "
                        + "RETURNING id", Db.p("n", SOURCE_NAME), (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
    }

    private Map<String, String> categories() {
        Map<String, String> map = new HashMap<>();
        db.list("SELECT id, name_en, name_hi FROM irl.categories", Db.p(), (rs, i) -> new String[]{rs.getString("id"), rs.getString("name_en"), rs.getString("name_hi")}).forEach(c -> {
            map.put(c[0].toLowerCase(Locale.ROOT), c[0]);
            map.put(c[1].toLowerCase(Locale.ROOT), c[0]);
            map.put(c[2].toLowerCase(Locale.ROOT), c[0]);
        });
        return map;
    }

    private static String cell(List<String> row, Map<String, Integer> col, String name) {
        Integer i = col.get(name);
        return i == null || i >= row.size() ? null : Text.clean(row.get(i));
    }

    /** @return null when the row was loaded, else why it was skipped */
    private String importRow(UUID source, Map<String, String> categories, Set<String> types, List<String> row, Map<String, Integer> col, Path images, Counts out) {
        String title = cell(row, col, "title");
        if (title == null) return "missing title";
        String citySlug = cell(row, col, "city");
        Cities.Info city = (citySlug == null ? cities.primary() : cities.bySlug(citySlug).filter(c -> !"hidden".equals(c.status()))).orElse(null);
        if (city == null) return "unknown city";
        String category = categories.get(String.valueOf(cell(row, col, "category")).toLowerCase(Locale.ROOT));
        if (category == null) return "unknown category";
        double lat, lng;
        try {
            lat = Double.parseDouble(String.valueOf(cell(row, col, "lat")));
            lng = Double.parseDouble(String.valueOf(cell(row, col, "lng")));
        } catch (NumberFormatException e) {
            return "invalid coordinates";
        }
        if (Double.isNaN(lat) || Double.isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return "invalid coordinates";
        if (!cities.contains(city.id(), lat, lng)) return "the place is outside " + city.name();
        String kind = String.valueOf(cell(row, col, "kind")).toLowerCase(Locale.ROOT);
        if (!KINDS.contains(kind)) kind = "venue";
        String type = cell(row, col, "type");
        if (type != null) {
            type = type.toLowerCase(Locale.ROOT);
            if (!types.contains(type)) return "unknown type";
        }
        String venueName = cell(row, col, "venue");
        if (venueName == null) venueName = title;
        String description = cell(row, col, "description");
        String address = cell(row, col, "address");
        String locality = cell(row, col, "locality");
        String attribution = cell(row, col, "attribution");
        String sourceNote = cell(row, col, "source_note");
        lat = Geo.round(lat);
        lng = Geo.round(lng);

        boolean[] created = {false};
        String placeCredit = sourceNote != null && sourceNote.contains("OpenStreetMap") ? OsmImporter.ATTRIBUTION : null;
        UUID venueId = venue(city, venueName, description, address, locality, lat, lng, kind, type, category, attribution, placeCredit,
                cell(row, col, "image_file"), images, created, out);
        if (created[0]) out.venues++;
        String external = "curated:" + sha1(city.slug() + "|" + venueName.toLowerCase(Locale.ROOT) + "|" + title.toLowerCase(Locale.ROOT));
        var result = ingestion.upsert(source, new EventIngestionService.Item(external, city.id(), title, description, category, venueId, lat, lng, venueName, address, null, null,
                null, null, null, null, null, sourceNote != null && sourceNote.startsWith("https://") ? sourceNote : null, null, true));
        switch (result.outcome()) {
            case CREATED -> out.events++;
            case UPDATED -> out.updated++;
            case UNCHANGED -> { }
            default -> {
                return result.message();
            }
        }
        String hindi = out.hindi.get(key(city.slug(), title));
        if (hindi != null) {
            db.update("UPDATE irl.events SET description_hi = :hi WHERE id = :id AND description_hi IS DISTINCT FROM :hi", Db.p("hi", hindi, "id", result.eventId()));
            db.update("UPDATE irl.venues SET description_hi = :hi WHERE id = :id AND description = :d AND description_hi IS DISTINCT FROM :hi",
                    Db.p("hi", hindi, "id", venueId, "d", truncate(description, 3000)));
        }
        return null;
    }

    private UUID venue(Cities.Info city, String name, String description, String address, String locality, double lat, double lng, String kind, String type, String category,
                       String photoCredit, String placeCredit, String imageFile, Path images, boolean[] created, Counts out) {
        // a listing merged away (places/PlaceCorrections) answers for the place kept instead of being created again
        var existing = db.one("SELECT t.id, t.cover_media_id FROM irl.venues v JOIN irl.venues t ON t.id = coalesce(v.merged_into, v.id) "
                        + "WHERE v.city_id = :c AND (v.status <> 'hidden' OR v.merged_into IS NOT NULL) AND lower(v.name) = lower(:n) "
                        + "AND ST_DWithin(v.location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, 250) "
                        + "ORDER BY (v.merged_into IS NULL) DESC, (v.source = 'curated') DESC, v.created_at LIMIT 1",
                Db.p("c", city.id(), "n", name, "lat", lat, "lng", lng), (rs, i) -> new UUID[]{Db.uuid(rs, "id"), Db.uuid(rs, "cover_media_id")}).orElse(null);
        UUID cover = existing == null ? null : existing[1];
        if (cover == null && imageFile != null) cover = image(imageFile, images, name, photoCredit, out);
        if (existing != null) {
            if (cover != null && existing[1] == null)
                db.update("UPDATE irl.venues SET cover_media_id = :cover, updated_at = now() WHERE id = :id", Db.p("cover", cover, "id", existing[0]));
            // our own rows follow the file; a place from another source only gets the text it was missing
            db.update("UPDATE irl.venues SET description = :d, updated_at = now() WHERE id = :id AND (description IS NULL OR source = 'curated') "
                    + "AND description IS DISTINCT FROM :d AND cast(:d AS text) IS NOT NULL", Db.p("d", truncate(description, 3000), "id", existing[0]));
            if (type != null)
                db.update("UPDATE irl.venues SET venue_type = :t, updated_at = now() WHERE id = :id AND source = 'curated' AND venue_type <> :t",
                        Db.p("t", type, "id", existing[0]));
            return existing[0];
        }
        UUID id = UUID.randomUUID();
        String venueType = type != null ? type : venueType(kind, category);
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, description, address, locality, location, category_ids, kind, cover_media_id, status, confidence, venue_type, source, attribution) "
                        + "VALUES (:id, :city, :slug, :name, :description, :address, :locality, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, cast(:cats AS text[]), :kind, :cover, "
                        + "'active', 'suggestion', :type, 'curated', :attribution)",
                Db.p("id", id, "city", city.id(), "slug", uniqueSlug(city.id(), name), "name", truncate(name, 120), "description", truncate(description, 3000),
                        "address", truncate(address, 300), "locality", truncate(locality, 80), "lat", lat, "lng", lng, "cats", "{\"" + category + "\"}", "kind", kind,
                        "cover", cover, "type", venueType, "attribution", placeCredit));
        created[0] = true;
        return id;
    }

    private String venueType(String kind, String category) {
        if (kind.equals("outdoor")) return "park";
        if (kind.equals("landmark")) return "heritage";
        return db.one("SELECT id FROM irl.venue_types WHERE category_id = :c ORDER BY sort_order LIMIT 1", Db.p("c", category), (rs, i) -> rs.getString("id")).orElse("other");
    }

    private UUID image(String file, Path base, String alt, String attribution, Counts out) {
        if (base == null) return null;
        try {
            Path root = base.toAbsolutePath().normalize();
            Path path = root.resolve(file).normalize();
            if (!path.startsWith(root) || !Files.isRegularFile(path) || Files.size(path) > MAX_IMAGE_BYTES) {
                out.errors.add(file + ": the photo was not found or is too large");
                return null;
            }
            byte[] data = Files.readAllBytes(path);
            String sha = HexFormat.of().formatHex(app.irlaround.api.security.Tokens.sha256(data));
            ImageRef ref = media.store(null, data, sha, alt, attribution);
            PhotoLicence licence = out.licences.get(sha);
            if (licence != null) licence.apply(db, ref.id());
            return ref.id();
        } catch (IOException | RuntimeException e) {
            out.errors.add(file + ": the photo could not be used");
            return null;
        }
    }

    private String uniqueSlug(UUID cityId, String name) {
        String base = VenueService.slugBase(name);
        if (!db.exists("SELECT 1 FROM irl.venues WHERE city_id = :c AND slug = :s", Db.p("c", cityId, "s", base))) return base;
        for (int attempt = 0; attempt < 8; attempt++) {
            String slug = base + "-" + Text.slugSuffix();
            if (!db.exists("SELECT 1 FROM irl.venues WHERE city_id = :c AND slug = :s", Db.p("c", cityId, "s", slug))) return slug;
        }
        return base + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private static String truncate(String value, int max) {
        return value == null ? null : value.length() <= max ? value : value.substring(0, max);
    }

    private static String sha1(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
