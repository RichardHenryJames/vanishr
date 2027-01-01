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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The server application with the platform switched on through its real profile file (application-irl.yml): it boots against
 * PostGIS alone, answers /v1 and /health, and nothing of the retired chat is left.
 */
@SpringBootTest(properties = {"server.ssl.enabled=false", "TLS_KEYSTORE_PASSWORD=test-only", "DATABASE_PASSWORD=hosting-test-password",
        "IRL_PRODUCTION=false", "IRL_MAIL_PROVIDER=console", "IRL_JWT_SECRET=hosting-test-secret-hosting-test-secret",
        "IRL_CORS_ORIGINS=https://irl.example", "IRL_DEMO_DATA=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles({"test", "irl"}) // "test" only relaxes the server's verified-TLS DeploymentGuard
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
        properties.add("IRL_MEDIA_DIR", MEDIA::toString);
    }

    @Autowired MockMvc http;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    private JsonNode body(MvcResult result) throws Exception {
        String text = result.getResponse().getContentAsString();
        return text.isBlank() ? json.nullNode() : json.readTree(text);
    }

    private MvcResult send(MockHttpServletRequestBuilder request, Object content) throws Exception {
        if (content != null) request.contentType("application/json").content(content instanceof String s ? s : json.writeValueAsString(content));
        return http.perform(request).andReturn();
    }

    @Test
    void theV1ApiAnswers() throws Exception {
        assertEquals(200, send(get("/v1/cities"), null).getResponse().getStatus());
        assertEquals(200, send(get("/v1/meta"), null).getResponse().getStatus());
        MvcResult me = send(get("/v1/me"), null);
        assertEquals(401, me.getResponse().getStatus());
        assertEquals("unauthorized", body(me).at("/error/code").asText());
    }

    @Test
    void aPersonCanSignIn() throws Exception {
        String email = "hosting" + System.nanoTime() + "@test.invalid";
        assertEquals(204, send(post("/v1/auth/email/start"), Map.of("email", email)).getResponse().getStatus());
        String code = body(send(get("/v1/dev/last-email-code").param("email", email), null)).get("code").asText();
        MvcResult verified = send(post("/v1/auth/email/verify"), Map.of("email", email, "code", code, "adultConfirmed", true));
        assertEquals(200, verified.getResponse().getStatus(), verified.getResponse().getContentAsString());
        MvcResult me = send(get("/v1/me").header("Authorization", "Bearer " + body(verified).get("accessToken").asText()), null);
        assertEquals(email, body(me).get("email").asText());
    }

    @Test
    void outsideV1OnlyTheHealthCheckExists() throws Exception {
        MvcResult health = send(get("/health").secure(true), null);
        assertEquals("{\"status\":\"up\"}", health.getResponse().getContentAsString());
        assertTrue(health.getResponse().getHeader("Strict-Transport-Security").contains("max-age=31536000"));
        for (MockHttpServletRequestBuilder gone : new MockHttpServletRequestBuilder[] {post("/auth/register"), post("/auth/login"),
                get("/account/devices"), get("/events"), get("/anything")})
            assertEquals(404, send(gone, "{}").getResponse().getStatus());
    }

    @Test
    void onlyThePlatformSchemaIsMigrated() {
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'irl' AND table_name = 'users'", Integer.class));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'accounts'", Integer.class),
                "the old chat's tables are no longer created (existing ones are left as they are)");
    }

    @Test
    void anUnsafeProductionConfigurationStopsTheServerBeforeItTouchesAnything() {
        var application = new org.springframework.boot.builder.SpringApplicationBuilder(RelayApplication.class)
                .web(org.springframework.boot.WebApplicationType.NONE).profiles("irl")
                .properties("IRL_PRODUCTION=true", "IRL_MAIL_PROVIDER=console", "IRL_JWT_SECRET=tiny-unique-marker", "IRL_DEMO_DATA=true", "IRL_MEDIA_DIR=" + MEDIA,
                        "DATABASE_URL=jdbc:postgresql://127.0.0.1:1/never", "DATABASE_PASSWORD=x", "TLS_KEYSTORE_PASSWORD=x", "server.ssl.enabled=false");
        RuntimeException failure = assertThrows(RuntimeException.class, application::run);
        StringBuilder messages = new StringBuilder();
        for (Throwable t = failure; t != null; t = t.getCause()) messages.append(t.getMessage()).append(" | ");
        assertTrue(messages.toString().contains("refuses to start in production"), messages.toString());
        assertFalse(messages.toString().contains("tiny-unique-marker"), "the secret itself is never printed");
    }
}
