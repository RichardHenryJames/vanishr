package app.vanishr.relay;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The relay with the IRL Around platform switched on through its real profile file (application-irl.yml): it boots against PostGIS and
 * Redis, answers /v1, and the legacy chat routes keep their exact behaviour (TLS required, DEVICE authority, {"error":"code"} bodies).
 */
@SpringBootTest(properties = {"server.ssl.enabled=false", "TLS_KEYSTORE_PASSWORD=test-only", "DATABASE_PASSWORD=hosting-test-password", "REDIS_PASSWORD=",
        "spring.data.redis.ssl.enabled=false", "IRL_PRODUCTION=false", "IRL_MAIL_PROVIDER=console", "IRL_JWT_SECRET=hosting-test-secret-hosting-test-secret",
        "IRL_CORS_ORIGINS=https://irl.example", "IRL_DEMO_DATA=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles({"test", "irl"}) // "test" only relaxes the relay's verified-TLS DeploymentGuard, as in RelayIntegrationTest
class IrlHostingTest {
    private static final String DATABASE = HostingContainers.newDatabase("hosted");
    private static final Path MEDIA;

    static {
        try {
            MEDIA = Files.createTempDirectory("irl-hosting-media");
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void infrastructure(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", () -> DATABASE);
        properties.add("spring.datasource.username", HostingContainers.POSTGIS::getUsername);
        properties.add("spring.datasource.password", HostingContainers.POSTGIS::getPassword);
        properties.add("spring.data.redis.host", HostingContainers.REDIS::getHost);
        properties.add("spring.data.redis.port", () -> HostingContainers.REDIS.getMappedPort(6379));
        properties.add("IRL_MEDIA_DIR", MEDIA::toString);
    }

    @Autowired MockMvc http;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired ApplicationContext context;

    private JsonNode body(MvcResult result) throws Exception {
        String text = result.getResponse().getContentAsString();
        return text.isBlank() ? json.nullNode() : json.readTree(text);
    }

    private MvcResult send(MockHttpServletRequestBuilder request, Object content, boolean tls) throws Exception {
        if (tls) request.secure(true);
        if (content != null) request.contentType("application/json").content(content instanceof String s ? s : json.writeValueAsString(content));
        return http.perform(request).andReturn();
    }

    // ------------------------------------------------------------------ the platform is up

    @Test
    void theV1ApiAnswersNextToTheRelay() throws Exception {
        MvcResult cities = send(get("/v1/cities"), null, false);
        assertEquals(200, cities.getResponse().getStatus());
        long live = 0;
        for (JsonNode city : body(cities)) if (city.get("status").asText().equals("live")) live++;
        assertTrue(live >= 8, "the eight metros are live: " + live);
        assertEquals(200, send(get("/v1/meta"), null, false).getResponse().getStatus());
        assertEquals(401, send(get("/v1/me"), null, false).getResponse().getStatus());
        assertEquals("unauthorized", body(send(get("/v1/me"), null, false)).at("/error/code").asText());
    }

    @Test
    void aPersonCanSignInToThePlatformThroughTheRelayHost() throws Exception {
        String email = "hosting" + System.nanoTime() + "@test.invalid";
        assertEquals(204, send(post("/v1/auth/email/start"), Map.of("email", email), false).getResponse().getStatus());
        MvcResult mailed = send(get("/v1/dev/last-email-code").param("email", email), null, false);
        assertEquals(200, mailed.getResponse().getStatus());
        String code = body(mailed).get("code").asText();
        MvcResult verified = send(post("/v1/auth/email/verify"), Map.of("email", email, "code", code, "adultConfirmed", true), false);
        assertEquals(200, verified.getResponse().getStatus(), verified.getResponse().getContentAsString());
        JsonNode auth = body(verified);
        assertTrue(auth.get("isNewUser").asBoolean());
        MvcResult me = send(get("/v1/me").header("Authorization", "Bearer " + auth.get("accessToken").asText()), null, false);
        assertEquals(200, me.getResponse().getStatus());
        assertEquals(email, body(me).get("email").asText());
    }

    @Test
    void thePlatformKeepsToItsOwnSchemaAndMigrationHistory() {
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'irl' AND table_name = 'users'", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'irl' AND table_name = 'flyway_schema_history'", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'accounts'", Integer.class),
                "the legacy tables are where they always were");
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'flyway_schema_history'", Integer.class));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'", Integer.class));
        assertTrue(jdbc.queryForObject("SELECT max(version::int) FROM irl.flyway_schema_history", Integer.class) >= 1005);
    }

    @Test
    void bothAuthServicesLiveInTheSameContextUnderDifferentNames() {
        assertNotNull(context.getBean(AuthService.class));
        assertNotNull(context.getBean(app.irlaround.api.auth.AuthService.class));
        assertEquals(app.irlaround.api.IrlProperties.class, context.getBean(app.irlaround.api.IrlProperties.class).getClass());
    }

    // ------------------------------------------------------------------ the legacy relay is untouched

    @Test
    void legacyErrorsKeepTheirShape() throws Exception {
        MvcResult unknown = send(post("/auth/login"), Map.of("handle", "nobody_here", "password", "a-long-enough-password"), true);
        assertEquals(401, unknown.getResponse().getStatus());
        assertEquals("{\"error\":\"authentication_failed\"}", unknown.getResponse().getContentAsString());
        MvcResult malformed = send(post("/auth/login"), "{}", true);
        assertEquals(400, malformed.getResponse().getStatus());
        assertEquals("{\"error\":\"invalid_request\"}", malformed.getResponse().getContentAsString());
        MvcResult notJson = send(post("/auth/login"), "this is not json", true);
        assertEquals("{\"error\":\"invalid_request\"}", notJson.getResponse().getContentAsString());

        MvcResult platform = send(post("/v1/auth/email/start"), "{}", false);
        assertEquals(400, platform.getResponse().getStatus());
        assertEquals("validation_failed", body(platform).at("/error/code").asText(), "/v1 errors have their own documented shape");
    }

    @Test
    void legacyRoutesStillRequireTlsAndADeviceToken() throws Exception {
        MvcResult plain = send(get("/health"), null, false);
        assertEquals(426, plain.getResponse().getStatus());
        assertEquals("{\"error\":\"tls_required\"}", plain.getResponse().getContentAsString());
        MvcResult health = send(get("/health"), null, true);
        assertEquals(200, health.getResponse().getStatus());
        assertEquals("{\"status\":\"up\"}", health.getResponse().getContentAsString());

        MvcResult anonymous = send(get("/account/devices"), null, true);
        assertEquals(401, anonymous.getResponse().getStatus());
        assertEquals("{\"error\":\"authentication_required\"}", anonymous.getResponse().getContentAsString());
        assertEquals(426, send(get("/account/devices"), null, false).getResponse().getStatus());

        String handle = "hosting_" + (System.nanoTime() % 1_000_000_000L);
        MvcResult registered = send(post("/auth/register"), Map.of("handle", handle, "password", "a-long-enough-password"), true);
        assertEquals(201, registered.getResponse().getStatus(), registered.getResponse().getContentAsString());
        String legacyToken = body(registered).get("accessToken").asText();
        MvcResult enrolOnly = send(get("/account/devices").header("Authorization", "Bearer " + legacyToken), null, true);
        assertEquals(403, enrolOnly.getResponse().getStatus(), "an account token without a device is not enough for DEVICE routes");
        assertEquals("{\"error\":\"forbidden\"}", enrolOnly.getResponse().getContentAsString());
    }

    @Test
    void tokensOfOneSystemAreUselessToTheOther() throws Exception {
        String handle = "crossover_" + (System.nanoTime() % 1_000_000_000L);
        String legacyToken = body(send(post("/auth/register"), Map.of("handle", handle, "password", "a-long-enough-password"), true)).get("accessToken").asText();
        MvcResult asPlatformUser = send(get("/v1/me").header("Authorization", "Bearer " + legacyToken), null, false);
        assertEquals(401, asPlatformUser.getResponse().getStatus());
        assertEquals("unauthorized", body(asPlatformUser).at("/error/code").asText());

        String email = "cross" + System.nanoTime() + "@test.invalid";
        send(post("/v1/auth/email/start"), Map.of("email", email), false);
        String code = body(send(get("/v1/dev/last-email-code").param("email", email), null, false)).get("code").asText();
        String platformToken = body(send(post("/v1/auth/email/verify"), Map.of("email", email, "code", code, "adultConfirmed", true), false)).get("accessToken").asText();
        MvcResult asLegacyUser = send(get("/account/devices").header("Authorization", "Bearer " + platformToken), null, true);
        assertEquals(401, asLegacyUser.getResponse().getStatus());
        assertEquals("{\"error\":\"authentication_required\"}", asLegacyUser.getResponse().getContentAsString());
    }

    @Test
    void corsAppliesToThePlatformOnly() throws Exception {
        MvcResult platform = http.perform(options("/v1/cities").header("Origin", "https://irl.example").header("Access-Control-Request-Method", "GET")).andReturn();
        assertEquals("https://irl.example", platform.getResponse().getHeader("Access-Control-Allow-Origin"));
        MvcResult legacy = http.perform(options("/health").secure(true).header("Origin", "https://irl.example").header("Access-Control-Request-Method", "GET")).andReturn();
        assertNull(legacy.getResponse().getHeader("Access-Control-Allow-Origin"), "the chat relay never grew a CORS policy");
    }

    // ------------------------------------------------------------------ production guard on the real application

    @Test
    void anUnsafeProductionConfigurationStopsTheRelayBeforeItTouchesAnything() {
        var application = new org.springframework.boot.builder.SpringApplicationBuilder(RelayApplication.class)
                .web(org.springframework.boot.WebApplicationType.NONE).profiles("irl")
                .properties("IRL_PRODUCTION=true", "IRL_MAIL_PROVIDER=console", "IRL_JWT_SECRET=tiny-unique-marker", "IRL_DEMO_DATA=true", "IRL_MEDIA_DIR=" + MEDIA,
                        "DATABASE_URL=jdbc:postgresql://127.0.0.1:1/never", "DATABASE_PASSWORD=x", "REDIS_PASSWORD=", "TLS_KEYSTORE_PASSWORD=x", "server.ssl.enabled=false");
        RuntimeException failure = assertThrows(RuntimeException.class, application::run);
        StringBuilder messages = new StringBuilder();
        for (Throwable t = failure; t != null; t = t.getCause()) messages.append(t.getMessage()).append(" | ");
        assertTrue(messages.toString().contains("refuses to start in production"), messages.toString());
        assertTrue(messages.toString().contains("irl.jwt.secret"), messages.toString());
        assertFalse(messages.toString().contains("tiny-unique-marker"), "the secret itself is never printed");
    }
}
