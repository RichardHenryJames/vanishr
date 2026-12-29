package app.irlaround.api.ota;

import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.ota.OtaModels.Release;
import app.irlaround.api.security.IrlSecurity;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The publisher side: publish an Expo export, list releases, roll back. Authenticated by the publisher token (Authorization: Bearer ...)
 * checked here in constant time, never by a user JWT; every attempt counts against a per-client rate limit before the token is looked at.
 * Request and release contents are never logged.
 */
@RestController
@ConditionalOnProperty(prefix = "irl.ota", name = "enabled", havingValue = "true", matchIfMissing = true)
public class OtaAdminController extends OtaControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(OtaAdminController.class);
    private static final int ADMIN_PER_HOUR = 240;
    private static final int MAX_BODY = 4096;

    private final OtaProperties properties;
    private final OtaAuth auth;
    private final RateLimits limits;
    private final OtaPublisher publisher;
    private final OtaReleases releases;

    public OtaAdminController(OtaProperties properties, OtaAuth auth, RateLimits limits, OtaPublisher publisher, OtaReleases releases) {
        this.properties = properties;
        this.auth = auth;
        this.limits = limits;
        this.publisher = publisher;
        this.releases = releases;
    }

    /** Public shape of a release (never the manifest itself). */
    public record ReleaseView(UUID id, UUID groupId, String kind, String runtimeVersion, String platform, String channel, String message,
                              String gitCommit, String createdAt, String createdBy, String status, String launchAssetHash, long sizeBytes,
                              int assetCount, UUID sourceReleaseId, String rolledBackAt) {
        static ReleaseView of(Release r) {
            int assets = r.manifest() == null ? 0 : 1 + r.manifest().path("assets").size();
            return new ReleaseView(r.id(), r.groupId(), r.kind(), r.runtimeVersion(), r.platform(), r.channel(), r.message(), r.gitCommit(),
                    OtaModels.iso(r.createdAt()), r.createdBy(), r.status(), r.launchAssetHash(), r.sizeBytes(), assets, r.sourceReleaseId(),
                    r.rolledBackAt() == null ? null : OtaModels.iso(r.rolledBackAt()));
        }
    }

    @PostMapping("/v1/ota/publish")
    public ResponseEntity<Map<String, Object>> publish(HttpServletRequest request) throws IOException {
        limits.require("ota-publish:" + IrlSecurity.clientKey(request), properties.publishesPerHour(), 3600);
        auth.require(request);
        OtaPublisher.Params params = publisher.validate(query(request, "runtime"), query(request, "platform"), query(request, "channel"),
                query(request, "message"), query(request, "commit"), query(request, "by"));
        long declared = request.getContentLengthLong();
        if (declared > publisher.maxUploadBytes())
            throw OtaException.tooLarge("release_too_large", "The upload is larger than the " + properties.maxReleaseSize() + " release limit.");
        MediaType type = contentType(request);
        InputStream body = new UploadReader.Bounded(request.getInputStream(), publisher.maxUploadBytes(),
                "The upload is larger than the " + properties.maxReleaseSize() + " release limit.");
        OtaPublisher.Result result;
        try (UploadReader reader = open(type, body)) {
            result = publisher.publish(params, reader, declared);
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("releases", result.releases().stream().map(ReleaseView::of).toList());
        response.put("newAssets", result.newAssets());
        response.put("reusedAssets", result.reusedAssets());
        log.info("OTA publish: {} release(s) for channel {}", result.releases().size(), params.channel());
        return ResponseEntity.status(HttpStatus.CREATED).header(HttpHeaders.CACHE_CONTROL, "no-store").body(response);
    }

    @GetMapping("/v1/ota/releases")
    public ResponseEntity<Map<String, Object>> list(HttpServletRequest request) {
        admin(request);
        String runtime = query(request, "runtime");
        String platform = query(request, "platform");
        String channel = query(request, "channel");
        String status = query(request, "status");
        if (runtime != null && !OtaProperties.RUNTIME.matcher(runtime).matches()) throw OtaException.badRequest("invalid_runtime", "runtime is not valid.");
        if (platform != null && !Set.of("android", "ios").contains(platform)) throw OtaException.badRequest("invalid_platform", "platform must be android or ios.");
        if (channel != null && !OtaProperties.CHANNEL.matcher(channel).matches()) throw OtaException.badRequest("invalid_channel", "channel is not valid.");
        if (status != null && !Set.of("active", "rolled_back", "superseded").contains(status))
            throw OtaException.badRequest("invalid_status", "status must be active, superseded or rolled_back.");
        int limit = 50;
        String limitText = query(request, "limit");
        if (limitText != null) {
            try {
                limit = Integer.parseInt(limitText);
            } catch (NumberFormatException e) {
                throw OtaException.badRequest("invalid_limit", "limit must be a number from 1 to 200.");
            }
            if (limit < 1 || limit > 200) throw OtaException.badRequest("invalid_limit", "limit must be a number from 1 to 200.");
        }
        List<ReleaseView> items = releases.list(runtime, platform, channel, status, limit).stream().map(ReleaseView::of).toList();
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").body(Map.of("releases", items));
    }

    @PostMapping("/v1/ota/releases/{id}/rollback")
    public ResponseEntity<Map<String, Object>> rollback(@PathVariable String id, HttpServletRequest request) throws IOException {
        admin(request);
        UUID release;
        try {
            release = UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            throw OtaException.notFound();
        }
        String mode = properties.rollbackMode();
        boolean group = true;
        byte[] bytes = request.getInputStream().readNBytes(MAX_BODY + 1);
        if (bytes.length > MAX_BODY) throw OtaException.tooLarge("too_large", "The request is too large.");
        if (bytes.length > 0) {
            JsonNode body;
            try {
                body = OtaJson.MAPPER.readTree(bytes);
            } catch (JsonProcessingException e) {
                throw OtaException.badRequest("invalid_json", "The body must be JSON.");
            }
            if (body == null || !body.isObject()) throw OtaException.badRequest("invalid_json", "The body must be a JSON object.");
            for (var names = body.fieldNames(); names.hasNext(); ) {
                String name = names.next();
                if (!name.equals("mode") && !name.equals("scope")) throw OtaException.badRequest("invalid_json", "Unknown field in the body.");
            }
            if (body.has("mode")) mode = body.path("mode").asText("").toLowerCase(Locale.ROOT);
            if (body.has("scope")) {
                String scope = body.path("scope").asText("").toLowerCase(Locale.ROOT);
                if (!scope.equals("group") && !scope.equals("release")) throw OtaException.badRequest("invalid_scope", "scope must be group or release.");
                group = scope.equals("group");
            }
        }
        if (!mode.equals("previous") && !mode.equals("embedded")) throw OtaException.badRequest("invalid_mode", "mode must be previous or embedded.");
        OtaReleases.RollbackResult result = releases.rollback(release, mode, group, "cli");
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("mode", result.mode());
        response.put("fellBackToEmbedded", result.fellBackToEmbedded());
        response.put("rolledBack", result.rolledBack().stream().map(ReleaseView::of).toList());
        response.put("created", result.created().stream().map(ReleaseView::of).toList());
        log.info("OTA rollback: {} release(s) rolled back, {} created", result.rolledBack().size(), result.created().size());
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").body(response);
    }

    private void admin(HttpServletRequest request) {
        limits.require("ota-admin:" + IrlSecurity.clientKey(request), ADMIN_PER_HOUR, 3600);
        auth.require(request);
    }

    private static MediaType contentType(HttpServletRequest request) {
        String header = request.getContentType();
        if (header == null) throw OtaException.badRequest("unsupported_media", "Send application/x-tar or multipart/form-data.");
        try {
            return MediaType.parseMediaType(header);
        } catch (RuntimeException e) {
            throw OtaException.badRequest("unsupported_media", "The Content-Type is not valid.");
        }
    }

    private UploadReader open(MediaType type, InputStream body) {
        String subtype = type.getType() + "/" + type.getSubtype();
        if (subtype.equals("application/x-tar") || subtype.equals("application/tar") || subtype.equals("application/octet-stream"))
            return new TarUploadReader(body, publisher.maxFileBytes());
        if (subtype.equals("multipart/form-data"))
            return new MultipartUploadReader(body, type.getParameter("boundary"), publisher.maxFileBytes());
        throw new OtaException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "unsupported_media", "Send application/x-tar or multipart/form-data.");
    }

    /** One query parameter from the URL only (the body is a file upload and is never parsed as a form). */
    private static String query(HttpServletRequest request, String name) {
        String queryString = request.getQueryString();
        if (queryString == null) return null;
        for (String pair : queryString.split("&")) {
            int eq = pair.indexOf('=');
            String key = eq < 0 ? pair : pair.substring(0, eq);
            if (!key.equals(name)) continue;
            String value = eq < 0 ? "" : pair.substring(eq + 1);
            try {
                return java.net.URLDecoder.decode(value, java.nio.charset.StandardCharsets.UTF_8);
            } catch (IllegalArgumentException e) {
                throw OtaException.badRequest("invalid_query", "The query string is not valid.");
            }
        }
        return null;
    }
}
