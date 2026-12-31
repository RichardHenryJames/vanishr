package app.irlaround.api.catalog;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.model.Dtos.Category;
import app.irlaround.api.model.Dtos.City;
import app.irlaround.api.model.Dtos.CityContent;
import app.irlaround.api.model.Dtos.Country;
import app.irlaround.api.model.Dtos.Interest;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.Meta;
import app.irlaround.api.model.Dtos.VenueType;
import app.irlaround.api.security.Tokens;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * Reference data for the clients: cities (with their introduction in the request language), countries, categories, interests, feature
 * flags and the minimum app versions. The list responses are assembled once per language and reused for 30 seconds (they change only
 * when reference data is edited), each with a strong ETag. Feature flags are the defaults, overridden by irl.features.* and then by the
 * boolean rows of irl.app_settings.
 */
@Component
public class CatalogService {
    static final Map<String, Boolean> DEFAULT_FEATURES = Map.of("map", true, "plans", true, "communities", true, "messaging", true,
            "organizers", true, "instagramShare", true, "phoneLogin", false, "standInPhotos", false);
    private static final long TTL_MILLIS = 30_000;
    private static final long CONTENT_TTL_MILLIS = 600_000;
    private static final Pattern VERSION = Pattern.compile("\\d{1,4}(\\.\\d{1,4}){0,2}");

    /** The assembled responses and their ETags. */
    public record Snapshot(Meta meta, String metaEtag, List<City> cities, String citiesEtag) { }

    private record Snapshots(Snapshot en, Snapshot hi) { }

    private final Db db;
    private final ObjectMapper json;
    private final IrlProperties properties;
    private final Environment environment;
    private final Clock clock;
    private volatile Snapshots snapshots;
    private volatile long loadedAt;
    private Map<UUID, CityContent> content;
    private volatile long contentLoadedAt;

    public CatalogService(Db db, ObjectMapper json, IrlProperties properties, Environment environment, Clock clock) {
        this.db = db;
        this.json = json;
        this.properties = properties;
        this.environment = environment;
        this.clock = clock;
    }

    public Snapshot snapshot() {
        return snapshot("en");
    }

    public Snapshot snapshot(String lang) {
        Snapshots current = snapshots;
        long now = clock.millis();
        if (current == null || now - loadedAt >= TTL_MILLIS) {
            synchronized (this) {
                if (snapshots == null || now - loadedAt >= TTL_MILLIS) {
                    snapshots = load();
                    loadedAt = now;
                }
                current = snapshots;
            }
        }
        return "hi".equals(lang) ? current.hi() : current.en();
    }

    /** Whether clients may show representative stand-in photos (the standInPhotos setting). */
    public boolean standInPhotos() {
        return Boolean.TRUE.equals(snapshot().meta().features().get("standInPhotos"));
    }

    /** Drops the cached lists, for example after reference data changed. */
    public void invalidate() {
        loadedAt = 0;
        contentLoadedAt = 0;
    }

    /** A visible (live or coming soon) city read fresh from the database; hidden and unknown cities are empty. */
    public Optional<City> city(String slug, String lang) {
        if (slug == null || !slug.matches("[a-z0-9-]{2,24}")) return Optional.empty();
        Map<UUID, CityContent> available = content();
        return db.one("SELECT " + CITY_COLUMNS + " FROM irl.cities WHERE slug = :s AND status IN ('live', 'coming_soon')", Db.p("s", slug),
                (rs, i) -> city(rs, lang, available));
    }

    /** What each city has, recomputed at most every ten minutes: places change rarely and this reads every venue. */
    private synchronized Map<UUID, CityContent> content() {
        long now = clock.millis();
        if (content == null || now - contentLoadedAt >= CONTENT_TTL_MILLIS) {
            Map<UUID, List<String>> categories = new HashMap<>();
            Map<UUID, List<String>> types = new HashMap<>();
            MapSqlParameterSource params = Db.p();
            Db.add(params, "now", clock.instant());
            db.list(CONTENT, params, (rs, i) -> ("type".equals(rs.getString("kind")) ? types : categories)
                    .computeIfAbsent(Db.uuid(rs, "city_id"), k -> new ArrayList<>()).add(rs.getString("id")));
            Set<UUID> cities = new HashSet<>(categories.keySet());
            cities.addAll(types.keySet());
            content = cities.stream().collect(Collectors.toUnmodifiableMap(id -> id,
                    id -> new CityContent(categories.getOrDefault(id, List.of()), types.getOrDefault(id, List.of()))));
            contentLoadedAt = now;
        }
        return content;
    }

    public String etag(Object body) {
        try {
            return "\"" + HexFormat.of().formatHex(Tokens.sha256(json.writeValueAsBytes(body))).substring(0, 32) + "\"";
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Response could not be serialised");
        }
    }

    private static final String CITY_COLUMNS = "id, slug, name, name_local, country_code, timezone, currency, locale, " + Geo.columns("center", "c")
            + ", radius_km, status, intro ->> 'en' AS intro_en, intro ->> 'hi' AS intro_hi";

    private static final String CONTENT = """
            SELECT city_id, kind, id FROM (
                SELECT v.city_id, 'category' AS kind, c.id FROM irl.venues v CROSS JOIN LATERAL unnest(v.category_ids) AS c (id) WHERE v.status = 'active'
                UNION SELECT e.city_id, 'category', c.id FROM irl.events e
                    CROSS JOIN LATERAL (SELECT e.primary_category_id UNION SELECT ec.category_id FROM irl.event_categories ec WHERE ec.event_id = e.id) AS c (id)
                    WHERE e.status = 'published' AND e.visibility = 'public' AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now
                UNION SELECT m.city_id, 'category', m.category_id FROM irl.communities m
                    WHERE m.status = 'active' AND m.visibility = 'public' AND m.category_id IS NOT NULL
                UNION SELECT v.city_id, 'type', v.venue_type FROM irl.venues v WHERE v.status = 'active'
            ) available ORDER BY city_id, kind, id""";

    private static City city(java.sql.ResultSet rs, String lang, Map<UUID, CityContent> available) throws java.sql.SQLException {
        LatLng center = Geo.read(rs, "c");
        String intro = "hi".equals(lang) && rs.getString("intro_hi") != null ? rs.getString("intro_hi") : rs.getString("intro_en");
        UUID id = Db.uuid(rs, "id");
        return new City(id, rs.getString("slug"), rs.getString("name"), rs.getString("name_local"), rs.getString("country_code"),
                rs.getString("timezone"), rs.getString("currency"), rs.getString("locale"), center, rs.getInt("radius_km"), rs.getString("status"), intro,
                available.getOrDefault(id, new CityContent(List.of(), List.of())));
    }

    private Snapshots load() {
        Map<UUID, CityContent> available = content();
        List<City[]> cities = db.list("SELECT " + CITY_COLUMNS + " FROM irl.cities WHERE status IN ('live', 'coming_soon') ORDER BY sort_order, name",
                Db.p(), (rs, i) -> new City[]{city(rs, "en", available), city(rs, "hi", available)});
        List<Category> categories = db.list("SELECT id, name_en, name_hi, icon, color FROM irl.categories ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new Category(rs.getString("id"), names(rs.getString("name_en"), rs.getString("name_hi")), rs.getString("icon"), rs.getString("color")));
        List<Interest> interests = db.list("SELECT id, category_id, name_en, name_hi FROM irl.interests ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new Interest(rs.getString("id"), rs.getString("category_id"), names(rs.getString("name_en"), rs.getString("name_hi"))));
        List<VenueType> venueTypes = db.list("SELECT id, category_id, name_en, name_hi, icon FROM irl.venue_types ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new VenueType(rs.getString("id"), rs.getString("category_id"), names(rs.getString("name_en"), rs.getString("name_hi")),
                        rs.getString("icon")));
        List<Country> countries = db.list("SELECT code, names ->> 'en' AS name_en, coalesce(names ->> 'hi', names ->> 'en') AS name_hi, currency, default_timezone, "
                        + "languages, status FROM irl.countries WHERE status IN ('live', 'coming_soon') ORDER BY names ->> 'en', code", Db.p(),
                (rs, i) -> new Country(rs.getString("code"), names(rs.getString("name_en"), rs.getString("name_hi")), rs.getString("currency"),
                        rs.getString("default_timezone"), Db.strings(rs, "languages"), rs.getString("status")));
        Map<String, String> versions = minAppVersion();
        Map<String, Boolean> features = features();
        List<Snapshot> perLanguage = new ArrayList<>(2);
        for (int lang = 0; lang < 2; lang++) {
            int index = lang;
            List<City> localized = cities.stream().map(c -> c[index]).toList();
            Meta meta = new Meta(localized, categories, interests, venueTypes, versions, features, properties.baseUrl(), googleClientId(), countries);
            perLanguage.add(new Snapshot(meta, etag(meta), localized, etag(localized)));
        }
        return new Snapshots(perLanguage.get(0), perLanguage.get(1));
    }

    private static Map<String, String> names(String en, String hi) {
        Map<String, String> names = new LinkedHashMap<>();
        names.put("en", en);
        names.put("hi", hi);
        return names;
    }

    private Map<String, String> minAppVersion() {
        Map<String, String> versions = new LinkedHashMap<>();
        for (String platform : List.of("android", "ios", "web")) {
            String configured = environment.getProperty("irl.min-app-version." + platform, "1.0.0").strip();
            versions.put(platform, VERSION.matcher(configured).matches() ? configured : "1.0.0");
        }
        return versions;
    }

    /** Defaults overridden by irl.features.* (keys match case-insensitively because environment variables are upper case), then settings. */
    private Map<String, Boolean> features() {
        Map<String, Boolean> features = new LinkedHashMap<>();
        for (String key : List.of("map", "plans", "communities", "messaging", "organizers", "instagramShare", "phoneLogin", "standInPhotos"))
            features.put(key, DEFAULT_FEATURES.get(key));
        Map<String, Boolean> configured = Binder.get(environment).bind("irl.features", Bindable.mapOf(String.class, Boolean.class)).orElse(Map.of());
        List<Map.Entry<String, Boolean>> overrides = new ArrayList<>(configured.entrySet());
        for (var override : overrides) {
            String key = features.keySet().stream().filter(known -> known.equalsIgnoreCase(override.getKey())).findFirst().orElse(override.getKey());
            features.put(key, override.getValue());
        }
        db.list("SELECT key, value = 'true'::jsonb AS enabled FROM irl.app_settings WHERE jsonb_typeof(value) = 'boolean' ORDER BY key", Db.p(),
                (rs, i) -> Map.entry(rs.getString("key"), rs.getBoolean("enabled"))).forEach(s -> features.put(s.getKey(), s.getValue()));
        return features;
    }

    /** The first configured Google client id is the web client id; the others belong to the Android and iOS apps. */
    private String googleClientId() {
        return properties.google().clientIds().stream().map(String::strip).filter(id -> !id.isEmpty()).findFirst().orElse(null);
    }
}
