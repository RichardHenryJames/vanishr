package app.irlaround.api.ota;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import app.irlaround.api.ota.OtaModels.Release;
import app.irlaround.api.ota.OtaReleases.Snapshot;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * The Expo Updates protocol, version 1, server side: decides what a client gets (a manifest, a noUpdateAvailable or rollBackToEmbedded
 * directive) and renders it as a multipart/mixed response (or, when the client does not accept multipart, as a JSON manifest). The
 * rendered bytes are cached per release in the release snapshot, so answering a client is a map lookup plus a byte copy.
 */
@OtaComponent
public class OtaManifests {
    static final String PROTOCOL_VERSION = "1";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String VARY = "expo-platform, expo-runtime-version, expo-channel-name, expo-current-update-id, expo-embedded-update-id, "
            + "expo-recent-failed-update-ids, expo-expect-signature, accept";

    private final OtaReleases releases;
    private final OtaSigner signer;

    public OtaManifests(OtaReleases releases, OtaSigner signer) {
        this.releases = releases;
        this.signer = signer;
    }

    /** The parsed and validated request headers; ids are lowercase. */
    record Query(String platform, String runtime, String channel, String currentUpdateId, String embeddedUpdateId, Set<String> failedUpdateIds,
                 boolean expectSignature, String accept, String baseUrl) { }

    record Response(int status, String contentType, Map<String, String> headers, byte[] body) { }

    /** A rendered part (manifest or directive): the exact body bytes that are signed, and the multipart wrappers built from them. */
    static final class Served {
        final String name;
        final byte[] body;
        final String boundary;
        private volatile String signature;
        private volatile byte[] plain;
        private volatile byte[] signed;

        Served(String name, byte[] body) {
            this.name = name;
            this.body = body;
            this.boundary = boundaryNotIn(body);
        }

        String signature(OtaSigner signer) {
            String value = signature;
            if (value == null) signature = value = signer.header(body);
            return value;
        }

        byte[] multipart(boolean withSignature, OtaSigner signer) {
            byte[] cached = withSignature ? signed : plain;
            if (cached != null) return cached;
            ByteArrayOutputStream out = new ByteArrayOutputStream(body.length + 400);
            StringBuilder head = new StringBuilder("--").append(boundary).append("\r\n")
                    .append("content-disposition: form-data; name=\"").append(name).append("\"\r\n")
                    .append("content-type: application/json; charset=utf-8\r\n");
            if (withSignature) head.append("expo-signature: ").append(signature(signer)).append("\r\n");
            head.append("\r\n");
            out.writeBytes(head.toString().getBytes(StandardCharsets.UTF_8));
            out.writeBytes(body);
            out.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            byte[] bytes = out.toByteArray();
            if (withSignature) signed = bytes;
            else plain = bytes;
            return bytes;
        }

        private static String boundaryNotIn(byte[] body) {
            String text = new String(body, StandardCharsets.ISO_8859_1);
            while (true) {
                byte[] random = new byte[16];
                RANDOM.nextBytes(random);
                String candidate = "irl-ota-" + OtaHashes.hex(random);
                if (!text.contains(candidate)) return candidate;
            }
        }
    }

    Response respond(Query query) {
        Snapshot snapshot = releases.snapshot();
        Release release = snapshot.active.get(OtaReleases.targetKey(query.runtime(), query.platform(), query.channel()));
        Map<String, String> headers = commonHeaders(query.channel());
        if (release != null && release.isRollback()) {
            if (query.currentUpdateId() != null && query.currentUpdateId().equals(query.embeddedUpdateId())) release = null;
            else return directive(query, headers, served(snapshot, "d:rollback:" + release.id(), "directive", rollbackBody(release)));
        } else if (release != null && (release.id().toString().equals(query.currentUpdateId()) || query.failedUpdateIds().contains(release.id().toString()))) {
            // Already running it, or it failed to launch on this device: serving it again can only repeat the failure.
            release = null;
        }
        if (release == null) return directive(query, headers, served(snapshot, "d:none", "directive", NO_UPDATE));
        Served manifest = served(snapshot, "m:" + release.id() + "|" + query.baseUrl(), "manifest", manifestBody(release, query.baseUrl()));
        return manifest(query, headers, manifest);
    }

    private static final byte[] NO_UPDATE = "{\"type\":\"noUpdateAvailable\"}".getBytes(StandardCharsets.UTF_8);

    private Response manifest(Query query, Map<String, String> headers, Served served) {
        Negotiation negotiation = Negotiation.of(query.accept());
        if (query.expectSignature() && !signer.available())
            throw OtaException.badRequest("signing_unavailable", "Code signing was requested but this server has no signing key.");
        if (negotiation.multipart) {
            headers.put("content-type", "multipart/mixed; boundary=" + served.boundary);
            return new Response(200, "multipart/mixed; boundary=" + served.boundary, headers, served.multipart(query.expectSignature(), signer));
        }
        if (negotiation.expoJson || negotiation.json) {
            String type = negotiation.expoJson ? "application/expo+json; charset=utf-8" : "application/json; charset=utf-8";
            if (query.expectSignature()) headers.put("expo-signature", served.signature(signer));
            return new Response(200, type, headers, served.body);
        }
        throw OtaException.notAcceptable("Send Accept: multipart/mixed, application/expo+json or application/json.");
    }

    private Response directive(Query query, Map<String, String> headers, Served served) {
        Negotiation negotiation = Negotiation.of(query.accept());
        if (!negotiation.multipart) throw OtaException.notAcceptable("Directives need Accept: multipart/mixed.");
        if (query.expectSignature() && !signer.available())
            throw OtaException.badRequest("signing_unavailable", "Code signing was requested but this server has no signing key.");
        String type = "multipart/mixed; boundary=" + served.boundary;
        headers.put("content-type", type);
        return new Response(200, type, headers, served.multipart(query.expectSignature(), signer));
    }

    private Map<String, String> commonHeaders(String channel) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("expo-protocol-version", PROTOCOL_VERSION);
        headers.put("expo-sfv-version", "0");
        headers.put("expo-manifest-filters", "channel=\"" + channel + "\"");
        headers.put("expo-server-defined-headers", "irl-ota-server=\"1\"");
        headers.put("cache-control", "private, max-age=0");
        headers.put("vary", VARY);
        return headers;
    }

    private Served served(Snapshot snapshot, String key, String name, byte[] body) {
        Object cached = snapshot.rendered.get(key);
        if (cached instanceof Served served) return served;
        Served created = new Served(name, body);
        if (snapshot.rendered.size() < 256) snapshot.rendered.putIfAbsent(key, created);
        return created;
    }

    /** The manifest JSON: fixed key order, absolute asset URLs, id and createdAt from the release. These are the bytes that are signed. */
    byte[] manifestBody(Release release, String baseUrl) {
        JsonNode stored = release.manifest();
        ObjectNode manifest = OtaJson.MAPPER.createObjectNode();
        manifest.put("id", release.id().toString());
        manifest.put("createdAt", OtaModels.iso(release.createdAt()));
        manifest.put("runtimeVersion", release.runtimeVersion());
        manifest.set("launchAsset", absolute(stored.path("launchAsset"), baseUrl));
        var assets = manifest.putArray("assets");
        for (JsonNode asset : stored.path("assets")) assets.add(absolute(asset, baseUrl));
        manifest.set("metadata", stored.path("metadata"));
        manifest.set("extra", stored.path("extra"));
        return write(manifest);
    }

    private static ObjectNode absolute(JsonNode asset, String baseUrl) {
        ObjectNode node = OtaJson.MAPPER.createObjectNode();
        for (String field : List.of("hash", "key", "contentType", "fileExtension")) if (asset.has(field)) node.set(field, asset.get(field));
        node.put("url", baseUrl + asset.path("url").asText());
        return node;
    }

    /** commitTime is when the rollback was made; a client applies it only if that is later than the update it is running. */
    byte[] rollbackBody(Release rollback) {
        ObjectNode directive = OtaJson.MAPPER.createObjectNode();
        directive.put("type", "rollBackToEmbedded");
        directive.putObject("parameters").put("commitTime", OtaModels.iso(rollback.createdAt()));
        return write(directive);
    }

    private static byte[] write(JsonNode node) {
        try {
            return OtaJson.MAPPER.writeValueAsBytes(node);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Which representations the Accept header allows. A missing header allows everything. */
    record Negotiation(boolean multipart, boolean expoJson, boolean json) {
        static Negotiation of(String accept) {
            if (accept == null || accept.isBlank()) return new Negotiation(true, true, true);
            boolean multipart = false;
            boolean expo = false;
            boolean json = false;
            for (String range : accept.split(",")) {
                String[] parts = range.split(";");
                String type = parts[0].strip().toLowerCase(Locale.ROOT);
                double quality = 1;
                for (int i = 1; i < parts.length; i++) {
                    String parameter = parts[i].strip();
                    if (parameter.startsWith("q=")) {
                        try {
                            quality = Double.parseDouble(parameter.substring(2));
                        } catch (NumberFormatException e) {
                            quality = 0;
                        }
                    }
                }
                if (quality <= 0) continue;
                switch (type) {
                    case "multipart/mixed", "multipart/*" -> multipart = true;
                    case "application/expo+json" -> expo = true;
                    case "application/json", "application/*" -> json = true;
                    case "*/*" -> { multipart = true; expo = true; json = true; }
                    default -> { }
                }
            }
            return new Negotiation(multipart, expo, json);
        }
    }

    /** Extracts the ids from an SFV list of strings (Expo-Recent-Failed-Update-IDs: "id1", "id2"). Anything that is not a UUID is ignored. */
    static Set<String> parseIdList(String header) {
        if (header == null || header.length() > 4096) return Set.of();
        java.util.Set<String> ids = new java.util.LinkedHashSet<>();
        java.util.regex.Matcher matcher = java.util.regex.Pattern.compile("([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})").matcher(header);
        while (matcher.find() && ids.size() < 20) ids.add(matcher.group(1).toLowerCase(Locale.ROOT));
        return ids;
    }

    Optional<Release> activeFor(String runtime, String platform, String channel) {
        return Optional.ofNullable(releases.snapshot().active.get(OtaReleases.targetKey(runtime, platform, channel)));
    }
}
