package app.irlaround.api.ota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.ota.OtaManifests.Negotiation;
import app.irlaround.api.ota.OtaModels.Release;
import app.irlaround.api.ota.OtaReleases.Snapshot;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.util.unit.DataSize;

/** Building blocks that need no database: container readers, key handling, configuration rules, authentication and negotiation. */
class OtaUnitTest {
    private static OtaProperties properties(String directory, String token, String keyPath, String key, String baseUrl) {
        return new OtaProperties(true, directory, token, keyPath, key, "main", baseUrl, "production-play", "irl-around", "previous", 20, 20,
                DataSize.ofMegabytes(30), DataSize.ofMegabytes(15), DataSize.ofMegabytes(100), DataSize.ofGigabytes(2), DataSize.ofGigabytes(2), 600, 1500);
    }

    private static String rsaPem(int bits) throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(bits);
        return OtaTestKeys.pem("PRIVATE KEY", generator.generateKeyPair().getPrivate().getEncoded());
    }

    // ---- tar ----

    private static byte[] block(String name, long size, char type, String prefix) {
        byte[] header = OtaTestExport.header(name, size, type);
        if (!prefix.isEmpty()) {
            System.arraycopy(prefix.getBytes(StandardCharsets.US_ASCII), 0, header, 345, prefix.length());
            java.util.Arrays.fill(header, 148, 156, (byte) ' ');
            long sum = 0;
            for (byte b : header) sum += b & 0xff;
            System.arraycopy((String.format("%06o", sum) + "\0 ").getBytes(StandardCharsets.US_ASCII), 0, header, 148, 8);
        }
        return header;
    }

    private static void entry(ByteArrayOutputStream out, byte[] header, byte[] data) {
        out.writeBytes(header);
        out.writeBytes(data);
        out.writeBytes(new byte[(512 - data.length % 512) % 512]);
    }

    private static List<String> names(UploadReader reader, boolean consume) throws IOException {
        List<String> names = new ArrayList<>();
        for (UploadReader.Entry e = reader.next(); e != null; e = reader.next()) {
            names.add(e.name() + (consume ? "=" + new String(e.body().readAllBytes(), StandardCharsets.UTF_8) : ""));
        }
        return names;
    }

    @Test
    void tarReaderHandlesPrefixesLongNamesPaxRecordsDirectoriesAndSkippedBodies() throws Exception {
        String longName = "very/long/" + "d".repeat(120) + "/file.bin";
        ByteArrayOutputStream tar = new ByteArrayOutputStream();
        entry(tar, block("dir/", 0, '5', ""), new byte[0]);
        entry(tar, block("empty.txt", 0, '0', ""), new byte[0]);
        entry(tar, block("exact.bin", 512, '0', ""), "e".repeat(512).getBytes());
        entry(tar, block("name.txt", 5, '0', "some/prefix"), "hello".getBytes());
        entry(tar, block("././@LongLink", longName.length() + 1, 'L', ""), (longName + "\0").getBytes());
        entry(tar, block("truncated-name", 3, '0', ""), "abc".getBytes());
        String record = " path=pax/" + "p".repeat(150) + "\n";
        byte[] paxData = (Integer.toString(record.length() + 3) + record).getBytes();
        entry(tar, block("PaxHeader", paxData.length, 'x', ""), paxData);
        entry(tar, block("ignored", 4, '0', ""), "pax!".getBytes());
        entry(tar, block("global", 3, 'g', ""), "x=1".getBytes());
        tar.writeBytes(new byte[1024]);

        List<String> all = names(new TarUploadReader(new ByteArrayInputStream(tar.toByteArray()), 1 << 20), true);
        assertThat(all).containsExactly("empty.txt=", "exact.bin=" + "e".repeat(512), "some/prefix/name.txt=hello", longName + "=abc",
                "pax/" + "p".repeat(150) + "=pax!");
        // Entries whose bodies are never read are skipped correctly.
        assertThat(names(new TarUploadReader(new ByteArrayInputStream(tar.toByteArray()), 1 << 20), false)).hasSize(5);
    }

    @Test
    void tarReaderRefusesCorruptHeadersLinksLargeEntriesAndTruncation() throws Exception {
        byte[] valid = OtaTestExport.tar(Map.of("a.txt", "hello".getBytes()));
        byte[] corrupt = valid.clone();
        corrupt[0] ^= 0x55;
        assertThatThrownBy(() -> names(new TarUploadReader(new ByteArrayInputStream(corrupt), 1000), true))
                .isInstanceOfSatisfying(OtaException.class, e -> assertThat(e.code()).isEqualTo("invalid_tar"));

        for (char type : new char[]{'1', '2', '3', '4', '6', '7'}) {
            byte[] link = new ByteArrayOutputStream() {{ writeBytes(OtaTestExport.header("l", 0, type)); writeBytes(new byte[1024]); }}.toByteArray();
            assertThatThrownBy(() -> names(new TarUploadReader(new ByteArrayInputStream(link), 1000), true))
                    .as("type " + type).isInstanceOfSatisfying(OtaException.class, e -> assertThat(e.code()).isEqualTo("unsupported_tar_entry"));
        }
        byte[] big = OtaTestExport.tar(Map.of("big.bin", new byte[2000]));
        assertThatThrownBy(() -> names(new TarUploadReader(new ByteArrayInputStream(big), 1000), true))
                .isInstanceOfSatisfying(OtaException.class, e -> assertThat(e.code()).isEqualTo("file_too_large"));
        byte[] cut = java.util.Arrays.copyOf(valid, 520);
        assertThatThrownBy(() -> names(new TarUploadReader(new ByteArrayInputStream(cut), 1000), true))
                .isInstanceOfSatisfying(OtaException.class, e -> assertThat(e.code()).isEqualTo("truncated_upload"));
    }

    @Test
    void theBoundedStreamStopsAnUploadThatIsLargerThanItClaimed() throws Exception {
        var bounded = new UploadReader.Bounded(new ByteArrayInputStream(new byte[100]), 99, "too big");
        assertThatThrownBy(() -> bounded.readAllBytes()).isInstanceOfSatisfying(OtaException.class, e -> {
            assertThat(e.status().value()).isEqualTo(413);
            assertThat(e.code()).isEqualTo("release_too_large");
        });
        assertThat(new UploadReader.Bounded(new ByteArrayInputStream(new byte[99]), 99, "x").readAllBytes()).hasSize(99);
    }

    // ---- multipart ----

    @Test
    void multipartReaderSplitsPartsAtBoundariesWithoutBufferingWholeBodies() throws Exception {
        String boundary = "xYz";
        byte[] big = new byte[200_000];
        new java.util.Random(7).nextBytes(big);
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.writeBytes("preamble text\r\n".getBytes());
        body.writeBytes(("--xYz\r\nContent-Disposition: form-data; name=\"a/b.bin\"; filename=\"q\"\r\n\r\n").getBytes());
        body.writeBytes(big);
        body.writeBytes(("\r\n--xYz\r\ncontent-disposition: form-data; name=\"quote\\\"d\"\r\nContent-Type: text/plain\r\n\r\nline1\r\n--xY\r\nline2\r\n--xYz--\r\nepilogue").getBytes());
        var reader = new MultipartUploadReader(new ByteArrayInputStream(body.toByteArray()), boundary, 1 << 20);
        var first = reader.next();
        assertThat(first.name()).isEqualTo("a/b.bin");
        assertThat(first.body().readAllBytes()).isEqualTo(big);
        var second = reader.next();
        assertThat(second.name()).isEqualTo("quote\"d");
        assertThat(new String(second.body().readAllBytes(), StandardCharsets.UTF_8)).isEqualTo("line1\r\n--xY\r\nline2");
        assertThat(reader.next()).isNull();

        // Unread parts are skipped.
        var skipping = new MultipartUploadReader(new ByteArrayInputStream(body.toByteArray()), boundary, 1 << 20);
        assertThat(skipping.next().name()).isEqualTo("a/b.bin");
        assertThat(skipping.next().name()).isEqualTo("quote\"d");
        assertThat(skipping.next()).isNull();
    }

    @Test
    void multipartReaderRefusesMalformedAndOversizedBodies() {
        for (String broken : new String[]{"--b\r\ncontent-disposition: form-data; name=\"a\"\r\n\r\nno closing boundary",
                "--b\r\ncontent-disposition: form-data; name=\"a\"\r\n", "--b\r\nContent-Type: text/plain\r\n\r\nno name\r\n--b--",
                "--b\r\ncontent-disposition: form-data; name=\"a\"\r\n" + "x: y\r\n".repeat(2000) + "\r\ndata\r\n--b--"}) {
            assertThatThrownBy(() -> {
                var reader = new MultipartUploadReader(new ByteArrayInputStream(broken.getBytes()), "b", 1 << 20);
                for (var e = reader.next(); e != null; e = reader.next()) e.body().readAllBytes();
            }).as(broken.substring(0, Math.min(40, broken.length()))).isInstanceOf(OtaException.class);
        }
        String large = "--b\r\ncontent-disposition: form-data; name=\"a\"\r\n\r\n" + "z".repeat(5000) + "\r\n--b--";
        assertThatThrownBy(() -> new MultipartUploadReader(new ByteArrayInputStream(large.getBytes()), "b", 1000).next().body().readAllBytes())
                .isInstanceOfSatisfying(OtaException.class, e -> assertThat(e.code()).isEqualTo("file_too_large"));
        assertThatThrownBy(() -> new MultipartUploadReader(new ByteArrayInputStream(new byte[0]), "", 10)).isInstanceOf(OtaException.class);
    }

    // ---- signing key and configuration ----

    @Test
    void signerProducesVerifiableSignaturesInTheExpoStructuredFieldFormat() throws Exception {
        OtaSigner signer = new OtaSigner(properties("x", "", OtaTestKeys.INSTANCE.privateKeyPem.toString(), "", ""), true);
        assertThat(signer.available()).isTrue();
        byte[] body = "{\"type\":\"noUpdateAvailable\"}".getBytes(StandardCharsets.UTF_8);
        String header = signer.header(body);
        assertThat(header).matches("sig=\"[A-Za-z0-9+/]{342}==\", keyid=\"main\", alg=\"rsa-v1_5-sha256\"");
        Signature verify = Signature.getInstance("SHA256withRSA");
        verify.initVerify(OtaTestKeys.INSTANCE.certificate.getPublicKey());
        verify.update(body);
        assertThat(verify.verify(Base64.getDecoder().decode(header.substring(5, 5 + 344)))).isTrue();
        assertThat(signer.publicKeySha256()).hasSize(64);
        assertThat(signer.header(body)).as("RSASSA-PKCS1-v1_5 is deterministic").isEqualTo(header);

        String inline = Files.readString(OtaTestKeys.INSTANCE.privateKeyPem).trim().replace("\n", "\\n");
        assertThat(new OtaSigner(properties("x", "", "", inline, ""), true).publicKeySha256()).isEqualTo(signer.publicKeySha256());
    }

    @Test
    void signerRejectsUnsafeOrMissingKeys(@TempDir Path dir) throws Exception {
        assertThatThrownBy(() -> new OtaSigner(properties("x", "", "", "", ""), true)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Production needs the OTA code-signing key");
        OtaSigner development = new OtaSigner(properties("x", "", "", "", ""), false);
        assertThat(development.available()).isFalse();
        assertThat(development.publicKeySha256()).isNull();
        assertThatThrownBy(() -> development.sign(new byte[1])).isInstanceOf(IllegalStateException.class);

        Path pkcs1 = dir.resolve("pkcs1.pem");
        Files.writeString(pkcs1, "-----BEGIN RSA PRIVATE KEY-----\nMIIB\n-----END RSA PRIVATE KEY-----\n");
        assertThatThrownBy(() -> new OtaSigner(properties("x", "", pkcs1.toString(), "", ""), false)).hasMessageContaining("PKCS#8");
        Path small = dir.resolve("small.pem");
        Files.writeString(small, rsaPem(1024));
        assertThatThrownBy(() -> new OtaSigner(properties("x", "", small.toString(), "", ""), false)).hasMessageContaining("2048");
        Path junk = dir.resolve("junk.pem");
        Files.writeString(junk, "-----BEGIN PRIVATE KEY-----\n!!!!\n-----END PRIVATE KEY-----\n");
        assertThatThrownBy(() -> new OtaSigner(properties("x", "", junk.toString(), "", ""), false)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new OtaSigner(properties("x", "", dir.resolve("missing.pem").toString(), "", ""), false))
                .hasMessageContaining("cannot be read").hasMessageNotContaining(dir.toString());
    }

    @Test
    void productionRefusesToStartWithoutKeyTokenOrHttpsBaseUrl() throws Exception {
        OtaSigner keyed = new OtaSigner(properties("x", "", OtaTestKeys.INSTANCE.privateKeyPem.toString(), "", ""), false);
        OtaSigner keyless = new OtaSigner(properties("x", "", "", "", ""), false);
        String token = "a".repeat(64);
        String disk = Path.of("x").toAbsolutePath().toString();
        OtaConfig.check(properties(disk, token, "", "", "https://api.example"), true, keyed);
        assertThatThrownBy(() -> OtaConfig.check(properties(disk, token, "", "", "https://api.example"), true, keyless))
                .hasMessageContaining("code-signing key");
        assertThatThrownBy(() -> OtaConfig.check(properties(disk, "", "", "", "https://api.example"), true, keyed)).hasMessageContaining("publish-token-sha256");
        assertThatThrownBy(() -> OtaConfig.check(properties(disk, token, "", "", "http://api.example"), true, keyed)).hasMessageContaining("https");
        assertThatThrownBy(() -> OtaConfig.check(properties(disk, token, "", "", ""), true, keyed)).hasMessageContaining("base-url");
        // A relative directory would put releases inside the container, where a redeploy loses them.
        assertThatThrownBy(() -> OtaConfig.check(properties("x", token, "", "", "https://api.example"), true, keyed)).hasMessageContaining("absolute path");
        assertThatThrownBy(() -> OtaConfig.check(properties("x", "not-hex", "", "", ""), false, keyless)).hasMessageContaining("64 hex");
        // Development needs none of them.
        OtaConfig.check(properties("x", "", "", "", ""), false, keyless);
        OtaProperties badMode = new OtaProperties(true, "x", "", "", "", "main", "", "production-play", "s", "sideways", 20, 20,
                DataSize.ofMegabytes(30), DataSize.ofMegabytes(15), DataSize.ofMegabytes(100), DataSize.ofGigabytes(2), DataSize.ofGigabytes(2), 600, 1500);
        assertThatThrownBy(() -> OtaConfig.check(badMode, false, keyless)).hasMessageContaining("rollback-mode");
    }

    @Test
    void theSecretsNeverAppearInToStringOutput() {
        OtaProperties p = properties("dir", "f".repeat(64), "/secret/path.pem", "PRIVATE-KEY-TEXT", "https://x");
        assertThat(p.toString()).doesNotContain("PRIVATE-KEY-TEXT").doesNotContain("f".repeat(64)).doesNotContain("/secret/path.pem");
    }

    @Test
    void publisherTokenIsCheckedInConstantTimeAgainstTheConfiguredHash() throws Exception {
        String token = "publisher-token-with-enough-entropy-0123456789";
        String hash = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        OtaAuth auth = new OtaAuth(properties("x", hash.toUpperCase(), "", "", ""));
        auth.require(request("Bearer " + token));
        for (String bad : new String[]{null, "", "Bearer", "Bearer ", "bearer " + token, "Bearer " + token + "x", "Bearer x" + token, "Token " + token,
                "Bearer " + "a".repeat(601)}) {
            assertThatThrownBy(() -> auth.require(request(bad))).as(String.valueOf(bad)).isInstanceOfSatisfying(OtaException.class,
                    e -> assertThat(e.status().value()).isEqualTo(401));
        }
        OtaAuth unconfigured = new OtaAuth(properties("x", "", "", "", ""));
        assertThat(unconfigured.configured()).isFalse();
        assertThatThrownBy(() -> unconfigured.require(request("Bearer " + token))).isInstanceOf(OtaException.class);
    }

    private static HttpServletRequest request(String authorization) {
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        Mockito.when(request.getHeader("Authorization")).thenReturn(authorization);
        return request;
    }

    // ---- small rules ----

    @Test
    void onlyCanonicalBase64UrlSha256StringsAreAssetHashes() {
        String good = OtaTestExport.sha256Base64Url("x".getBytes());
        assertThat(OtaHashes.isSha256Base64Url(good)).isTrue();
        assertThat(OtaHashes.toHex(good)).hasSize(64);
        String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        // The last of 43 characters carries only 4 bits; a tail with nonzero spare bits would name the same bytes twice, so it is refused.
        int index = alphabet.indexOf(good.charAt(42));
        assertThat(index % 4).isZero();
        String nonCanonical = good.substring(0, 42) + alphabet.charAt(index + 1);
        for (String bad : new String[]{null, "", good + "=", good.substring(1), good + "A", good.replace(good.charAt(5), '+'), "../" + good.substring(3),
                good.substring(0, 20) + "/" + good.substring(21), nonCanonical}) {
            assertThat(OtaHashes.isSha256Base64Url(bad)).as(String.valueOf(bad)).isFalse();
        }
    }

    @Test
    void uploadedNamesAreNormalisedToPlainRelativePaths() {
        assertThat(OtaPublisher.normalize("./metadata.json")).isEqualTo("metadata.json");
        assertThat(OtaPublisher.normalize("_expo/static/js/android/index-0a1b.hbc")).isEqualTo("_expo/static/js/android/index-0a1b.hbc");
        for (String bad : new String[]{"", "/", "/abs", "../x", "a/../b", "a/./b", "a//b", "a/", "a\\b", "a\0b", "sp ace", "ä", "a".repeat(301),
                "a/b/c/d/e/f/g/h/i/j/k/l/m", "%2e%2e/x", "a:b", "x" + "/y".repeat(12)}) {
            assertThatThrownBy(() -> OtaPublisher.normalize(bad)).as(bad.replace("\0", "NUL")).isInstanceOf(OtaException.class);
        }
    }

    @Test
    void acceptHeadersAreNegotiatedLikeAProactiveServer() {
        assertThat(Negotiation.of(null)).isEqualTo(new Negotiation(true, true, true));
        assertThat(Negotiation.of("multipart/mixed,application/expo+json,application/json")).isEqualTo(new Negotiation(true, true, true));
        assertThat(Negotiation.of("application/json;q=0.5")).isEqualTo(new Negotiation(false, false, true));
        assertThat(Negotiation.of("application/expo+json; q=1, multipart/mixed;q=0")).isEqualTo(new Negotiation(false, true, false));
        assertThat(Negotiation.of("*/*;q=0.1")).isEqualTo(new Negotiation(true, true, true));
        assertThat(Negotiation.of("text/html, image/*")).isEqualTo(new Negotiation(false, false, false));
        assertThat(Negotiation.of("multipart/*")).isEqualTo(new Negotiation(true, false, false));
        assertThat(Negotiation.of("application/json;q=abc")).isEqualTo(new Negotiation(false, false, false));
        assertThat(OtaManifests.parseIdList("\"" + "11111111-2222-3333-4444-555555555555" + "\", \"not-an-id\", \"AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE\""))
                .containsExactly("11111111-2222-3333-4444-555555555555", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
        assertThat(OtaManifests.parseIdList(null)).isEmpty();
        assertThat(OtaManifests.parseIdList("\"" + "x".repeat(5000) + "\"")).isEmpty();
    }

    @Test
    void validatesAndNormalisesPublishParameters(@TempDir Path dir) throws Exception {
        OtaPublisher publisher = new OtaPublisher(properties(dir.toString(), "", "", "", ""), new OtaStore(properties(dir.toString(), "", "", "", "")),
                Mockito.mock(OtaReleases.class));
        var params = publisher.validate("rt-1", "android", null, "  hello\n\tworld ", "ABCDEF0", null);
        assertThat(params.channel()).isEqualTo("production-play");
        assertThat(params.message()).isEqualTo("hello  world");
        assertThat(params.commit()).isEqualTo("abcdef0");
        assertThat(params.createdBy()).isEqualTo("cli");
        assertThat(publisher.validate("rt", "all", "", "   ", "", "  ").message()).isNull();
        assertThatThrownBy(() -> publisher.validate("rt", "tvos", null, null, null, null)).isInstanceOf(OtaException.class);
        assertThatThrownBy(() -> publisher.validate("rt", "ios", "UPPER", null, null, null)).isInstanceOf(OtaException.class);
    }

    @Test
    void refusesPublishesWhenDiskIsLowOrTheDirectoryIsAtItsQuota(@TempDir Path dir) throws Exception {
        OtaReleases releases = Mockito.mock(OtaReleases.class);
        Mockito.when(releases.assetBytes()).thenReturn(1_000L);
        OtaProperties lowDisk = new OtaProperties(true, dir.toString(), "", "", "", "main", "", "production-play", "s", "previous", 20, 20,
                DataSize.ofMegabytes(30), DataSize.ofMegabytes(15), DataSize.ofMegabytes(100), DataSize.ofTerabytes(1_000_000), DataSize.ofGigabytes(2), 600, 1500);
        assertThatThrownBy(() -> new OtaPublisher(lowDisk, new OtaStore(lowDisk), releases).checkQuota(1))
                .isInstanceOfSatisfying(OtaException.class, e -> {
                    assertThat(e.status().value()).isEqualTo(507);
                    assertThat(e.code()).isEqualTo("disk_low");
                });
        OtaProperties smallQuota = new OtaProperties(true, dir.toString(), "", "", "", "main", "", "production-play", "s", "previous", 20, 20,
                DataSize.ofMegabytes(30), DataSize.ofMegabytes(15), DataSize.ofMegabytes(100), DataSize.ofBytes(0), DataSize.ofBytes(1_500), 600, 1500);
        OtaPublisher publisher = new OtaPublisher(smallQuota, new OtaStore(smallQuota), releases);
        publisher.checkQuota(500);
        assertThatThrownBy(() -> publisher.checkQuota(501)).isInstanceOfSatisfying(OtaException.class, e -> {
            assertThat(e.status().value()).isEqualTo(507);
            assertThat(e.code()).isEqualTo("quota_exceeded");
        });
    }

    @Test
    void aClientThatExpectsASignatureGetsAnErrorWhenTheServerHasNoKey() throws Exception {
        OtaReleases releases = Mockito.mock(OtaReleases.class);
        Release release = new Release(UUID.randomUUID(), UUID.randomUUID(), "update", "rt", "android", "production-play", null, null,
                java.time.Instant.parse("2026-12-28T10:00:00.000Z"), "cli", OtaJson.MAPPER.readTree(
                "{\"runtimeVersion\":\"rt\",\"launchAsset\":{\"hash\":\"h\",\"key\":\"k\",\"contentType\":\"application/javascript\",\"fileExtension\":\".bundle\",\"url\":\"/v1/ota/assets/h\"},"
                        + "\"assets\":[],\"metadata\":{\"channel\":\"production-play\"},\"extra\":{}}"), "h", "active", 1, null, null);
        Mockito.when(releases.snapshot()).thenReturn(new Snapshot(System.currentTimeMillis(), Map.of(OtaReleases.targetKey("rt", "android", "production-play"), release)));
        OtaManifests manifests = new OtaManifests(releases, new OtaSigner(properties("x", "", "", "", ""), false));

        var asking = new OtaManifests.Query("android", "rt", "production-play", null, null, Set.of(), true, null, "https://x");
        assertThatThrownBy(() -> manifests.respond(asking)).isInstanceOfSatisfying(OtaException.class, e -> {
            assertThat(e.status().value()).isEqualTo(400);
            assertThat(e.code()).isEqualTo("signing_unavailable");
        });
        var notAsking = new OtaManifests.Query("android", "rt", "production-play", null, null, Set.of(), false, null, "https://x");
        var response = manifests.respond(notAsking);
        assertThat(response.status()).isEqualTo(200);
        assertThat(new String(response.body(), StandardCharsets.UTF_8)).contains("\"id\":\"" + release.id() + "\"").doesNotContain("expo-signature");
    }
}
