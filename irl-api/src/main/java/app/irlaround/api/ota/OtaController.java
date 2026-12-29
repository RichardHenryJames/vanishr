package app.irlaround.api.ota;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.ota.OtaManifests.Query;
import app.irlaround.api.ota.OtaManifests.Response;
import app.irlaround.api.security.IrlSecurity;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** The public side of the update server: the Expo Updates manifest endpoint, immutable asset downloads and a health check. */
@RestController
@ConditionalOnProperty(prefix = "irl.ota", name = "enabled", havingValue = "true", matchIfMissing = true)
public class OtaController extends OtaControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(OtaController.class);
    private static final Pattern UUID_PATTERN = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern HOST = Pattern.compile("([A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|\\[[0-9a-fA-F:.]{2,45}])(:[0-9]{1,5})?");

    private final OtaProperties properties;
    private final IrlProperties irl;
    private final OtaManifests manifests;
    private final OtaReleases releases;
    private final OtaStore store;
    private final OtaSigner signer;
    private final RateLimits limits;

    public OtaController(OtaProperties properties, IrlProperties irl, OtaManifests manifests, OtaReleases releases, OtaStore store, OtaSigner signer,
                         RateLimits limits) {
        this.limits = limits;
        this.properties = properties;
        this.irl = irl;
        this.manifests = manifests;
        this.releases = releases;
        this.store = store;
        this.signer = signer;
    }

    @GetMapping("/v1/ota/manifest")
    public ResponseEntity<byte[]> manifest(HttpServletRequest request) {
        limits.require("ota-manifest:" + IrlSecurity.clientKey(request), properties.manifestRequestsPerMinute(), 60);
        Response response = manifests.respond(query(request));
        HttpHeaders headers = new HttpHeaders();
        response.headers().forEach(headers::set);
        return new ResponseEntity<>(response.body(), headers, HttpStatus.valueOf(response.status()));
    }

    @GetMapping("/v1/ota/assets/{hash}")
    public void asset(@PathVariable String hash, HttpServletRequest request, HttpServletResponse response) throws IOException {
        limits.require("ota-asset:" + IrlSecurity.clientKey(request), properties.assetRequestsPerMinute(), 60);
        if (!OtaHashes.isSha256Base64Url(hash)) throw OtaException.notFound();
        var asset = releases.asset(hash).orElseThrow(OtaException::notFound);
        Path file = store.resolve(asset.path());
        if (!Files.isRegularFile(file)) {
            log.error("An update asset recorded in the database is missing on disk");
            throw OtaException.notFound();
        }
        String etag = "\"" + hash + "\"";
        response.setHeader(HttpHeaders.CACHE_CONTROL, "public, max-age=31536000, immutable");
        response.setHeader(HttpHeaders.ETAG, etag);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        response.setHeader(HttpHeaders.ACCEPT_RANGES, "none");
        String match = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (match != null && (match.equals(etag) || match.equals("*"))) {
            response.setStatus(HttpStatus.NOT_MODIFIED.value());
            return;
        }
        long size = Files.size(file);
        response.setContentType(asset.contentType());
        response.setContentLengthLong(size);
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            var out = response.getOutputStream();
            int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
        }
    }

    @GetMapping("/v1/ota/health")
    public ResponseEntity<Map<String, Object>> health() {
        boolean database = releases.databaseReachable();
        boolean disk = store.writable();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", database && disk ? "ok" : "degraded");
        body.put("protocol", Integer.parseInt(OtaManifests.PROTOCOL_VERSION));
        body.put("signing", signer.available());
        body.put("keyId", signer.available() ? signer.keyId() : null);
        body.put("publicKeySha256", signer.publicKeySha256());
        body.put("database", database);
        body.put("storage", disk);
        body.put("activeReleases", database ? releases.activeCount() : null);
        return ResponseEntity.status(database && disk ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
                .header(HttpHeaders.CACHE_CONTROL, "no-store").body(body);
    }

    private Query query(HttpServletRequest request) {
        String protocol = request.getHeader("expo-protocol-version");
        if (protocol == null || protocol.isBlank()) throw OtaException.badRequest("missing_protocol", "Send the expo-protocol-version header.");
        if (!protocol.strip().equals(OtaManifests.PROTOCOL_VERSION))
            throw OtaException.notAcceptable("Only Expo Updates protocol version 1 is supported.");
        String platform = request.getHeader("expo-platform");
        if (platform == null || !Set.of("android", "ios").contains(platform.strip().toLowerCase(Locale.ROOT)))
            throw OtaException.badRequest("invalid_platform", "expo-platform must be android or ios.");
        String runtime = request.getHeader("expo-runtime-version");
        if (runtime == null || !OtaProperties.RUNTIME.matcher(runtime.strip()).matches())
            throw OtaException.badRequest("invalid_runtime", "expo-runtime-version is missing or not valid.");
        String channelHeader = request.getHeader("expo-channel-name");
        String channel = channelHeader == null || channelHeader.isBlank() ? properties.defaultChannel() : channelHeader.strip();
        if (!OtaProperties.CHANNEL.matcher(channel).matches())
            throw OtaException.badRequest("invalid_channel", "expo-channel-name is not a valid channel name.");
        String signature = request.getHeader("expo-expect-signature");
        return new Query(platform.strip().toLowerCase(Locale.ROOT), runtime.strip(), channel, uuid(request.getHeader("expo-current-update-id")),
                uuid(request.getHeader("expo-embedded-update-id")), OtaManifests.parseIdList(request.getHeader("expo-recent-failed-update-ids")),
                signature != null && !signature.isBlank(), request.getHeader("accept"), baseUrl(request));
    }

    private static String uuid(String value) {
        return value != null && UUID_PATTERN.matcher(value.strip()).matches() ? value.strip().toLowerCase(Locale.ROOT) : null;
    }

    /** The public origin that asset URLs in manifests point to: irl.ota.base-url, else what the proxy forwarded, else irl.api-base-url. */
    String baseUrl(HttpServletRequest request) {
        String configured = properties.baseUrl();
        if (!configured.isBlank()) return strip(configured);
        boolean proxied = isPrivate(request.getRemoteAddr());
        String host = proxied ? firstOf(request.getHeader("X-Forwarded-Host")) : null;
        if (host == null) host = request.getHeader(HttpHeaders.HOST);
        String proto = proxied ? firstOf(request.getHeader("X-Forwarded-Proto")) : null;
        if (host == null || !HOST.matcher(host).matches()) return strip(irl.apiBase());
        String scheme = "https".equalsIgnoreCase(proto) ? "https" : "http".equalsIgnoreCase(proto) ? "http" : request.getScheme();
        return scheme + "://" + host;
    }

    private static String firstOf(String forwarded) {
        if (forwarded == null || forwarded.isBlank()) return null;
        return forwarded.split(",")[0].strip();
    }

    private static String strip(String url) {
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    /** Forwarded headers are believed only from loopback and private addresses (the reverse proxy on the same host or network). */
    static boolean isPrivate(String address) {
        if (address == null || address.isBlank()) return false;
        try {
            InetAddress parsed = InetAddress.getByName(address);
            return parsed.isLoopbackAddress() || parsed.isSiteLocalAddress() || parsed.isLinkLocalAddress();
        } catch (UnknownHostException | RuntimeException e) {
            return false;
        }
    }
}
