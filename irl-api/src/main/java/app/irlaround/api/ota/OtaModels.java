package app.irlaround.api.ota;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.UUID;
import com.fasterxml.jackson.databind.JsonNode;

/** Row types of the update server. */
final class OtaModels {
    static final DateTimeFormatter ISO_MILLIS = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);

    private OtaModels() { }

    /**
     * One published unit for a (runtime, platform, channel) target. {@code manifest} holds everything except the id and createdAt (those are
     * columns), with asset URLs as paths so a change of public origin needs no migration; null for a rollback directive.
     */
    record Release(UUID id, UUID groupId, String kind, String runtimeVersion, String platform, String channel, String message,
                   String gitCommit, Instant createdAt, String createdBy, JsonNode manifest, String launchAssetHash, String status,
                   long sizeBytes, UUID sourceReleaseId, Instant rolledBackAt) {
        boolean isRollback() { return kind.equals("rollback"); }
    }

    record Asset(String hash, String contentType, String fileExtension, long sizeBytes, String path) { }

    /** A file extracted from an upload, hashed while it was written to the staging directory. */
    record Staged(java.nio.file.Path file, long size, String sha256, String md5) { }

    /** An asset of a release as described by the manifest. */
    record PlannedAsset(Staged staged, String contentType, String fileExtension, boolean launch) { }

    /** What one platform of an upload turns into. */
    record PlannedRelease(String platform, JsonNode manifest, java.util.List<PlannedAsset> assets, long sizeBytes) { }

    static String iso(Instant instant) {
        return ISO_MILLIS.format(instant);
    }
}
