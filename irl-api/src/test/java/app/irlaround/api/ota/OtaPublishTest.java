package app.irlaround.api.ota;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import app.irlaround.api.common.Db;
import app.irlaround.api.ota.OtaTestClient.Request;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

/** Publishing, authentication, validation, deduplication, atomicity and concurrency of the publisher endpoints. */
class OtaPublishTest extends OtaTestBase {
    private static String code(MockHttpServletResponse response) throws Exception {
        return new com.fasterxml.jackson.databind.ObjectMapper().readTree(response.getContentAsString()).path("error").path("code").asText();
    }

    private long releaseCount(String runtime) {
        return db.count("SELECT count(*) FROM irl.ota_releases WHERE runtime_version = :r", Db.p("r", runtime));
    }

    private MockHttpServletResponse publishTar(String runtime, String platform, byte[] tar) throws Exception {
        return send(publishRequest("runtime=" + runtime + "&platform=" + platform, tar));
    }

    private int stagedDirectories() throws Exception {
        try (var children = Files.list(DIRECTORY.resolve("tmp"))) {
            return (int) children.count();
        }
    }

    @Test
    void publisherEndpointsNeedThePublisherToken() throws Exception {
        String runtime = newRuntime();
        byte[] tar = OtaTestExport.of("auth", "android").tar();
        String query = "runtime=" + runtime + "&platform=android";
        var missing = send(rawPost("/v1/ota/publish?" + query).contentType("application/x-tar").content(tar));
        var wrong = send(rawPost("/v1/ota/publish?" + query).header("Authorization", "Bearer " + TOKEN + "x")
                .contentType("application/x-tar").content(tar));
        var userJwt = send(rawPost("/v1/ota/publish?" + query).header("Authorization", "Bearer " + newUser("ana").token())
                .contentType("application/x-tar").content(tar));
        var basic = send(rawPost("/v1/ota/publish?" + query).header("Authorization", "Basic " + TOKEN)
                .contentType("application/x-tar").content(tar));
        var inQuery = send(rawPost("/v1/ota/publish?" + query + "&token=" + TOKEN).contentType("application/x-tar").content(tar));
        var emptyBearer = send(rawPost("/v1/ota/publish?" + query).header("Authorization", "Bearer ")
                .contentType("application/x-tar").content(tar));
        for (MockHttpServletResponse response : List.of(missing, wrong, userJwt, basic, inQuery, emptyBearer)) {
            assertThat(response.getStatus()).isEqualTo(401);
            assertThat(code(response)).isEqualTo("unauthorized");
            assertThat(response.getContentAsString()).doesNotContain(TOKEN);
        }
        assertThat(send(rawGet("/v1/ota/releases")).getStatus()).isEqualTo(401);
        assertThat(send(rawGet("/v1/ota/releases").header("Authorization", "Bearer nope")).getStatus()).isEqualTo(401);
        assertThat(send(rawPost("/v1/ota/releases/" + UUID.randomUUID() + "/rollback")).getStatus()).isEqualTo(401);
        assertThat(releaseCount(runtime)).isZero();

        assertThat(send(publishRequest(query, tar)).getStatus()).isEqualTo(201);
        assertThat(releaseCount(runtime)).isEqualTo(1);
    }

    @Test
    void failedAttemptsAndPublishesAreRateLimitedPerClientBeforeTheTokenIsChecked() throws Exception {
        byte[] tar = OtaTestExport.of("rate", "android").tar();
        for (int i = 0; i < 20; i++) {
            var response = send(rawPost("/v1/ota/publish?runtime=" + newRuntime() + "&platform=android")
                    .header("Authorization", "Bearer wrong-" + i).contentType("application/x-tar").content(tar));
            assertThat(response.getStatus()).isEqualTo(401);
        }
        var limited = send(publishRequest("runtime=" + newRuntime() + "&platform=android", tar));
        assertThat(limited.getStatus()).isEqualTo(429);
        assertThat(limited.getHeader("Retry-After")).isNotBlank();
        assertThat(code(limited)).isEqualTo("rate_limited");
    }

    @Test
    void aRealPublishIsLimitedToTwentyPerHour() throws Exception {
        String runtime = newRuntime();
        for (int i = 0; i < 20; i++) {
            assertThat(send(publishRequest("runtime=" + runtime + "&platform=android&channel=rate", OtaTestExport.of("r" + i, "android").tar())).getStatus())
                    .as("publish " + i).isEqualTo(201);
        }
        assertThat(send(publishRequest("runtime=" + runtime + "&platform=android&channel=rate", OtaTestExport.of("r20", "android").tar())).getStatus())
                .isEqualTo(429);
        assertThat(releaseCount(runtime)).isEqualTo(20);
    }

    @Test
    void storesReleaseRowsFilesAndTheManifestContentAddressed() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.of("rows", "android", "ios");
        JsonNode result = publish(export, runtime, "all", "preview", "Fix the feed");
        assertThat(result.path("newAssets").asInt()).isPositive();

        for (JsonNode release : result.path("releases")) {
            var row = releases.find(UUID.fromString(release.path("id").asText())).orElseThrow();
            assertThat(row.runtimeVersion()).isEqualTo(runtime);
            assertThat(row.channel()).isEqualTo("preview");
            assertThat(row.message()).isEqualTo("Fix the feed");
            assertThat(row.status()).isEqualTo("active");
            assertThat(row.kind()).isEqualTo("update");
            assertThat(row.createdBy()).isEqualTo("cli");
            assertThat(row.groupId()).isEqualTo(UUID.fromString(result.path("releases").get(0).path("groupId").asText()));
            String bundle = export.bundlePath(row.platform());
            assertThat(row.launchAssetHash()).isEqualTo(OtaTestExport.sha256Base64Url(export.get(bundle)));
            long expected = export.get(bundle).length;
            for (JsonNode asset : row.manifest().path("assets")) expected += releases.asset(asset.path("hash").asText()).orElseThrow().sizeBytes();
            assertThat(row.sizeBytes()).isEqualTo(expected);
            assertThat(row.manifest().path("launchAsset").path("url").asText()).startsWith("/v1/ota/assets/");
        }
        var launch = releases.asset(OtaTestExport.sha256Base64Url(export.get(export.bundlePath("android")))).orElseThrow();
        String hex = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(export.get(export.bundlePath("android"))));
        assertThat(launch.path()).isEqualTo(hex.substring(0, 2) + "/" + hex.substring(2, 4) + "/" + hex);
        assertThat(Files.readAllBytes(store.resolve(launch.path()))).isEqualTo(export.get(export.bundlePath("android")));
        assertThat(launch.contentType()).isEqualTo("application/javascript");
        assertThat(stagedDirectories()).isZero();
    }

    @Test
    void acceptsMultipartFormDataEquivalentToTar() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.of("multi", "android");
        // A file whose content looks like boundary prefixes must survive intact.
        byte[] tricky = ("start\r\n--almost\r\n--bound\r\n--boundary-x not the end\r\n" + "x".repeat(70_000) + "\r\n--").getBytes(StandardCharsets.UTF_8);
        String boundary = "----irl-boundary-0123456789";
        export.with("unreferenced.bin", tricky);
        var response = send(rawPost("/v1/ota/publish?runtime=" + runtime + "&platform=android")
                .header("Authorization", "Bearer " + TOKEN).contentType("multipart/form-data; boundary=" + boundary).content(export.multipart(boundary)));
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);

        JsonNode manifest = client().fetch(new Request(runtime)).manifest();
        assertThat(manifest.path("launchAsset").path("hash").asText()).isEqualTo(OtaTestExport.sha256Base64Url(export.get(export.bundlePath("android"))));
        assertThat(client().download(manifest.path("launchAsset")).getStatus()).isEqualTo(200);
        for (JsonNode asset : manifest.path("assets")) assertThat(client().download(asset).getStatus()).isEqualTo(200);

        var unterminated = send(rawPost("/v1/ota/publish?runtime=" + runtime + "&platform=android")
                .header("Authorization", "Bearer " + TOKEN).contentType("multipart/form-data; boundary=" + boundary)
                .content(Arrays.copyOf(export.multipart(boundary), 5000)));
        assertThat(unterminated.getStatus()).isEqualTo(400);
        var noBoundary = send(rawPost("/v1/ota/publish?runtime=" + runtime + "&platform=android")
                .header("Authorization", "Bearer " + TOKEN).contentType("multipart/form-data").content(export.multipart(boundary)));
        assertThat(noBoundary.getStatus()).isEqualTo(400);
        assertThat(code(noBoundary)).isEqualTo("invalid_multipart");
    }

    @Test
    void acceptsTheBackslashPathsThatExpoExportWritesIntoMetadataOnWindows() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.of("windows", "android").windowsMetadata();
        assertThat(new String(export.get("metadata.json"), StandardCharsets.UTF_8)).contains("assets\\\\");
        publish(export, runtime, "android", null, null);
        JsonNode manifest = client().fetch(new Request(runtime)).manifest();
        assertThat(client().download(manifest.path("launchAsset")).getStatus()).isEqualTo(200);
        assertThat(manifest.path("assets")).hasSize(2);
    }

    @Test
    void identicalFilesAreStoredOnceAcrossReleases() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.of("dedupe", "android");
        JsonNode first = publish(export, runtime, "android", null, null);
        long assetsAfterFirst = db.count("SELECT count(*) FROM irl.ota_assets", Db.p());
        int filesAfterFirst = store.listAssetFiles().size();
        assertThat(first.path("reusedAssets").asInt() + first.path("newAssets").asInt()).isEqualTo(3);

        JsonNode second = publish(export, runtime, "android", null, "same again");
        assertThat(second.path("newAssets").asInt()).isZero();
        assertThat(second.path("reusedAssets").asInt()).isEqualTo(3);
        assertThat(db.count("SELECT count(*) FROM irl.ota_assets", Db.p())).isEqualTo(assetsAfterFirst);
        assertThat(store.listAssetFiles()).hasSize(filesAfterFirst);

        // A different release shares only the logo.
        JsonNode third = publish(OtaTestExport.of("dedupe-other", "android"), runtime, "android", null, null);
        assertThat(third.path("reusedAssets").asInt()).isEqualTo(1);
        assertThat(third.path("newAssets").asInt()).isEqualTo(2);
    }

    @Test
    void unsafeFileNamesAreRefusedAndNothingIsWritten() throws Exception {
        String runtime = newRuntime();
        int filesBefore = store.listAssetFiles().size();
        for (String name : new String[]{"../evil.txt", "/etc/passwd", "a/../../b", "a//b", "C:\\windows\\x", "dir\\file", "a/./b/../c", "..", "x/..", "trail/", "bad name.txt", "a/%2e%2e/b"}) {
            OtaTestExport export = OtaTestExport.of("trav", "android");
            Map<String, byte[]> files = new LinkedHashMap<>(export.files);
            files.put(name, "evil".getBytes(StandardCharsets.UTF_8));
            var response = publishTar(runtime, "android", OtaTestExport.tar(files));
            assertThat(response.getStatus()).as("entry " + name).isEqualTo(400);
            assertThat(code(response)).as("entry " + name).isEqualTo("invalid_path");
        }
        // Paths named by metadata.json are checked as well.
        OtaTestExport metaTraversal = OtaTestExport.of("trav2", "android");
        String metadata = new String(metaTraversal.get("metadata.json"), StandardCharsets.UTF_8).replace(metaTraversal.bundlePath("android"), "../../outside.hbc");
        metaTraversal.with("metadata.json", metadata.getBytes(StandardCharsets.UTF_8));
        var response = publishTar(runtime, "android", metaTraversal.tar());
        assertThat(response.getStatus()).isEqualTo(400);
        assertThat(code(response)).isEqualTo("invalid_path");

        assertThat(releaseCount(runtime)).isZero();
        assertThat(store.listAssetFiles()).hasSize(filesBefore);
        assertThat(stagedDirectories()).isZero();
        try (var walk = Files.walk(DIRECTORY)) {
            assertThat(walk.filter(p -> p.getFileName().toString().contains("evil") || p.getFileName().toString().contains("outside"))).isEmpty();
        }
        assertThat(Files.exists(DIRECTORY.getParent().resolve("evil.txt"))).isFalse();
    }

    @Test
    void brokenOrInvalidUploadsAreRejectedWithoutSideEffects() throws Exception {
        String runtime = newRuntime();
        int filesBefore = store.listAssetFiles().size();
        OtaTestExport good = OtaTestExport.of("bad", "android");
        byte[] tar = good.tar();

        record Case(String name, byte[] body, int status, String code) { }
        List<Case> cases = new ArrayList<>();
        cases.add(new Case("garbage", "this is not a tar archive".repeat(60).getBytes(StandardCharsets.UTF_8), 400, "invalid_tar"));
        cases.add(new Case("empty", new byte[0], 400, "missing_metadata"));
        cases.add(new Case("truncated", Arrays.copyOf(tar, tar.length / 2), 400, "truncated_upload"));
        cases.add(new Case("no metadata", OtaTestExport.of("bad", "android").without("metadata.json").tar(), 400, "missing_metadata"));
        cases.add(new Case("metadata not json", OtaTestExport.of("bad", "android").with("metadata.json", "{nope".getBytes()).tar(), 400, "invalid_json"));
        cases.add(new Case("metadata not object", OtaTestExport.of("bad", "android").with("metadata.json", "[1]".getBytes()).tar(), 400, "invalid_json"));
        cases.add(new Case("no fileMetadata", OtaTestExport.of("bad", "android").with("metadata.json", "{}".getBytes()).tar(), 400, "invalid_metadata"));
        cases.add(new Case("missing bundle file", OtaTestExport.of("bad", "android").without(good.bundlePath("android")).tar(), 400, "missing_file"));
        cases.add(new Case("expo config not object", OtaTestExport.of("bad", "android").with("expoConfig.json", "[]".getBytes()).tar(), 400, "invalid_json"));
        cases.add(new Case("hashes mismatch", OtaTestExport.of("bad", "android")
                .with("ota-hashes.json", ("{\"files\":{\"" + good.bundlePath("android") + "\":\"" + OtaTestExport.sha256Base64Url("other".getBytes()) + "\"}}").getBytes()).tar(), 400, "hash_mismatch"));
        cases.add(new Case("hashes malformed", OtaTestExport.of("bad", "android").with("ota-hashes.json", "{\"files\":{\"x\":\"short\"}}".getBytes()).tar(), 400, "invalid_hashes"));
        byte[] symlink = new ByteArrayOutputStream() {{
            writeBytes(OtaTestExport.header("link", 0, '2'));
            writeBytes(new byte[1024]);
        }}.toByteArray();
        cases.add(new Case("symlink entry", symlink, 400, "unsupported_tar_entry"));
        for (Case c : cases) {
            var response = publishTar(runtime, "android", c.body());
            assertThat(response.getStatus()).as(c.name()).isEqualTo(c.status());
            assertThat(code(response)).as(c.name()).isEqualTo(c.code());
        }
        // The whole upload is refused when one requested platform is missing, so the android release is not created either.
        var missingIos = publishTar(runtime, "all", good.tar());
        assertThat(missingIos.getStatus()).isEqualTo(400);
        assertThat(code(missingIos)).isEqualTo("platform_missing");

        assertThat(releaseCount(runtime)).isZero();
        assertThat(store.listAssetFiles()).hasSize(filesBefore);
        assertThat(stagedDirectories()).isZero();
    }

    @Test
    void duplicateEntriesAndBadParametersAreRejected() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.of("dup", "android");
        byte[] duplicated = new ByteArrayOutputStream() {{
            byte[] data = export.get("expoConfig.json");
            writeBytes(OtaTestExport.header("expoConfig.json", data.length, '0'));
            writeBytes(data);
            writeBytes(new byte[(512 - data.length % 512) % 512]);
            writeBytes(export.tar());
        }}.toByteArray();
        var dup = publishTar(runtime, "android", duplicated);
        assertThat(dup.getStatus()).isEqualTo(400);
        assertThat(code(dup)).isEqualTo("duplicate_file");

        byte[] tar = export.tar();
        for (String query : new String[]{"platform=android", "runtime=has%20space&platform=android", "runtime=" + runtime + "&platform=windows",
                "runtime=" + runtime, "runtime=" + runtime + "&platform=android&channel=Prod", "runtime=" + runtime + "&platform=android&commit=nothex",
                "runtime=" + runtime + "&platform=android&message=" + "m".repeat(501), "runtime=" + runtime + "&platform=android&by=" + "b".repeat(81)}) {
            assertThat(send(publishRequest(query, tar)).getStatus()).as(query).isEqualTo(400);
        }
        assertThat(send(rawPost("/v1/ota/publish?runtime=" + runtime + "&platform=android").header("Authorization", "Bearer " + TOKEN)
                .contentType("application/json").content(tar)).getStatus()).isEqualTo(415);
        assertThat(send(rawPost("/v1/ota/publish?runtime=" + runtime + "&platform=android").header("Authorization", "Bearer " + TOKEN)
                .content(tar)).getStatus()).isEqualTo(400);
        assertThat(releaseCount(runtime)).isZero();
    }

    @Test
    void recordsTheCommitMessageAndPublisherLabel() throws Exception {
        String runtime = newRuntime();
        var response = send(publishRequest("runtime=" + runtime + "&platform=android&commit=ABCDEF1234&by=ci-runner&message=" +
                java.net.URLEncoder.encode("Fix: नक्शा खुलता है", StandardCharsets.UTF_8), OtaTestExport.of("meta", "android").tar()));
        assertThat(response.getStatus()).isEqualTo(201);
        var row = releases.find(UUID.fromString(body(response).path("releases").get(0).path("id").asText())).orElseThrow();
        assertThat(row.gitCommit()).isEqualTo("abcdef1234");
        assertThat(row.createdBy()).isEqualTo("ci-runner");
        assertThat(row.message()).isEqualTo("Fix: नक्शा खुलता है");
    }

    @Test
    void concurrentPublishesAreSerialisedIntoOneActiveReleaseWithIncreasingTimes() throws Exception {
        String runtime = newRuntime();
        int publishers = 6;
        ExecutorService pool = Executors.newFixedThreadPool(publishers);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<MockHttpServletResponse>> futures = new ArrayList<>();
        for (int i = 0; i < publishers; i++) {
            byte[] tar = OtaTestExport.of("c" + i, "android").tar();
            futures.add(pool.submit(() -> {
                start.await();
                return send(publishRequest("runtime=" + runtime + "&platform=android", tar));
            }));
        }
        start.countDown();
        List<String> ids = new ArrayList<>();
        for (var future : futures) {
            MockHttpServletResponse response = future.get();
            assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
            ids.add(body(response).path("releases").get(0).path("id").asText());
        }
        pool.shutdown();

        var rows = releases.list(runtime, "android", "production-play", null, 50);
        assertThat(rows).hasSize(publishers);
        assertThat(rows.stream().filter(r -> r.status().equals("active"))).hasSize(1);
        assertThat(rows.stream().map(r -> r.createdAt()).distinct()).hasSize(publishers);
        var active = rows.stream().filter(r -> r.status().equals("active")).findFirst().orElseThrow();
        assertThat(active.createdAt()).isEqualTo(rows.stream().map(r -> r.createdAt()).max(java.util.Comparator.naturalOrder()).orElseThrow());
        assertThat(client().fetch(new Request(runtime)).manifest().path("id").asText()).isEqualTo(active.id().toString());
        assertThat(ids).doesNotHaveDuplicates();
        assertThat(stagedDirectories()).isZero();
    }

    @Test
    void listsReleasesWithFiltersAndWithoutContents() throws Exception {
        String runtime = newRuntime();
        publish(OtaTestExport.of("l1", "android", "ios"), runtime, "all", "preview", "one");
        publish(OtaTestExport.of("l2", "android"), runtime, "android", "preview", "two");

        JsonNode all = body(listReleases("runtime=" + runtime));
        assertThat(all.path("releases")).hasSize(3);
        assertThat(all.path("releases").get(0).path("message").asText()).isEqualTo("two");
        assertThat(all.path("releases").get(0).path("assetCount").asInt()).isEqualTo(3);
        assertThat(listReleases("runtime=" + runtime).getContentAsString()).doesNotContain("expoClient").doesNotContain("api.example")
                .doesNotContain("\"manifest\"").doesNotContain(TOKEN);
        assertThat(body(listReleases("runtime=" + runtime + "&platform=ios")).path("releases")).hasSize(1);
        assertThat(body(listReleases("runtime=" + runtime + "&status=superseded")).path("releases")).hasSize(1);
        assertThat(body(listReleases("runtime=" + runtime + "&limit=1")).path("releases")).hasSize(1);
        assertThat(body(listReleases("runtime=" + runtime + "&channel=production-play")).path("releases")).isEmpty();
        for (String bad : new String[]{"limit=0", "limit=201", "limit=x", "status=gone", "platform=windows", "channel=Bad", "runtime=a%20b"}) {
            assertThat(listReleases(bad).getStatus()).as(bad).isEqualTo(400);
        }
    }

    @Test
    void rollbackRequestsAreValidated() throws Exception {
        String runtime = newRuntime();
        String id = body(send(publishRequest("runtime=" + runtime + "&platform=android", OtaTestExport.of("rb", "android").tar()))).path("releases").get(0).path("id").asText();
        assertThat(rollback(UUID.randomUUID().toString(), null).getStatus()).isEqualTo(404);
        assertThat(rollback("not-a-uuid", null).getStatus()).isEqualTo(404);
        assertThat(rollback(id, "{\"mode\":\"sideways\"}").getStatus()).isEqualTo(400);
        assertThat(rollback(id, "{\"scope\":\"all\"}").getStatus()).isEqualTo(400);
        assertThat(rollback(id, "{\"surprise\":1}").getStatus()).isEqualTo(400);
        assertThat(rollback(id, "[1]").getStatus()).isEqualTo(400);
        assertThat(rollback(id, "{oops").getStatus()).isEqualTo(400);
        assertThat(releases.find(UUID.fromString(id)).orElseThrow().status()).isEqualTo("active");

        String rollbackId = body(rollback(id, "{\"mode\":\"embedded\"}")).path("created").get(0).path("id").asText();
        // A rollback directive itself cannot be rolled back; publish instead.
        assertThat(rollback(rollbackId, null).getStatus()).isEqualTo(409);
    }
}
