package app.irlaround.api.places.osm;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The city registry shipped with the places data ({@code data/places/cities.json}), also read by the data tools. It lets a new
 * city (and country) be onboarded as data: the places import creates what the database does not have yet. Existing rows are never
 * changed, because admins own them.
 */
@Component
public class CityRegistry {
    public static final String FILE = "cities.json";
    private static final Logger log = LoggerFactory.getLogger(CityRegistry.class);

    public record Country(String code, Map<String, String> names, String currency, String timezone, List<String> languages) { }

    public record Entry(String slug, String name, String nameLocal, Country country, String timezone, String currency, String locale,
                        double lat, double lng, int radiusKm, String status, int sortOrder, Map<String, String> intro) {
        CityArea area(UUID id) {
            return new CityArea(id, slug, timezone, lat, lng, radiusKm);
        }
    }

    private final Db db;
    private final ObjectMapper json;

    public CityRegistry(Db db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    /** Every city of the registry file, checked; an empty list when there is no file. */
    public static List<Entry> read(Path file, ObjectMapper json) throws IOException {
        if (!Files.isRegularFile(file)) return List.of();
        JsonNode root = json.readTree(Files.readAllBytes(file));
        Map<String, Country> countries = new LinkedHashMap<>();
        root.path("countries").fields().forEachRemaining(e -> {
            JsonNode c = e.getValue();
            List<String> languages = new ArrayList<>();
            c.path("languages").forEach(l -> languages.add(l.asText()));
            countries.put(e.getKey(), new Country(e.getKey(), texts(c.path("names")), c.path("currency").asText(), c.path("timezone").asText(), languages));
        });
        List<Entry> out = new ArrayList<>();
        for (JsonNode c : root.path("cities")) {
            String slug = c.path("slug").asText();
            Country country = countries.get(c.path("country").asText());
            check(country != null, slug, "country is not listed under countries");
            check(slug.matches("[a-z0-9-]{2,24}"), slug, "slug must be 2 to 24 lower-case letters, digits or hyphens");
            check(country.code().matches("[A-Z]{2}") && country.names().containsKey("en") && !country.languages().isEmpty(), slug, "country needs a code, an English name and languages");
            Entry entry = new Entry(slug, c.path("name").asText(), c.path("nameLocal").asText(null), country,
                    c.path("timezone").asText(country.timezone()), c.path("currency").asText(country.currency()),
                    c.path("locale").asText(country.languages().get(0)), c.path("lat").asDouble(Double.NaN), c.path("lng").asDouble(Double.NaN),
                    c.path("radiusKm").asInt(40), c.path("status").asText("live"), c.path("sortOrder").asInt(100), texts(c.path("intro")));
            check(!entry.name().isBlank(), slug, "name is missing");
            check(Math.abs(entry.lat()) <= 90 && Math.abs(entry.lng()) <= 180, slug, "lat and lng are required");
            check(entry.radiusKm() >= 1 && entry.radiusKm() <= 200, slug, "radiusKm must be 1 to 200");
            check(ZoneId.getAvailableZoneIds().contains(entry.timezone()), slug, "unknown time zone " + entry.timezone());
            check(validCurrency(entry.currency()), slug, "unknown currency " + entry.currency());
            check(List.of("live", "coming_soon", "hidden").contains(entry.status()), slug, "status must be live, coming_soon or hidden");
            out.add(entry);
        }
        return out;
    }

    public Optional<CityArea> area(Path dataDirectory, String slug) throws IOException {
        return entry(dataDirectory, slug).map(e -> e.area(UUID.randomUUID()));
    }

    /** Adds the city, and its country if needed, when the database has no city with this slug. False when the registry does not list it. */
    @Transactional
    public boolean createMissing(Path dataDirectory, String slug) throws IOException {
        Entry e = entry(dataDirectory, slug).orElse(null);
        if (e == null) return false;
        Country country = e.country();
        db.update("INSERT INTO irl.countries (code, names, currency, default_timezone, languages, status) "
                        + "VALUES (:code, CAST(:names AS jsonb), :currency, :timezone, CAST(:languages AS text[]), 'live') ON CONFLICT (code) DO NOTHING",
                Db.p("code", country.code(), "names", json.writeValueAsString(country.names()), "currency", country.currency(),
                        "timezone", country.timezone(), "languages", "{" + String.join(",", country.languages()) + "}"));
        int added = db.update("INSERT INTO irl.cities (slug, name, name_local, country_code, timezone, currency, locale, center, radius_km, status, sort_order, intro) "
                        + "VALUES (:slug, :name, :local, :country, :timezone, :currency, :locale, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, "
                        + ":radius, :status, :sort, CAST(:intro AS jsonb)) ON CONFLICT (slug) DO NOTHING",
                Db.p("slug", e.slug(), "name", e.name(), "local", e.nameLocal(), "country", country.code(), "timezone", e.timezone(),
                        "currency", e.currency(), "locale", e.locale(), "lat", e.lat(), "lng", e.lng(), "radius", e.radiusKm(),
                        "status", e.status(), "sort", e.sortOrder(), "intro", e.intro().isEmpty() ? null : json.writeValueAsString(e.intro())));
        if (added > 0) log.info("Added city {} ({}) from {}", e.slug(), e.name(), FILE);
        return true;
    }

    private Optional<Entry> entry(Path dataDirectory, String slug) throws IOException {
        return read(dataDirectory.resolve(FILE), json).stream().filter(e -> e.slug().equals(slug)).findFirst();
    }

    private static Map<String, String> texts(JsonNode node) {
        Map<String, String> out = new LinkedHashMap<>();
        node.fields().forEachRemaining(f -> out.put(f.getKey(), f.getValue().asText()));
        return out;
    }

    private static boolean validCurrency(String code) {
        try {
            Currency.getInstance(code);
            return true;
        } catch (IllegalArgumentException | NullPointerException e) {
            return false;
        }
    }

    private static void check(boolean ok, String slug, String problem) throws IOException {
        if (!ok) throw new IOException(FILE + ", city " + slug + ": " + problem);
    }
}
