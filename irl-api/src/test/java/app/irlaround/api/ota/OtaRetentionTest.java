package app.irlaround.api.ota;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.ota.OtaTestClient.Request;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Retention (the newest 20 releases per target) and garbage collection of orphaned assets, stray files and stale uploads. */
class OtaRetentionTest extends OtaTestBase {
    @Autowired OtaMaintenance maintenance;

    private boolean assetRowExists(String hash) {
        return releases.asset(hash).isPresent();
    }

    @Test
    void keepsTheNewestTwentyReleasesPerTargetAndRemovesAssetsNothingUses() throws Exception {
        String runtime = newRuntime();
        List<String> ids = new ArrayList<>();
        List<OtaTestExport> exports = new ArrayList<>();
        for (int i = 0; i < 24; i++) {
            rateLimits.reset();
            OtaTestExport export = OtaTestExport.of("ret" + i, "android");
            exports.add(export);
            ids.add(publish(export, runtime, "android", null, "release " + i).path("releases").get(0).path("id").asText());
        }
        // Another target with few releases must not be touched.
        String otherRuntime = newRuntime();
        String otherId = publish(OtaTestExport.of("other", "android"), otherRuntime, "android", null, null).path("releases").get(0).path("id").asText();

        OtaReleases.Collected result = maintenance.collectNow();
        assertThat(result.releases()).isGreaterThanOrEqualTo(4);

        var remaining = releases.list(runtime, "android", "production-play", null, 200);
        assertThat(remaining).hasSize(20);
        assertThat(remaining.stream().map(r -> r.id().toString())).containsExactlyInAnyOrderElementsOf(ids.subList(4, 24));
        assertThat(remaining.stream().filter(r -> r.status().equals("active")).map(r -> r.id().toString())).containsExactly(ids.get(23));
        assertThat(releases.find(UUID.fromString(otherId))).isPresent();

        for (int i = 0; i < 4; i++) {
            OtaTestExport export = exports.get(i);
            String bundle = OtaTestExport.sha256Base64Url(export.get(export.bundlePath("android")));
            assertThat(assetRowExists(bundle)).as("bundle of removed release " + i).isFalse();
            String hex = HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(export.get(export.bundlePath("android"))));
            assertThat(Files.exists(DIRECTORY.resolve("assets").resolve(hex.substring(0, 2)).resolve(hex.substring(2, 4)).resolve(hex))).isFalse();
        }
        // The shared logo and every asset of a retained release survive, and the newest release still works end to end.
        JsonNode manifest = client().fetch(new Request(runtime)).manifest();
        assertThat(manifest.path("id").asText()).isEqualTo(ids.get(23));
        assertThat(client().download(manifest.path("launchAsset")).getStatus()).isEqualTo(200);
        for (JsonNode asset : manifest.path("assets")) assertThat(client().download(asset).getStatus()).isEqualTo(200);

        OtaReleases.Collected again = maintenance.collectNow();
        assertThat(again.releases()).as("a second run finds nothing more to remove").isZero();
        assertThat(again.assets()).isZero();
        assertThat(releases.list(runtime, "android", "production-play", null, 200)).hasSize(20);
    }

    @Test
    void sweepsStrayAssetFilesAndStaleUploadDirectoriesButKeepsRecentOnes() throws Exception {
        String runtime = newRuntime();
        publish(OtaTestExport.of("sweep", "android"), runtime, "android", null, null);

        String hex = HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(("stray" + UUID.randomUUID()).getBytes()));
        Path stray = DIRECTORY.resolve("assets").resolve(hex.substring(0, 2)).resolve(hex.substring(2, 4)).resolve(hex);
        Files.createDirectories(stray.getParent());
        Files.writeString(stray, "left behind by a failed commit");
        Path stale = Files.createDirectory(DIRECTORY.resolve("tmp").resolve("upload-stale-" + UUID.randomUUID()));
        Files.writeString(stale.resolve("f1"), "half an upload");
        Files.setLastModifiedTime(stale, FileTime.from(Instant.now().minusSeconds(3 * 3600)));
        Path recent = Files.createDirectory(DIRECTORY.resolve("tmp").resolve("upload-recent-" + UUID.randomUUID()));

        OtaReleases.Collected result = maintenance.collectNow();
        assertThat(result.orphanFiles()).isGreaterThanOrEqualTo(1);
        assertThat(result.stagingDirectories()).isGreaterThanOrEqualTo(1);
        assertThat(stray).doesNotExist();
        assertThat(stale).doesNotExist();
        assertThat(recent).exists();
        Files.delete(recent);

        // The release published above is still fully served.
        JsonNode manifest = client().fetch(new Request(runtime)).manifest();
        assertThat(client().download(manifest.path("launchAsset")).getStatus()).isEqualTo(200);
    }

    @Test
    void anAssetStillUsedByAnyRetainedReleaseIsNeverCollected() throws Exception {
        String runtime = newRuntime();
        publish(OtaTestExport.of("shared-use", "android"), runtime, "android", "a", null);
        String logoHash = OtaTestExport.sha256Base64Url("logo-png-bytes-shared-by-every-export".repeat(20).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        publish(OtaTestExport.of("shared-use-2", "android"), runtime, "android", "b", null);
        maintenance.collectNow();
        assertThat(assetRowExists(logoHash)).isTrue();
        assertThat(db.count("SELECT count(*) FROM irl.ota_release_assets ra JOIN irl.ota_releases r ON r.id = ra.release_id "
                + "WHERE ra.asset_hash = :h AND r.runtime_version = :rt", Db.p("h", logoHash, "rt", runtime))).isEqualTo(2);
    }
}
