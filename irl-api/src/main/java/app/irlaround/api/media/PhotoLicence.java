package app.irlaround.api.media;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

/**
 * Author, licence and source of a third-party photo as listed in data/photos/manifest.json, kept on the stored media row next to the
 * credit (CC BY and CC BY-SA require them). Links that are not http(s) are ignored.
 */
public record PhotoLicence(String author, String license, String licenseUrl, String sourceUrl) {
    private static final String SET = "UPDATE irl.media_assets SET author = :author, license = :license, license_url = :licenseUrl, source_url = :sourceUrl WHERE ";
    private static final String CHANGED = " AND (author, license, license_url, source_url) IS DISTINCT FROM "
            + "(cast(:author AS text), cast(:license AS text), cast(:licenseUrl AS text), cast(:sourceUrl AS text))";
    /** Library photos (no owner) with this content: the ones loaded from the manifest. */
    static final String BY_CONTENT = SET + "owner_id IS NULL AND sha256 = :sha" + CHANGED;

    public static PhotoLicence of(JsonNode item) {
        return new PhotoLicence(text(item, "author"), text(item, "license"), link(item, "licenseUrl"), link(item, "sourceUrl"));
    }

    public boolean isEmpty() {
        return author == null && license == null && licenseUrl == null && sourceUrl == null;
    }

    public MapSqlParameterSource params() {
        return Db.p("author", author, "license", license, "licenseUrl", licenseUrl, "sourceUrl", sourceUrl);
    }

    /** Records it on one stored photo. */
    public void apply(Db db, UUID media) {
        if (!isEmpty()) db.update(SET + "id = :id" + CHANGED, params().addValue("id", media));
    }

    /** Licences of a manifest file by content hash; empty when it is missing or unreadable. */
    public static Map<String, PhotoLicence> byContent(Path manifest, ObjectMapper json) {
        Map<String, PhotoLicence> out = new HashMap<>();
        if (!Files.isRegularFile(manifest)) return out;
        try {
            for (JsonNode item : json.readTree(Files.readString(manifest))) {
                String sha = item.path("sha256").asText();
                if (!sha.isEmpty()) out.put(sha, of(item));
            }
        } catch (IOException e) {
            return new HashMap<>();
        }
        return out;
    }

    private static String text(JsonNode item, String field) {
        JsonNode value = item.get(field);
        return value == null || !value.isTextual() || value.asText().isBlank() ? null : value.asText().strip();
    }

    private static String link(JsonNode item, String field) {
        String value = text(item, field);
        return value != null && (value.startsWith("https://") || value.startsWith("http://")) ? value : null;
    }
}
