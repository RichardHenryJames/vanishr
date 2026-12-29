package app.irlaround.api.catalog;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.model.Dtos.Category;
import app.irlaround.api.model.Dtos.City;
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
import org.springframework.stereotype.Component;

/**
 * Reference data for the clients: cities, categories, interests, feature flags and the minimum app versions. The list responses are
 * assembled once and reused for 30 seconds (they change only when an admin edits reference data), each with a strong ETag.
 */
@Component
public class CatalogService {
    static final Map<String, Boolean> DEFAULT_FEATURES = Map.of("map", true, "plans", true, "communities", true, "messaging", true,
            "organizers", true, "instagramShare", true, "phoneLogin", false);
    private static final long TTL_MILLIS = 30_000;
    private static final Pattern VERSION = Pattern.compile("\\d{1,4}(\\.\\d{1,4}){0,2}");

    /** The assembled responses and their ETags. */
    public record Snapshot(Meta meta, String metaEtag, List<City> cities, String citiesEtag) { }

    private final Db db;
    private final ObjectMapper json;
    private final IrlProperties properties;
    private final Environment environment;
    private final Clock clock;
    private volatile Snapshot snapshot;
    private volatile long loadedAt;

    public CatalogService(Db db, ObjectMapper json, IrlProperties properties, Environment environment, Clock clock) {
        this.db = db;
        this.json = json;
        this.properties = properties;
        this.environment = environment;
        this.clock = clock;
    }

    public Snapshot snapshot() {
        Snapshot current = snapshot;
        long now = clock.millis();
        if (current != null && now - loadedAt < TTL_MILLIS) return current;
        synchronized (this) {
            if (snapshot == null || now - loadedAt >= TTL_MILLIS) {
                snapshot = load();
                loadedAt = now;
            }
            return snapshot;
        }
    }

    /** Drops the cached lists, for example after reference data changed. */
    public void invalidate() {
        loadedAt = 0;
    }

    /** A visible (live or coming soon) city read fresh from the database; hidden and unknown cities are empty. */
    public Optional<City> city(String slug) {
        if (slug == null || !slug.matches("[a-z0-9-]{2,24}")) return Optional.empty();
        return db.one("SELECT " + CITY_COLUMNS + " FROM irl.cities WHERE slug = :s AND status IN ('live', 'coming_soon')", Db.p("s", slug), (rs, i) -> city(rs));
    }

    public String etag(Object body) {
        try {
            return "\"" + HexFormat.of().formatHex(Tokens.sha256(json.writeValueAsBytes(body))).substring(0, 32) + "\"";
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Response could not be serialised");
        }
    }

    private static final String CITY_COLUMNS = "id, slug, name, name_local, country_code, timezone, currency, locale, " + Geo.columns("center", "c")
            + ", radius_km, status";

    private static City city(java.sql.ResultSet rs) throws java.sql.SQLException {
        LatLng center = Geo.read(rs, "c");
        return new City(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), rs.getString("name_local"), rs.getString("country_code"),
                rs.getString("timezone"), rs.getString("currency"), rs.getString("locale"), center, rs.getInt("radius_km"), rs.getString("status"));
    }

    private Snapshot load() {
        List<City> cities = db.list("SELECT " + CITY_COLUMNS + " FROM irl.cities WHERE status IN ('live', 'coming_soon') ORDER BY sort_order, name",
                Db.p(), (rs, i) -> city(rs));
        List<Category> categories = db.list("SELECT id, name_en, name_hi, icon, color FROM irl.categories ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new Category(rs.getString("id"), names(rs.getString("name_en"), rs.getString("name_hi")), rs.getString("icon"), rs.getString("color")));
        List<Interest> interests = db.list("SELECT id, category_id, name_en, name_hi FROM irl.interests ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new Interest(rs.getString("id"), rs.getString("category_id"), names(rs.getString("name_en"), rs.getString("name_hi"))));
        List<VenueType> venueTypes = db.list("SELECT id, category_id, name_en, name_hi, icon FROM irl.venue_types ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new VenueType(rs.getString("id"), rs.getString("category_id"), names(rs.getString("name_en"), rs.getString("name_hi")),
                        rs.getString("icon")));
        Meta meta = new Meta(cities, categories, interests, venueTypes, minAppVersion(), features(), properties.baseUrl(), googleClientId());
        return new Snapshot(meta, etag(meta), cities, etag(cities));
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

    /** Defaults overridden by irl.features.*; keys match case-insensitively because environment variables are upper case. */
    private Map<String, Boolean> features() {
        Map<String, Boolean> features = new LinkedHashMap<>();
        for (String key : List.of("map", "plans", "communities", "messaging", "organizers", "instagramShare", "phoneLogin"))
            features.put(key, DEFAULT_FEATURES.get(key));
        Map<String, Boolean> configured = Binder.get(environment).bind("irl.features", Bindable.mapOf(String.class, Boolean.class)).orElse(Map.of());
        List<Map.Entry<String, Boolean>> overrides = new ArrayList<>(configured.entrySet());
        for (var override : overrides) {
            String key = features.keySet().stream().filter(known -> known.equalsIgnoreCase(override.getKey())).findFirst().orElse(override.getKey());
            features.put(key, override.getValue());
        }
        return features;
    }

    /** The first configured Google client id is the web client id; the others belong to the Android and iOS apps. */
    private String googleClientId() {
        return properties.google().clientIds().stream().map(String::strip).filter(id -> !id.isEmpty()).findFirst().orElse(null);
    }
}
