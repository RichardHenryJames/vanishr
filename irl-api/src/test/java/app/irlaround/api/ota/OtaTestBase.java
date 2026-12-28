package app.irlaround.api.ota;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.UUID;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Integration base for the update server: real application, real security chains and PostgreSQL, a real RSA key and certificate, a publisher
 * token, and a fresh runtime version per test so tests do not see each other's releases.
 */
abstract class OtaTestBase extends IrlIntegrationTest {
    static final String TOKEN = "test-publisher-token-0123456789abcdef0123456789abcdef";
    static final String BASE = "https://ota.test";
    static final Path DIRECTORY;

    static {
        try {
            DIRECTORY = Files.createTempDirectory("irl-ota-test-files");
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void ota(DynamicPropertyRegistry registry) {
        registry.add("irl.ota.directory", DIRECTORY::toString);
        registry.add("irl.ota.publish-token-sha256", () -> sha256Hex(TOKEN));
        registry.add("irl.ota.signing-key-path", () -> OtaTestKeys.INSTANCE.privateKeyPem.toString());
        registry.add("irl.ota.base-url", () -> BASE);
    }

    @Autowired protected OtaReleases releases;
    @Autowired protected OtaStore store;
    @Autowired protected OtaSigner signer;

    /** Requests with the path and query exactly as written (MockMvc would otherwise encode a percent sign a second time). */
    protected static MockHttpServletRequestBuilder rawPost(String pathAndQuery) {
        return org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(java.net.URI.create(pathAndQuery));
    }

    protected static MockHttpServletRequestBuilder rawGet(String pathAndQuery) {
        return org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(java.net.URI.create(pathAndQuery));
    }

    protected OtaTestClient client() {
        return new OtaTestClient(mvc, BASE);
    }

    protected static String newRuntime() {
        return "rt-" + UUID.randomUUID().toString().substring(0, 12);
    }

    protected static String sha256Hex(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    protected MockHttpServletRequestBuilder publishRequest(String query, byte[] tar) {
        return rawPost("/v1/ota/publish?" + query).header("Authorization", "Bearer " + TOKEN).contentType("application/x-tar").content(tar);
    }

    protected MockHttpServletResponse send(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request).andReturn().getResponse();
    }

    protected JsonNode body(MockHttpServletResponse response) throws Exception {
        return json.readTree(response.getContentAsString());
    }

    /** Publishes an export for the runtime and returns the response body; the test fails if the server did not answer 201. */
    protected JsonNode publish(OtaTestExport export, String runtime, String platform, String channel, String message) throws Exception {
        String query = "runtime=" + runtime + "&platform=" + platform + (channel == null ? "" : "&channel=" + channel)
                + (message == null ? "" : "&message=" + java.net.URLEncoder.encode(message, StandardCharsets.UTF_8));
        MockHttpServletResponse response = send(publishRequest(query, export.tar()));
        if (response.getStatus() != 201) throw new AssertionError("Publish answered " + response.getStatus() + ": " + response.getContentAsString());
        return body(response);
    }

    protected MockHttpServletResponse rollback(String releaseId, String jsonBody) throws Exception {
        var request = rawPost("/v1/ota/releases/" + releaseId + "/rollback").header("Authorization", "Bearer " + TOKEN);
        if (jsonBody != null) request.contentType("application/json").content(jsonBody);
        return send(request);
    }

    protected MockHttpServletResponse listReleases(String query) throws Exception {
        return send(rawGet("/v1/ota/releases" + (query == null ? "" : "?" + query)).header("Authorization", "Bearer " + TOKEN));
    }
}
