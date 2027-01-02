package app.irlaround.api.media;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.ImageRef;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

/** Turns media ids into ImageRefs with absolute URLs, in one query per batch. */
@Component
public class Images {
    private static final TypeReference<Map<String, String>> KEYS = new TypeReference<>() { };
    public static final String COLUMNS = "%1$s.id AS %2$s_id, %1$s.width AS %2$s_w, %1$s.height AS %2$s_h, %1$s.dominant_color AS %2$s_color, "
            + "%1$s.object_keys::text AS %2$s_keys, %1$s.alt_text AS %2$s_alt, %1$s.attribution AS %2$s_credit, %1$s.stock AS %2$s_stock, "
            + "%1$s.license AS %2$s_license, %1$s.license_url AS %2$s_license_url, %1$s.source_url AS %2$s_source_url, "
            + "%1$s.owner_id IS NULL AS %2$s_library";

    private final Db db;
    private final ObjectMapper json;
    private final String base;

    public Images(Db db, ObjectMapper json, IrlProperties properties) {
        this.db = db;
        this.json = json;
        this.base = properties.apiBase() + "/v1/media/";
    }

    /** Column list for a LEFT JOIN on irl.media_assets, e.g. columns("m", "cover"). */
    public static String columns(String alias, String prefix) {
        return String.format(COLUMNS, alias, prefix);
    }

    /** Reads a joined image; null when the join found nothing. */
    public ImageRef read(ResultSet rs, String prefix) throws SQLException {
        UUID id = Db.uuid(rs, prefix + "_id");
        if (id == null) return null;
        return ref(id, rs.getString(prefix + "_keys"), rs.getInt(prefix + "_w"), rs.getInt(prefix + "_h"),
                rs.getString(prefix + "_color"), rs.getString(prefix + "_alt"), rs.getString(prefix + "_credit"), rs.getBoolean(prefix + "_stock"),
                rs.getString(prefix + "_license"), rs.getString(prefix + "_license_url"), rs.getString(prefix + "_source_url"), rs.getBoolean(prefix + "_library"));
    }

    public Map<UUID, ImageRef> load(Collection<UUID> ids) {
        List<UUID> wanted = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<UUID, ImageRef> result = new HashMap<>();
        if (wanted.isEmpty()) return result;
        db.list("SELECT id, width, height, dominant_color, object_keys::text AS keys, alt_text, attribution, stock, license, license_url, source_url, "
                        + "owner_id IS NULL AS library FROM irl.media_assets WHERE id IN (:ids) AND status = 'ready'", Db.p("ids", wanted),
                (rs, i) -> ref(Db.uuid(rs, "id"), rs.getString("keys"), rs.getInt("width"), rs.getInt("height"),
                        rs.getString("dominant_color"), rs.getString("alt_text"), rs.getString("attribution"), rs.getBoolean("stock"),
                        rs.getString("license"), rs.getString("license_url"), rs.getString("source_url"), rs.getBoolean("library")))
                .forEach(ref -> result.put(ref.id(), ref));
        return result;
    }

    public ImageRef one(UUID id) {
        return id == null ? null : load(List.of(id)).get(id);
    }

    /** Library photos go out without their credit: apps show none, and the credits page lists every one (CreditsController). */
    private ImageRef ref(UUID id, String keys, int width, int height, String color, String alt, String attribution, boolean representative,
                         String license, String licenseUrl, String sourceUrl, boolean library) {
        try {
            Map<String, String> urls = new LinkedHashMap<>();
            json.readValue(keys, KEYS).forEach((size, key) -> urls.put(size, key.startsWith("http") ? key : base + key));
            return library
                    ? new ImageRef(id, urls, width, height, color, alt, null, representative, null, null, null)
                    : new ImageRef(id, urls, width, height, color, alt, attribution, representative, license, licenseUrl, sourceUrl);
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Stored image keys are not readable");
        }
    }
}
