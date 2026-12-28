package app.irlaround.api.ota;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.UUID;
import app.irlaround.api.ota.OtaTestClient.Reply;
import app.irlaround.api.ota.OtaTestClient.Request;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

/** The Expo Updates v1 conformance checks, driven by a client written from the specification and the expo-updates source. */
class OtaProtocolTest extends OtaTestBase {
    private static String releaseId(JsonNode published, String platform) {
        for (JsonNode release : published.path("releases")) if (release.path("platform").asText().equals(platform)) return release.path("id").asText();
        throw new AssertionError("No " + platform + " release in " + published);
    }

    @Test
    void servesTheLatestReleaseAsASignedMultipartManifestWithVerifiableAssets() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.of("one", "android", "ios");
        JsonNode published = publish(export, runtime, "all", null, "first release");
        assertThat(published.path("releases")).hasSize(2);

        Reply reply = client().fetch(new Request(runtime));
        assertThat(reply.status()).isEqualTo(200);
        assertThat(reply.header("expo-protocol-version")).isEqualTo("1");
        assertThat(reply.header("expo-sfv-version")).isEqualTo("0");
        assertThat(reply.header("cache-control")).isEqualTo("private, max-age=0");
        assertThat(reply.header("expo-manifest-filters")).isEqualTo("channel=\"production-play\"");
        assertThat(reply.header("expo-server-defined-headers")).isNotBlank();
        assertThat(reply.raw().getContentType()).startsWith("multipart/mixed; boundary=");
        assertThat(reply.parts()).extracting(OtaTestClient.Part::name).containsExactly("manifest");

        OtaTestClient.Part part = reply.part("manifest");
        assertThat(part.header("content-type")).isEqualTo("application/json; charset=utf-8");
        JsonNode manifest = part.json();
        assertThat(manifest.path("id").asText()).isEqualTo(releaseId(published, "android"));
        assertThat(manifest.path("createdAt").asText()).matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z");
        Instant.parse(manifest.path("createdAt").asText());
        assertThat(manifest.path("runtimeVersion").asText()).isEqualTo(runtime);
        assertThat(manifest.path("metadata").path("channel").asText()).isEqualTo("production-play");
        assertThat(manifest.path("extra").path("expoClient").path("extra").path("apiUrl").asText()).isEqualTo("https://api.example");
        assertThat(manifest.path("extra").path("scopeKey").asText()).isEqualTo("irl-around");

        byte[] bundle = export.get(export.bundlePath("android"));
        JsonNode launch = manifest.path("launchAsset");
        assertThat(launch.path("hash").asText()).isEqualTo(OtaTestExport.sha256Base64Url(bundle));
        assertThat(launch.path("key").asText()).isEqualTo(OtaTestExport.md5(bundle));
        assertThat(launch.path("contentType").asText()).isEqualTo("application/javascript");
        assertThat(launch.path("url").asText()).startsWith(BASE + "/v1/ota/assets/");
        assertThat(manifest.path("assets")).hasSize(2);
        assertThat(manifest.path("assets").get(0).path("fileExtension").asText()).isEqualTo(".png");
        assertThat(manifest.path("assets").get(0).path("contentType").asText()).isEqualTo("image/png");
        assertThat(manifest.path("assets").get(1).path("fileExtension").asText()).isEqualTo(".ttf");
        assertThat(manifest.path("assets").get(1).path("contentType").asText()).isEqualTo("font/ttf");

        OtaTestClient.verifySignature(part, OtaTestKeys.INSTANCE.certificate, "main");

        for (JsonNode asset : java.util.stream.Stream.concat(java.util.stream.Stream.of(launch),
                java.util.stream.StreamSupport.stream(manifest.path("assets").spliterator(), false)).toList()) {
            MockHttpServletResponse download = client().download(asset);
            assertThat(download.getStatus()).isEqualTo(200);
            assertThat(download.getHeader("Cache-Control")).isEqualTo("public, max-age=31536000, immutable");
            assertThat(download.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
            assertThat(download.getHeader("Content-Length")).isEqualTo(Integer.toString(download.getContentAsByteArray().length));
            assertThat(download.getContentType()).isEqualTo(asset.path("contentType").asText());
            assertThat(download.getHeader("Accept-Ranges")).isEqualTo("none");
        }
        assertThat(OtaTestExport.md5(client().download(launch).getContentAsByteArray())).isEqualTo(launch.path("key").asText());
    }

    @Test
    void doesNotSignWhenTheClientDoesNotExpectASignature() throws Exception {
        String runtime = newRuntime();
        publish(OtaTestExport.of("unsigned", "android"), runtime, "android", null, null);
        Reply reply = client().fetch(new Request(runtime).unsigned());
        assertThat(reply.status()).isEqualTo(200);
        assertThat(reply.part("manifest").header("expo-signature")).isNull();
        assertThat(reply.raw().getHeader("expo-signature")).isNull();
    }

    @Test
    void answersNoUpdateAvailableWhenTheClientAlreadyRunsTheLatestAndSignsTheDirective() throws Exception {
        String runtime = newRuntime();
        JsonNode published = publish(OtaTestExport.of("same", "android"), runtime, "android", null, null);
        String id = releaseId(published, "android");

        Reply reply = client().fetch(new Request(runtime).current(id));
        assertThat(reply.status()).isEqualTo(200);
        assertThat(reply.directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(reply.part("manifest")).isNull();
        assertThat(reply.header("expo-protocol-version")).isEqualTo("1");
        assertThat(reply.header("expo-manifest-filters")).isEqualTo("channel=\"production-play\"");
        OtaTestClient.verifySignature(reply.part("directive"), OtaTestKeys.INSTANCE.certificate, "main");

        Reply unsigned = client().fetch(new Request(runtime).current(id.toUpperCase()).unsigned());
        assertThat(unsigned.directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(unsigned.part("directive").header("expo-signature")).isNull();
    }

    @Test
    void aClientOnAnotherUpdateGetsTheNewestOneAndNewerPublishesReplaceOlderOnes() throws Exception {
        String runtime = newRuntime();
        String first = releaseId(publish(OtaTestExport.of("a", "android"), runtime, "android", null, null), "android");
        String second = releaseId(publish(OtaTestExport.of("b", "android"), runtime, "android", null, null), "android");

        Reply reply = client().fetch(new Request(runtime).current(first));
        assertThat(reply.manifest().path("id").asText()).isEqualTo(second);
        Reply latest = client().fetch(new Request(runtime).current(second));
        assertThat(latest.directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(Instant.parse(reply.manifest().path("createdAt").asText())).isAfter(Instant.parse(
                releases.find(UUID.fromString(first)).orElseThrow().createdAt().toString()));
        assertThat(listReleases("runtime=" + runtime + "&status=active").getContentAsString()).contains(second).doesNotContain(first);
    }

    @Test
    void aRuntimeVersionWithoutAReleaseGetsNoUpdate() throws Exception {
        String runtime = newRuntime();
        publish(OtaTestExport.of("rt", "android"), runtime, "android", null, null);
        Reply reply = client().fetch(new Request(runtime + "-other"));
        assertThat(reply.status()).isEqualTo(200);
        assertThat(reply.directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(reply.part("manifest")).isNull();
    }

    @Test
    void platformAndChannelSelectTheRelease() throws Exception {
        String runtime = newRuntime();
        JsonNode published = publish(OtaTestExport.of("pc", "android"), runtime, "android", "preview", null);
        String id = releaseId(published, "android");

        assertThat(client().fetch(new Request(runtime).channel("preview")).manifest().path("id").asText()).isEqualTo(id);
        assertThat(client().fetch(new Request(runtime).channel("preview")).header("expo-manifest-filters")).isEqualTo("channel=\"preview\"");
        assertThat(client().fetch(new Request(runtime)).directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(client().fetch(new Request(runtime).channel("preview").platform("ios")).directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(client().fetch(new Request(runtime).channel(null)).directiveType()).isEqualTo("noUpdateAvailable");
    }

    @Test
    void theDefaultChannelIsProductionPlayWhenTheHeaderIsAbsent() throws Exception {
        String runtime = newRuntime();
        String id = releaseId(publish(OtaTestExport.of("dc", "android"), runtime, "android", null, null), "android");
        assertThat(client().fetch(new Request(runtime).channel(null)).manifest().path("id").asText()).isEqualTo(id);
    }

    @Test
    void doesNotReserveAnUpdateThatFailedToLaunchOnTheDevice() throws Exception {
        String runtime = newRuntime();
        String id = releaseId(publish(OtaTestExport.of("bad", "android"), runtime, "android", null, null), "android");
        Reply reply = client().fetch(new Request(runtime).failed("\"" + id + "\", \"" + UUID.randomUUID() + "\""));
        assertThat(reply.directiveType()).isEqualTo("noUpdateAvailable");
    }

    @Test
    void negotiatesTheRepresentationFromTheAcceptHeader() throws Exception {
        String runtime = newRuntime();
        String id = releaseId(publish(OtaTestExport.of("neg", "android"), runtime, "android", null, null), "android");

        Reply expoJson = client().fetch(new Request(runtime).accept("application/expo+json"));
        assertThat(expoJson.raw().getContentType()).startsWith("application/expo+json");
        assertThat(expoJson.manifest().path("id").asText()).isEqualTo(id);
        OtaTestClient.verifySignature(expoJson.part("manifest"), OtaTestKeys.INSTANCE.certificate, "main");

        Reply plainJson = client().fetch(new Request(runtime).accept("application/json;q=0.9, text/html;q=0.1"));
        assertThat(plainJson.raw().getContentType()).startsWith("application/json");

        Reply any = client().fetch(new Request(runtime).accept(null));
        assertThat(any.raw().getContentType()).startsWith("multipart/mixed");

        assertThat(client().fetch(new Request(runtime).accept("text/html")).status()).isEqualTo(406);
        assertThat(client().fetch(new Request(runtime).accept("multipart/mixed;q=0")).status()).isEqualTo(406);
        // A directive cannot be sent as a plain JSON manifest.
        assertThat(client().fetch(new Request(runtime).current(id).accept("application/expo+json")).status()).isEqualTo(406);
    }

    @Test
    void rejectsMalformedRequestsWithJsonErrors() throws Exception {
        String runtime = newRuntime();
        assertError(client().fetch(new Request(runtime).protocol(null)), 400, "missing_protocol");
        assertError(client().fetch(new Request(runtime).protocol("0")), 406, "not_acceptable");
        assertError(client().fetch(new Request(runtime).protocol("2")), 406, "not_acceptable");
        assertError(client().fetch(new Request(runtime).platform("windows")), 400, "invalid_platform");
        assertError(client().fetch(new Request(runtime).platform(null)), 400, "invalid_platform");
        assertError(client().fetch(new Request(null)), 400, "invalid_runtime");
        assertError(client().fetch(new Request("has space")), 400, "invalid_runtime");
        assertError(client().fetch(new Request("x".repeat(129))), 400, "invalid_runtime");
        assertError(client().fetch(new Request(runtime).channel("Production")), 400, "invalid_channel");
        assertError(client().fetch(new Request(runtime).channel("a".repeat(65))), 400, "invalid_channel");
    }

    private static void assertError(Reply reply, int status, String code) throws Exception {
        assertThat(reply.status()).isEqualTo(status);
        assertThat(new com.fasterxml.jackson.databind.ObjectMapper().readTree(reply.body()).path("error").path("code").asText()).isEqualTo(code);
        assertThat(reply.header("Cache-Control")).isEqualTo("no-store");
    }

    @Test
    void rollingBackToTheEmbeddedUpdateServesASignedDirectiveNewerThanTheRolledBackRelease() throws Exception {
        String runtime = newRuntime();
        JsonNode published = publish(OtaTestExport.of("emb", "android"), runtime, "android", null, null);
        String id = releaseId(published, "android");
        Instant createdAt = Instant.parse(published.path("releases").get(0).path("createdAt").asText());

        MockHttpServletResponse response = rollback(id, "{\"mode\":\"embedded\"}");
        assertThat(response.getStatus()).isEqualTo(200);
        JsonNode result = body(response);
        assertThat(result.path("created").get(0).path("kind").asText()).isEqualTo("rollback");
        assertThat(result.path("rolledBack").get(0).path("status").asText()).isEqualTo("rolled_back");

        String embedded = UUID.randomUUID().toString();
        Reply reply = client().fetch(new Request(runtime).current(id).embedded(embedded));
        assertThat(reply.directiveType()).isEqualTo("rollBackToEmbedded");
        assertThat(reply.part("manifest")).isNull();
        Instant commitTime = Instant.parse(reply.directive().path("parameters").path("commitTime").asText());
        assertThat(commitTime).isAfter(createdAt);
        OtaTestClient.verifySignature(reply.part("directive"), OtaTestKeys.INSTANCE.certificate, "main");

        // A device that already runs the embedded update has nothing to do.
        assertThat(client().fetch(new Request(runtime).current(embedded).embedded(embedded)).directiveType()).isEqualTo("noUpdateAvailable");

        // A release published after the rollback is served again and is newer than the directive.
        String next = releaseId(publish(OtaTestExport.of("emb2", "android"), runtime, "android", null, null), "android");
        Reply after = client().fetch(new Request(runtime).current(embedded).embedded(embedded));
        assertThat(after.manifest().path("id").asText()).isEqualTo(next);
        assertThat(Instant.parse(after.manifest().path("createdAt").asText())).isAfter(commitTime);
    }

    @Test
    void rollingBackToThePreviousReleaseRepublishesItAsANewerRelease() throws Exception {
        String runtime = newRuntime();
        OtaTestExport good = OtaTestExport.of("good", "android");
        String first = releaseId(publish(good, runtime, "android", null, "good"), "android");
        JsonNode secondPublished = publish(OtaTestExport.of("broken", "android"), runtime, "android", null, "broken");
        String second = releaseId(secondPublished, "android");
        Instant secondCreated = Instant.parse(secondPublished.path("releases").get(0).path("createdAt").asText());

        JsonNode result = body(rollback(second, null));
        assertThat(result.path("mode").asText()).isEqualTo("previous");
        assertThat(result.path("fellBackToEmbedded").asBoolean()).isFalse();
        String republished = result.path("created").get(0).path("id").asText();
        assertThat(result.path("created").get(0).path("sourceReleaseId").asText()).isEqualTo(first);

        Reply reply = client().fetch(new Request(runtime).current(second));
        JsonNode manifest = reply.manifest();
        assertThat(manifest.path("id").asText()).isEqualTo(republished).isNotEqualTo(first);
        assertThat(manifest.path("launchAsset").path("hash").asText())
                .isEqualTo(OtaTestExport.sha256Base64Url(good.get(good.bundlePath("android"))));
        assertThat(Instant.parse(manifest.path("createdAt").asText())).isAfter(secondCreated);
        OtaTestClient.verifySignature(reply.part("manifest"), OtaTestKeys.INSTANCE.certificate, "main");
        assertThat(client().download(manifest.path("launchAsset")).getStatus()).isEqualTo(200);

        assertThat(releases.find(UUID.fromString(second)).orElseThrow().status()).isEqualTo("rolled_back");
        assertThat(releases.find(UUID.fromString(first)).orElseThrow().status()).isEqualTo("superseded");
        assertThat(rollback(second, null).getStatus()).isEqualTo(409);
    }

    @Test
    void rollingBackTheOnlyReleaseFallsBackToTheEmbeddedUpdate() throws Exception {
        String runtime = newRuntime();
        String id = releaseId(publish(OtaTestExport.of("solo", "android"), runtime, "android", null, null), "android");
        JsonNode result = body(rollback(id, "{\"mode\":\"previous\"}"));
        assertThat(result.path("fellBackToEmbedded").asBoolean()).isTrue();
        assertThat(client().fetch(new Request(runtime).current(id)).directiveType()).isEqualTo("rollBackToEmbedded");
    }

    @Test
    void rollingBackAGroupCoversBothPlatformsAndAnOlderReleaseIsOnlyMarked() throws Exception {
        String runtime = newRuntime();
        JsonNode first = publish(OtaTestExport.of("g1", "android", "ios"), runtime, "all", null, null);
        JsonNode second = publish(OtaTestExport.of("g2", "android", "ios"), runtime, "all", null, null);

        // Marking the superseded release changes nothing that is served.
        MockHttpServletResponse older = rollback(releaseId(first, "android"), "{\"scope\":\"release\"}");
        assertThat(older.getStatus()).isEqualTo(200);
        assertThat(body(older).path("created")).isEmpty();
        assertThat(client().fetch(new Request(runtime)).manifest().path("id").asText()).isEqualTo(releaseId(second, "android"));

        // Rolling back the served group: android has no usable earlier release (it was marked rolled back), ios republishes its first release.
        JsonNode result = body(rollback(releaseId(second, "ios"), null));
        assertThat(result.path("rolledBack")).hasSize(2);
        assertThat(result.path("created")).hasSize(2);
        assertThat(result.path("fellBackToEmbedded").asBoolean()).isTrue();
        assertThat(client().fetch(new Request(runtime)).directiveType()).isEqualTo("rollBackToEmbedded");
        Reply ios = client().fetch(new Request(runtime).platform("ios"));
        assertThat(ios.manifest().path("launchAsset").path("hash").asText()).isEqualTo(releases.find(UUID.fromString(releaseId(first, "ios")))
                .orElseThrow().launchAssetHash());
    }

    @Test
    void theManifestComesFromAMemoryCacheUntilAWriteInvalidatesIt() throws Exception {
        String runtime = newRuntime();
        String id = releaseId(publish(OtaTestExport.of("cache", "android"), runtime, "android", null, null), "android");
        assertThat(client().fetch(new Request(runtime)).manifest().path("id").asText()).isEqualTo(id);

        // Changing the row behind the cache's back is invisible until the cache is dropped, which is what every publish and rollback does.
        db.update("UPDATE irl.ota_releases SET status = 'rolled_back' WHERE id = :id", app.irlaround.api.common.Db.p("id", UUID.fromString(id)));
        assertThat(client().fetch(new Request(runtime)).manifest().path("id").asText()).isEqualTo(id);
        releases.invalidate();
        assertThat(client().fetch(new Request(runtime)).directiveType()).isEqualTo("noUpdateAvailable");
    }

    @Test
    void answersManifestRequestsFastFromTheCache() throws Exception {
        String runtime = newRuntime();
        publish(OtaTestExport.of("speed", "android"), runtime, "android", null, null);
        OtaTestClient client = client();
        for (int i = 0; i < 50; i++) client.fetch(new Request(runtime));
        long start = System.nanoTime();
        int rounds = 200;
        for (int i = 0; i < rounds; i++) assertThat(client.fetch(new Request(runtime)).status()).isEqualTo(200);
        double averageMillis = (System.nanoTime() - start) / 1e6 / rounds;
        assertThat(averageMillis).as("average milliseconds per manifest request").isLessThan(20.0);
    }

    @Test
    void assetsAreOnlyReachableByTheirHash() throws Exception {
        String runtime = newRuntime();
        JsonNode manifest = null;
        publish(OtaTestExport.of("assets", "android"), runtime, "android", null, null);
        manifest = client().fetch(new Request(runtime)).manifest();
        String hash = manifest.path("launchAsset").path("hash").asText();

        var found = send(rawGet("/v1/ota/assets/" + hash));
        assertThat(found.getStatus()).isEqualTo(200);
        var cached = send(rawGet("/v1/ota/assets/" + hash).header("If-None-Match", "\"" + hash + "\""));
        assertThat(cached.getStatus()).isEqualTo(304);
        for (String bad : new String[]{"short", hash.substring(1), hash + "A", "A".repeat(43), "..", "%2e%2e", hash.toUpperCase().replace('-', '_'),
                "..%2F..%2Fetc%2Fpasswd", "....//....//etc//passwd"}) {
            assertThat(send(rawGet("/v1/ota/assets/" + bad)).getStatus())
                    .as("asset path " + bad).isIn(400, 404);
        }
        // Well-formed but unknown hash.
        assertThat(send(rawGet("/v1/ota/assets/" + OtaTestExport.sha256Base64Url("nothing".getBytes())))
                .getStatus()).isEqualTo(404);
    }

    @Test
    void healthReportsSigningAndStorageWithoutSecrets() throws Exception {
        var response = send(rawGet("/v1/ota/health"));
        assertThat(response.getStatus()).isEqualTo(200);
        JsonNode health = body(response);
        assertThat(health.path("status").asText()).isEqualTo("ok");
        assertThat(health.path("signing").asBoolean()).isTrue();
        assertThat(health.path("keyId").asText()).isEqualTo("main");
        assertThat(health.path("publicKeySha256").asText()).isEqualTo(signer.publicKeySha256()).hasSize(64);
        assertThat(response.getContentAsString()).doesNotContain(TOKEN).doesNotContain("PRIVATE");
    }
}
