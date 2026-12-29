package app.irlaround.api.ota;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import app.irlaround.api.ota.OtaModels.PlannedAsset;
import app.irlaround.api.ota.OtaModels.PlannedRelease;
import app.irlaround.api.ota.OtaModels.Release;
import app.irlaround.api.ota.OtaModels.Staged;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * Turns an uploaded Expo export (metadata.json, bundles, assets, optionally expoConfig.json and ota-hashes.json) into releases: stages and
 * hashes every file, enforces size limits and the disk quota, verifies declared hashes, builds one manifest per platform and hands the lot to
 * {@link OtaReleases} for one atomic commit. Nothing reaches the final directory or the database unless the whole upload is valid.
 */
@OtaComponent
public class OtaPublisher {
    static final String METADATA = "metadata.json";
    static final String EXPO_CONFIG = "expoConfig.json";
    static final String HASHES = "ota-hashes.json";
    private static final Pattern SEGMENT = Pattern.compile("[A-Za-z0-9._@~+=-]{1,200}");
    private static final Pattern EXTENSION = Pattern.compile("[A-Za-z0-9]{1,10}");
    private static final Pattern COMMIT = Pattern.compile("[0-9a-f]{7,64}");
    private static final int MAX_FILES = 5000;
    private static final int MAX_METADATA_BYTES = 1024 * 1024;
    private static final int MAX_CONFIG_BYTES = 256 * 1024;
    private static final long CONTAINER_OVERHEAD = 4L * 1024 * 1024;

    private static final Map<String, String> CONTENT_TYPES = Map.ofEntries(
            Map.entry("png", "image/png"), Map.entry("jpg", "image/jpeg"), Map.entry("jpeg", "image/jpeg"), Map.entry("gif", "image/gif"),
            Map.entry("webp", "image/webp"), Map.entry("svg", "image/svg+xml"), Map.entry("bmp", "image/bmp"), Map.entry("ico", "image/x-icon"),
            Map.entry("heic", "image/heic"), Map.entry("avif", "image/avif"), Map.entry("ttf", "font/ttf"), Map.entry("otf", "font/otf"),
            Map.entry("woff", "font/woff"), Map.entry("woff2", "font/woff2"), Map.entry("mp3", "audio/mpeg"), Map.entry("wav", "audio/wav"),
            Map.entry("m4a", "audio/mp4"), Map.entry("aac", "audio/aac"), Map.entry("ogg", "audio/ogg"), Map.entry("mp4", "video/mp4"),
            Map.entry("mov", "video/quicktime"), Map.entry("webm", "video/webm"), Map.entry("json", "application/json"),
            Map.entry("txt", "text/plain"), Map.entry("html", "text/html"), Map.entry("css", "text/css"), Map.entry("js", "application/javascript"),
            Map.entry("pdf", "application/pdf"), Map.entry("xml", "application/xml"), Map.entry("zip", "application/zip"));

    private final OtaProperties properties;
    private final OtaStore store;
    private final OtaReleases releases;

    public OtaPublisher(OtaProperties properties, OtaStore store, OtaReleases releases) {
        this.properties = properties;
        this.store = store;
        this.releases = releases;
    }

    /** Release parameters from the request; platform is android, ios or all. */
    record Params(String runtime, String platform, String channel, String message, String commit, String createdBy) { }

    record Result(List<Release> releases, int newAssets, int reusedAssets) { }

    /** Upper bound for the bytes of one upload request: the largest release plus container overhead. */
    long maxUploadBytes() {
        return properties.maxReleaseSize().toBytes() + CONTAINER_OVERHEAD;
    }

    long maxFileBytes() {
        return Math.max(properties.maxBundleSize().toBytes(), properties.maxAssetSize().toBytes());
    }

    Params validate(String runtime, String platform, String channel, String message, String commit, String createdBy) {
        if (runtime == null || !OtaProperties.RUNTIME.matcher(runtime).matches())
            throw OtaException.badRequest("invalid_runtime", "runtime must be 1-128 characters of letters, digits and . _ + : -");
        if (platform == null || !Set.of("android", "ios", "all").contains(platform))
            throw OtaException.badRequest("invalid_platform", "platform must be android, ios or all.");
        String chosenChannel = channel == null || channel.isBlank() ? properties.defaultChannel() : channel;
        if (!OtaProperties.CHANNEL.matcher(chosenChannel).matches())
            throw OtaException.badRequest("invalid_channel", "channel must be lowercase letters, digits and . _ - (at most 64).");
        String cleanMessage = message == null ? null : message.replaceAll("[\\p{Cntrl}]", " ").strip();
        if (cleanMessage != null && cleanMessage.length() > 500) throw OtaException.badRequest("invalid_message", "message is limited to 500 characters.");
        if (cleanMessage != null && cleanMessage.isEmpty()) cleanMessage = null;
        String cleanCommit = commit == null || commit.isBlank() ? null : commit.toLowerCase();
        if (cleanCommit != null && !COMMIT.matcher(cleanCommit).matches())
            throw OtaException.badRequest("invalid_commit", "commit must be a git commit hash (7-64 hex characters).");
        String by = createdBy == null || createdBy.isBlank() ? "cli" : createdBy.replaceAll("[\\p{Cntrl}]", " ").strip();
        if (by.isEmpty() || by.length() > 80) throw OtaException.badRequest("invalid_created_by", "by must be 1-80 characters.");
        return new Params(runtime, platform, chosenChannel, cleanMessage, cleanCommit, by);
    }

    /** Refuses a publish when the disk is nearly full or the update directory is at its quota; the check includes the bytes about to arrive. */
    void checkQuota(long incomingBytes) {
        try {
            if (store.freeBytes() - incomingBytes < properties.minFreeSpace().toBytes())
                throw OtaException.insufficientStorage("disk_low", "The server is low on disk space; publishing is refused.");
        } catch (IOException e) {
            throw OtaException.unavailable("disk_unknown", "The free disk space could not be checked.");
        }
        if (releases.assetBytes() + incomingBytes > properties.maxDirectorySize().toBytes())
            throw OtaException.insufficientStorage("quota_exceeded", "The update directory is at its size quota; publishing is refused.");
    }

    Result publish(Params params, UploadReader upload, long declaredBytes) throws IOException {
        if (declaredBytes > 0) checkQuota(declaredBytes);
        Path staging = store.newStagingDirectory();
        try {
            Map<String, Staged> files = new LinkedHashMap<>();
            byte[] metadata = null;
            byte[] expoConfig = null;
            byte[] hashes = null;
            int count = 0;
            for (UploadReader.Entry entry = upload.next(); entry != null; entry = upload.next()) {
                String name = normalize(entry.name());
                if (++count > MAX_FILES) throw OtaException.badRequest("too_many_files", "The upload contains too many files.");
                switch (name) {
                    case METADATA -> { requireAbsent(metadata, name); metadata = small(entry.body(), MAX_METADATA_BYTES, name); }
                    case EXPO_CONFIG -> { requireAbsent(expoConfig, name); expoConfig = small(entry.body(), MAX_CONFIG_BYTES, name); }
                    case HASHES -> { requireAbsent(hashes, name); hashes = small(entry.body(), MAX_METADATA_BYTES, name); }
                    default -> {
                        if (files.containsKey(name)) throw OtaException.badRequest("duplicate_file", "A file appears twice in the upload.");
                        files.put(name, stage(staging, count, entry.body()));
                    }
                }
            }
            if (metadata == null) throw OtaException.badRequest("missing_metadata", "The upload has no metadata.json.");
            JsonNode config = parseObject(expoConfig, EXPO_CONFIG);
            Map<String, String> declared = declaredHashes(hashes);
            List<PlannedRelease> plans = plan(params, files, parseObject(metadata, METADATA), config, declared);
            Set<String> distinct = new HashSet<>();
            long incoming = 0;
            for (PlannedRelease plan : plans) {
                for (PlannedAsset asset : plan.assets()) if (distinct.add(asset.staged().sha256())) incoming += asset.staged().size();
            }
            checkQuota(incoming);
            long existing = releases.existingAssets(distinct);
            List<Release> created = releases.publish(new OtaReleases.PublishMeta(params.runtime(), params.channel(), params.message(),
                    params.commit(), params.createdBy()), plans);
            return new Result(created, distinct.size() - (int) existing, (int) existing);
        } finally {
            store.deleteTree(staging);
        }
    }

    private List<PlannedRelease> plan(Params params, Map<String, Staged> files, JsonNode metadata, JsonNode expoConfig, Map<String, String> declared) {
        JsonNode fileMetadata = metadata.path("fileMetadata");
        if (!fileMetadata.isObject()) throw OtaException.badRequest("invalid_metadata", "metadata.json has no fileMetadata.");
        List<String> platforms = params.platform().equals("all") ? List.of("android", "ios") : List.of(params.platform());
        List<PlannedRelease> plans = new ArrayList<>();
        for (String platform : platforms) {
            JsonNode node = fileMetadata.path(platform);
            if (!node.isObject()) throw OtaException.badRequest("platform_missing", "The export has no " + platform + " bundle.");
            if (!node.path("bundle").isTextual()) throw OtaException.badRequest("invalid_metadata", "metadata.json has no bundle for " + platform + ".");
            Staged bundle = referenced(files, reference(node.path("bundle").asText()), declared);
            if (bundle.size() == 0) throw OtaException.badRequest("empty_bundle", "The " + platform + " bundle is empty.");
            if (bundle.size() > properties.maxBundleSize().toBytes())
                throw OtaException.tooLarge("bundle_too_large", "The " + platform + " bundle is larger than " + properties.maxBundleSize() + ".");
            List<PlannedAsset> assets = new ArrayList<>();
            assets.add(new PlannedAsset(bundle, "application/javascript", ".bundle", true));
            Set<String> keys = new HashSet<>();
            keys.add(bundle.md5());
            JsonNode list = node.path("assets");
            if (!list.isMissingNode() && !list.isArray()) throw OtaException.badRequest("invalid_metadata", "assets must be an array.");
            for (JsonNode item : list) {
                if (!item.path("path").isTextual()) throw OtaException.badRequest("invalid_metadata", "Every asset needs a path.");
                String ext = item.path("ext").isTextual() ? item.path("ext").asText() : "";
                if (!ext.isEmpty() && !EXTENSION.matcher(ext).matches()) throw OtaException.badRequest("invalid_metadata", "An asset has an invalid extension.");
                Staged staged = referenced(files, reference(item.path("path").asText()), declared);
                if (staged.size() > properties.maxAssetSize().toBytes())
                    throw OtaException.tooLarge("asset_too_large", "An asset is larger than " + properties.maxAssetSize() + ".");
                if (!keys.add(staged.md5())) continue;
                String lower = ext.toLowerCase();
                assets.add(new PlannedAsset(staged, CONTENT_TYPES.getOrDefault(lower, "application/octet-stream"), ext.isEmpty() ? "" : "." + lower, false));
            }
            long size = 0;
            Set<String> counted = new HashSet<>();
            for (PlannedAsset asset : assets) if (counted.add(asset.staged().sha256())) size += asset.staged().size();
            if (size > properties.maxReleaseSize().toBytes())
                throw OtaException.tooLarge("release_too_large", "The " + platform + " release is larger than " + properties.maxReleaseSize() + ".");
            plans.add(new PlannedRelease(platform, manifest(params, assets, expoConfig), assets, size));
        }
        return plans;
    }

    /** Everything of the manifest except id and createdAt (columns of the release). Asset URLs are paths relative to the public origin. */
    private ObjectNode manifest(Params params, List<PlannedAsset> assets, JsonNode expoConfig) {
        ObjectNode manifest = OtaJson.MAPPER.createObjectNode();
        manifest.put("runtimeVersion", params.runtime());
        ArrayNode list = manifest.putArray("assets");
        for (PlannedAsset asset : assets) {
            ObjectNode node = OtaJson.MAPPER.createObjectNode();
            node.put("hash", asset.staged().sha256());
            node.put("key", asset.staged().md5());
            node.put("contentType", asset.contentType());
            node.put("fileExtension", asset.fileExtension());
            node.put("url", "/v1/ota/assets/" + asset.staged().sha256());
            if (asset.launch()) manifest.set("launchAsset", node);
            else list.add(node);
        }
        manifest.putObject("metadata").put("channel", params.channel());
        ObjectNode extra = manifest.putObject("extra");
        if (expoConfig != null) extra.set("expoClient", expoConfig);
        extra.put("scopeKey", properties.scopeKey());
        return manifest;
    }

    private Staged referenced(Map<String, Staged> files, String path, Map<String, String> declared) {
        Staged staged = files.get(path);
        if (staged == null) throw OtaException.badRequest("missing_file", "metadata.json lists a file that is not in the upload.");
        String expected = declared.get(path);
        if (expected != null && !expected.equals(staged.sha256()))
            throw OtaException.badRequest("hash_mismatch", "A file's SHA-256 differs from the hash declared in " + HASHES + ".");
        return staged;
    }

    private Map<String, String> declaredHashes(byte[] bytes) {
        Map<String, String> declared = new LinkedHashMap<>();
        JsonNode root = parseObject(bytes, HASHES);
        if (root == null) return declared;
        JsonNode files = root.path("files");
        if (!files.isObject()) throw OtaException.badRequest("invalid_hashes", HASHES + " needs a files object.");
        files.fields().forEachRemaining(e -> {
            if (!e.getValue().isTextual() || !OtaHashes.isSha256Base64Url(e.getValue().asText()))
                throw OtaException.badRequest("invalid_hashes", HASHES + " holds a value that is not a base64url SHA-256.");
            declared.put(reference(e.getKey()), e.getValue().asText());
        });
        return declared;
    }

    private static JsonNode parseObject(byte[] bytes, String name) {
        if (bytes == null) return null;
        try {
            JsonNode node = OtaJson.MAPPER.readTree(bytes);
            if (node == null || !node.isObject()) throw OtaException.badRequest("invalid_json", name + " must be a JSON object.");
            return node;
        } catch (JsonProcessingException e) {
            throw OtaException.badRequest("invalid_json", name + " is not valid JSON.");
        } catch (IOException e) {
            throw OtaException.badRequest("invalid_json", name + " could not be read.");
        }
    }

    private static void requireAbsent(byte[] current, String name) {
        if (current != null) throw OtaException.badRequest("duplicate_file", name + " appears twice in the upload.");
    }

    private static byte[] small(InputStream in, int limit, String name) throws IOException {
        byte[] data = in.readNBytes(limit + 1);
        if (data.length > limit) throw OtaException.tooLarge("file_too_large", name + " is too large.");
        return data;
    }

    private Staged stage(Path directory, int index, InputStream in) throws IOException {
        Path file = directory.resolve("f" + index);
        MessageDigest sha = OtaHashes.digest("SHA-256");
        MessageDigest md5 = OtaHashes.digest("MD5");
        long limit = maxFileBytes();
        long size = 0;
        byte[] buffer = new byte[64 * 1024];
        try (OutputStream out = Files.newOutputStream(file, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
            int n;
            while ((n = in.read(buffer)) != -1) {
                size += n;
                if (size > limit) throw OtaException.tooLarge("file_too_large", "A file in the upload is larger than any allowed file.");
                sha.update(buffer, 0, n);
                md5.update(buffer, 0, n);
                out.write(buffer, 0, n);
            }
        }
        return new Staged(file, size, OtaHashes.base64Url(sha.digest()), OtaHashes.hex(md5.digest()));
    }

    /** A path written by the exporter inside metadata.json; {@code expo export} on Windows writes backslashes there. */
    private static String reference(String path) {
        return normalize(path.replace('\\', '/'));
    }

    /** Names inside an upload are only ever map keys, never file names, but they are still restricted to plain relative paths. */
    static String normalize(String raw) {
        String name = raw == null ? "" : raw;
        while (name.startsWith("./")) name = name.substring(2);
        if (name.isEmpty() || name.length() > 300 || name.startsWith("/") || name.endsWith("/") || name.contains("\\") || name.indexOf('\0') >= 0)
            throw OtaException.badRequest("invalid_path", "A file path in the upload is not allowed.");
        String[] segments = name.split("/", -1);
        if (segments.length > 12) throw OtaException.badRequest("invalid_path", "A file path in the upload is not allowed.");
        for (String segment : segments) {
            if (segment.equals(".") || segment.equals("..") || !SEGMENT.matcher(segment).matches())
                throw OtaException.badRequest("invalid_path", "A file path in the upload is not allowed.");
        }
        return name;
    }
}
