package app.irlaround.api.places.osm;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.places.osm.CityArea.Candidate;
import app.irlaround.api.places.osm.PlaceSelector.Selected;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loads OSM places into irl.venues for one city. Idempotent: places are matched on osm_ref, so running it again with the same data
 * changes nothing, and with newer data updates what changed. Rules that protect people's work:
 * <ul>
 *   <li>a row whose content no longer matches what the importer last wrote (import_hash) was edited by a person: only its
 *       popularity and import timestamps are refreshed, never its text, type or position;</li>
 *   <li>a row an admin hid (status hidden, not hidden by the importer) is left alone;</li>
 *   <li>a place that is already there as a curated or admin venue is not added again: that venue takes its OSM reference (and
 *       popularity) and keeps its content; a copy imported earlier is hidden unless people have plans there;</li>
 *   <li>a place that stops appearing is only hidden after two consecutive imports without it, and never while it has upcoming
 *       events or future "I'm going" entries; a place that comes back is shown again.</li>
 * </ul>
 */
@Component
public class OsmImporter {
    public static final String ATTRIBUTION = "© OpenStreetMap contributors";
    private static final Logger log = LoggerFactory.getLogger(OsmImporter.class);
    private static final int MISSES_BEFORE_HIDING = 2;

    private final Db db;
    private final Clock clock;

    public OsmImporter(Db db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    public Optional<CityArea> city(String slug) {
        return db.one("SELECT id, slug, timezone, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng, radius_km FROM irl.cities WHERE slug = :s",
                Db.p("s", slug), (rs, i) -> new CityArea(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("timezone"), rs.getDouble("lat"),
                        rs.getDouble("lng"), rs.getInt("radius_km")));
    }

    private record Existing(UUID id, UUID cityId, String slug, String name, String description, String address, String locality,
                            List<String> categoryIds, String kind, String website, String status, String source, String osmRef, String cuisine,
                            String hours, double popularity, String venueType, String hash, boolean importHidden, int missed, double lat, double lng) { }

    /** A venue someone else added (curated or admin), not yet linked to OpenStreetMap. */
    private record Own(UUID id, String venueType, double lat, double lng, Duplicates.Fingerprint name) { }

    @Transactional
    public ImportSummary importCity(CityArea city, Collection<OsmElement> elements, boolean dryRun) {
        return importCity(city, elements, List.of(), dryRun);
    }

    /** {@code areas} are the neighbourhood points of the dataset, used for the locality of places that do not name one. */
    @Transactional
    public ImportSummary importCity(CityArea city, Collection<OsmElement> elements, List<OsmDataset.Area> areas, boolean dryRun) {
        Map<String, String> categories = new HashMap<>();
        db.list("SELECT id, category_id FROM irl.venue_types", Db.p(), (rs, i) -> Map.entry(rs.getString("id"), Objects.toString(rs.getString("category_id"), "")))
                .forEach(e -> { if (!e.getValue().isEmpty()) categories.put(e.getKey(), e.getValue()); });
        OsmCleaner cleaner = new OsmCleaner(categories);

        Map<OsmCleaner.Skip, Integer> skips = new EnumMap<>(OsmCleaner.Skip.class);
        Map<String, Candidate> cleaned = new LinkedHashMap<>();
        for (OsmElement element : elements) {
            OsmCleaner.Result result = cleaner.clean(element, city);
            if (result.candidate() != null) cleaned.putIfAbsent(result.candidate().osmRef(), result.candidate());
            else skips.merge(result.skip(), 1, Integer::sum);
        }
        PlaceSelector.Selection selection = PlaceSelector.select(new ArrayList<>(cleaned.values()), areas);

        List<String> refs = selection.places().stream().map(s -> s.place().osmRef()).toList();
        Map<String, Existing> existing = loadExisting(city, refs, categories);
        Set<String> usedSlugs = new HashSet<>(db.column("SELECT slug FROM irl.venues WHERE city_id = :c", Db.p("c", city.id()), String.class));
        String cityName = db.one("SELECT name FROM irl.cities WHERE id = :c", Db.p("c", city.id()), (rs, i) -> rs.getString("name")).orElse("");
        List<Own> own = new ArrayList<>(db.list("SELECT id, name, venue_type, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng FROM irl.venues "
                        + "WHERE city_id = :c AND osm_ref IS NULL AND source IN ('curated', 'admin')", Db.p("c", city.id()),
                (rs, i) -> new Own(Db.uuid(rs, "id"), rs.getString("venue_type"), rs.getDouble("lat"), rs.getDouble("lng"),
                        Duplicates.fingerprint(withoutCityName(rs.getString("name"), cityName)))));
        Instant now = clock.instant();

        // A curated or admin venue for a place imported earlier (often under another spelling) hides the imported copy.
        Map<String, Existing> shadowed = new HashMap<>();
        for (Selected selected : selection.places()) {
            Existing e = existing.get(selected.place().osmRef());
            if (e == null || !"osm".equals(e.source()) || !e.cityId().equals(city.id()) || ("hidden".equals(e.status()) && !e.importHidden())) continue;
            if (takeMatch(own, selected.place(), cityName) != null) shadowed.put(e.osmRef(), e);
        }
        if (!shadowed.isEmpty()) {
            Set<UUID> busy = inUse(shadowed.values().stream().map(Existing::id).toList());
            shadowed.values().removeIf(e -> busy.contains(e.id()));
        }

        List<MapSqlParameterSource> inserts = new ArrayList<>(), contentUpdates = new ArrayList<>(), popularityUpdates = new ArrayList<>(),
                links = new ArrayList<>();
        List<UUID> touched = new ArrayList<>(), shadows = new ArrayList<>();
        int created = 0, updated = 0, unchanged = 0, protectedEdits = 0, adminHidden = 0, otherCity = 0, reappeared = 0;
        Set<String> seen = new HashSet<>();
        for (Selected selected : selection.places()) {
            Candidate c = selected.place();
            seen.add(c.osmRef());
            if (shadowed.containsKey(c.osmRef())) {
                shadows.add(shadowed.get(c.osmRef()).id());
                continue;
            }
            Existing e = existing.get(c.osmRef());
            if (e == null) {
                Own match = takeMatch(own, c, cityName);
                if (match != null) {
                    links.add(Db.p("id", match.id(), "ref", c.osmRef(), "popularity", selected.popularity(), "now", now));
                    continue;
                }
                inserts.add(insertParams(city, c, selected.popularity(), slugFor(c, usedSlugs), now));
                created++;
                continue;
            }
            if (!e.cityId().equals(city.id())) {
                otherCity++;
                continue;
            }
            if ("hidden".equals(e.status()) && !e.importHidden()) {
                adminHidden++;
                continue;
            }
            if (e.importHidden()) reappeared++;
            boolean edited = !"osm".equals(e.source()) || !Objects.equals(e.hash(), contentHash(e));
            if (edited) {
                protectedEdits++;
                if (Math.abs(e.popularity() - selected.popularity()) > 0.00005 || e.importHidden()) {
                    popularityUpdates.add(Db.p("id", e.id(), "popularity", selected.popularity(), "now", now));
                } else {
                    touched.add(e.id());
                }
                continue;
            }
            if (sameContent(e, c, selected.popularity()) && !e.importHidden()) {
                unchanged++;
                touched.add(e.id());
            } else {
                contentUpdates.add(updateParams(e.id(), c, selected.popularity(), now));
                updated++;
            }
        }

        int missedOnce = 0, hiddenMissing = 0, keptInUse = 0;
        boolean skipMissing = false;
        List<UUID> missed = new ArrayList<>(), hide = new ArrayList<>();
        List<Existing> cityRows = existing.values().stream().filter(e -> e.cityId().equals(city.id()) && "osm".equals(e.source())).toList();
        long activeOsm = cityRows.stream().filter(e -> "active".equals(e.status())).count();
        if (activeOsm > 0 && selection.places().size() < activeOsm / 2) skipMissing = true;
        if (!skipMissing) {
            List<Existing> gone = cityRows.stream().filter(e -> !seen.contains(e.osmRef()) && "active".equals(e.status()) && !e.importHidden()).toList();
            Set<UUID> inUse = gone.isEmpty() ? Set.of() : inUse(gone.stream().filter(e -> e.missed() + 1 >= MISSES_BEFORE_HIDING).map(Existing::id).toList());
            for (Existing e : gone) {
                if (e.missed() + 1 >= MISSES_BEFORE_HIDING) {
                    if (inUse.contains(e.id())) keptInUse++;
                    else { hide.add(e.id()); hiddenMissing++; }
                } else {
                    missed.add(e.id());
                    missedOnce++;
                }
            }
        }

        ImportSummary summary = new ImportSummary(city.slug(), dryRun, elements.size(), skipsByName(skips), selection.duplicates(), selection.cappedOut(),
                selection.places().size(), created, updated, unchanged, protectedEdits, adminHidden, otherCity, reappeared, missedOnce, hiddenMissing,
                keptInUse, skipMissing, links.size() + shadows.size(), selection.perType());
        if (dryRun) return summary;

        db.batch("UPDATE irl.venues SET osm_ref = :ref, popularity = :popularity, last_imported_at = :now WHERE id = :id AND osm_ref IS NULL", links);
        for (List<UUID> chunk : chunks(shadows, 1000)) {
            db.update("UPDATE irl.venues SET status = 'hidden', import_hidden = true, last_imported_at = :now, osm_missed_imports = 0 WHERE id IN (:ids)",
                    Db.p("now", now, "ids", chunk));
        }
        db.batch("INSERT INTO irl.venues (id, city_id, slug, name, description, address, locality, location, category_ids, kind, website, status, confidence, "
                + "source, osm_ref, attribution, cuisine, opening_hours_raw, popularity, last_imported_at, venue_type, import_hash, created_at, updated_at) "
                + "VALUES (:id, :city, :slug, :name, :description, :address, :locality, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, "
                + "CAST(:cats AS text[]), :kind, :website, 'active', 'confirmed', 'osm', :ref, :attribution, :cuisine, :hours, :popularity, :now, :type, :hash, :now, :now)",
                inserts);
        // Categories other than the old type's were added by curated suggestions (V1801) and stay.
        db.batch("UPDATE irl.venues SET name = :name, description = :description, address = :address, locality = :locality, "
                + "location = ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, kind = :kind, website = :website, "
                + "category_ids = CAST(:cats AS text[]) || ARRAY(SELECT c FROM unnest(category_ids) AS c WHERE c <> ALL (CAST(:cats AS text[])) "
                + "AND c IS DISTINCT FROM (SELECT t.category_id FROM irl.venue_types t WHERE t.id = venue_type)), "
                + "cuisine = :cuisine, opening_hours_raw = :hours, popularity = :popularity, venue_type = :type, import_hash = :hash, last_imported_at = :now, "
                + "osm_missed_imports = 0, status = CASE WHEN import_hidden THEN 'active' ELSE status END, import_hidden = false, updated_at = :now WHERE id = :id",
                contentUpdates);
        db.batch("UPDATE irl.venues SET popularity = :popularity, last_imported_at = :now, osm_missed_imports = 0, "
                + "status = CASE WHEN import_hidden THEN 'active' ELSE status END, import_hidden = false WHERE id = :id", popularityUpdates);
        for (List<UUID> chunk : chunks(touched, 1000)) {
            db.update("UPDATE irl.venues SET last_imported_at = :now, osm_missed_imports = 0 WHERE id IN (:ids)", Db.p("now", now, "ids", chunk));
        }
        for (List<UUID> chunk : chunks(missed, 1000)) {
            db.update("UPDATE irl.venues SET osm_missed_imports = osm_missed_imports + 1 WHERE id IN (:ids)", Db.p("ids", chunk));
        }
        for (List<UUID> chunk : chunks(hide, 1000)) {
            db.update("UPDATE irl.venues SET osm_missed_imports = osm_missed_imports + 1, status = 'hidden', import_hidden = true, updated_at = :now WHERE id IN (:ids)",
                    Db.p("now", now, "ids", chunk));
        }
        log.info("Places import {}", summary);
        return summary;
    }

    /** "Kolkata Maidan" is the "Maidan" of the Kolkata dataset: the city's own name does not tell its places apart. */
    static String withoutCityName(String name, String city) {
        String stripped = name;
        for (String word : city.split("\\s+")) {
            if (!word.isEmpty()) stripped = PlaceTypes.words(Pattern.quote(word)).matcher(stripped).replaceAll(" ");
        }
        return stripped.codePoints().anyMatch(Character::isLetter) ? stripped.strip() : name;
    }

    /** The nearest own venue that is this same place, removed from the list so that it is linked once. */
    private static Own takeMatch(List<Own> own, Candidate c, String cityName) {
        if (own.isEmpty()) return null;
        Duplicates.Fingerprint name = Duplicates.fingerprint(withoutCityName(c.name(), cityName));
        Own best = null;
        double bestKm = Double.MAX_VALUE;
        for (Own o : own) {
            double km = Geo.haversineKm(o.lat(), o.lng(), c.lat(), c.lng());
            if (km < bestKm && Duplicates.same(name, c.venueType(), c.lat(), c.lng(), c.box(), o.name(), o.venueType(), o.lat(), o.lng(), null)) {
                best = o;
                bestKm = km;
            }
        }
        if (best != null) own.remove(best);
        return best;
    }

    private static Map<String, Integer> skipsByName(Map<OsmCleaner.Skip, Integer> skips) {
        Map<String, Integer> out = new LinkedHashMap<>();
        skips.forEach((k, v) -> out.put(k.name().toLowerCase(java.util.Locale.ROOT), v));
        return out;
    }

    /** {@code categoryIds} holds only the type's category: the ones curated suggestions added are not the import's content. */
    private Map<String, Existing> loadExisting(CityArea city, List<String> refs, Map<String, String> categories) {
        Map<String, Existing> out = new HashMap<>();
        String select = "SELECT v.id, v.city_id, v.slug, v.name, v.description, v.address, v.locality, v.category_ids, v.kind, v.website, v.status, v.source, "
                + "v.osm_ref, v.cuisine, v.opening_hours_raw, v.popularity, v.venue_type, v.import_hash, v.import_hidden, v.osm_missed_imports, "
                + "ST_Y(v.location::geometry) AS lat, ST_X(v.location::geometry) AS lng FROM irl.venues v WHERE ";
        org.springframework.jdbc.core.RowMapper<Existing> mapper = (rs, i) -> {
            String typeCategory = categories.get(rs.getString("venue_type"));
            return new Existing(Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("slug"),
                    rs.getString("name"), rs.getString("description"), rs.getString("address"), rs.getString("locality"),
                    Db.strings(rs, "category_ids").stream().filter(id -> id.equals(typeCategory)).toList(),
                    rs.getString("kind"), rs.getString("website"), rs.getString("status"), rs.getString("source"), rs.getString("osm_ref"), rs.getString("cuisine"),
                    rs.getString("opening_hours_raw"), rs.getDouble("popularity"), rs.getString("venue_type"), rs.getString("import_hash"),
                    rs.getBoolean("import_hidden"), rs.getInt("osm_missed_imports"), rs.getDouble("lat"), rs.getDouble("lng"));
        };
        db.list(select + "v.city_id = :c AND v.osm_ref IS NOT NULL", Db.p("c", city.id()), mapper).forEach(e -> out.put(e.osmRef(), e));
        for (List<String> chunk : chunks(refs, 2000)) {
            db.list(select + "v.osm_ref IN (:refs)", Db.p("refs", chunk), mapper).forEach(e -> out.putIfAbsent(e.osmRef(), e));
        }
        return out;
    }

    private Set<UUID> inUse(List<UUID> ids) {
        Set<UUID> out = new HashSet<>();
        for (List<UUID> chunk : chunks(ids, 1000)) {
            out.addAll(db.column("SELECT DISTINCT venue_id FROM irl.events WHERE venue_id IN (:ids) AND status = 'published' "
                    + "AND coalesce(ends_at, starts_at + interval '6 hours') >= now()", Db.p("ids", chunk), UUID.class));
            out.addAll(db.column("SELECT DISTINCT venue_id FROM irl.venue_visits WHERE venue_id IN (:ids) AND visit_date >= current_date - 1",
                    Db.p("ids", chunk), UUID.class));
        }
        return out;
    }

    private static boolean sameContent(Existing e, Candidate c, double popularity) {
        return Objects.equals(e.name(), c.name()) && Objects.equals(e.description(), c.description()) && Objects.equals(e.address(), c.address())
                && Objects.equals(e.locality(), c.locality()) && Objects.equals(e.website(), c.website()) && Objects.equals(e.venueType(), c.venueType())
                && Objects.equals(e.kind(), c.kind()) && e.categoryIds().equals(c.categoryIds()) && Objects.equals(e.cuisine(), c.cuisine())
                && Objects.equals(e.hours(), c.openingHours()) && Math.abs(e.popularity() - popularity) <= 0.00005
                && coordinates(e.lat(), e.lng()).equals(coordinates(c.lat(), c.lng()));
    }

    private static String coordinates(double lat, double lng) {
        return String.format(java.util.Locale.ROOT, "%.5f,%.5f", lat, lng);
    }

    private static String contentHash(Existing e) {
        return hash(e.name(), e.description(), e.address(), e.locality(), e.website(), e.venueType(), e.kind(), String.join(",", e.categoryIds()),
                e.cuisine(), e.hours(), coordinates(e.lat(), e.lng()));
    }

    private static String contentHash(Candidate c) {
        return hash(c.name(), c.description(), c.address(), c.locality(), c.website(), c.venueType(), c.kind(), String.join(",", c.categoryIds()),
                c.cuisine(), c.openingHours(), coordinates(c.lat(), c.lng()));
    }

    private static String hash(String... parts) {
        StringBuilder text = new StringBuilder();
        for (String part : parts) text.append(part == null ? "\u0000" : part).append('\u0001');
        return sha(text.toString()).substring(0, 24);
    }

    private static String sha(String value) {
        try {
            return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** name-xxxx, where xxxx comes from the OSM reference, so the same place always gets the same slug. */
    static String slugFor(Candidate c, Set<String> used) {
        String base = OsmCleaner.slugBase(c.name()).orElse(c.venueType().replace('_', '-'));
        if (base.length() > 60) base = base.substring(0, 60).replaceAll("-+$", "");
        for (int attempt = 0; ; attempt++) {
            String suffix = new BigInteger(1, java.util.HexFormat.of().parseHex(sha(c.osmRef() + "#" + attempt).substring(0, 16))).toString(36);
            String slug = base + "-" + (suffix + "0000").substring(0, 4);
            if (used.add(slug)) return slug;
        }
    }

    private static MapSqlParameterSource insertParams(CityArea city, Candidate c, double popularity, String slug, Instant now) {
        return Db.p("id", UUID.nameUUIDFromBytes(("irl-osm-venue:" + c.osmRef()).getBytes(StandardCharsets.UTF_8)), "city", city.id(), "slug", slug,
                "name", c.name(), "description", c.description(), "address", c.address(), "locality", c.locality(), "lng", c.lng(), "lat", c.lat(),
                "cats", arrayLiteral(c.categoryIds()), "kind", c.kind(), "website", c.website(), "ref", c.osmRef(), "attribution", ATTRIBUTION,
                "cuisine", c.cuisine(), "hours", c.openingHours(), "popularity", (float) popularity, "now", now, "type", c.venueType(),
                "hash", contentHash(c));
    }

    private static MapSqlParameterSource updateParams(UUID id, Candidate c, double popularity, Instant now) {
        return Db.p("id", id, "name", c.name(), "description", c.description(), "address", c.address(), "locality", c.locality(), "lng", c.lng(),
                "lat", c.lat(), "cats", arrayLiteral(c.categoryIds()), "kind", c.kind(), "website", c.website(), "cuisine", c.cuisine(),
                "hours", c.openingHours(), "popularity", (float) popularity, "now", now, "type", c.venueType(), "hash", contentHash(c));
    }

    /** Category ids are lower-case letters, digits and hyphens, so a plain Postgres array literal is safe. */
    static String arrayLiteral(List<String> values) {
        return "{" + String.join(",", values) + "}";
    }

    private static <T> List<List<T>> chunks(List<T> list, int size) {
        List<List<T>> out = new ArrayList<>();
        for (int i = 0; i < list.size(); i += size) out.add(list.subList(i, Math.min(list.size(), i + size)));
        return out;
    }
}
