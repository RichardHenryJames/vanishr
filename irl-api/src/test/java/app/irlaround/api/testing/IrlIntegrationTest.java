package app.irlaround.api.testing;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.security.Tokens;
import app.irlaround.api.common.Text;
import app.irlaround.dev.IrlDevApplication;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Base class for every integration test: one PostGIS container per JVM (started once), the real application with real security
 * chains, and helpers to create users and call the API. Tests must not assume an empty database: create their own users
 * with {@link #newUser(String)} (names are made unique) and filter by what they created.
 *
 * <pre>
 * class FooTest extends IrlIntegrationTest {
 *     &#64;Test void works() throws Exception { var u = newUser("ana"); var json = get("/v1/me", u).json(); ... }
 * }
 * </pre>
 */
@SpringBootTest(classes = IrlDevApplication.class)
@AutoConfigureMockMvc
// Most tests exercise the review queues; AutoModerationTest switches automatic publishing on. Tests change the database directly
// between requests, so the home feed is not cached (HomeFeedCacheApiTest switches it on).
@TestPropertySource(properties = {"irl.moderation.auto-publish=false", "irl.home-cache-seconds=0"})
public abstract class IrlIntegrationTest {
    static final PostgreSQLContainer<?> DATABASE = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:17-3.5-alpine").asCompatibleSubstituteFor("postgres"))
            .withDatabaseName("irl").withUsername("irl").withPassword("irl-test");
    static final Path MEDIA;

    static {
        DATABASE.start();
        try {
            MEDIA = Files.createTempDirectory("irl-test-media");
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", DATABASE::getJdbcUrl);
        registry.add("spring.datasource.username", DATABASE::getUsername);
        registry.add("spring.datasource.password", DATABASE::getPassword);
        registry.add("irl.enabled", () -> "true");
        registry.add("irl.jwt.secret", () -> "integration-test-secret-integration-test-secret");
        registry.add("irl.mail.provider", () -> "console");
        registry.add("irl.media.directory", MEDIA::toString);
        registry.add("irl.demo-data.enabled", () -> "false");
        registry.add("irl.cors.allowed-origins", () -> "http://localhost:3000,http://localhost:8081");
        registry.add("spring.jackson.deserialization.fail-on-unknown-properties", () -> "true");
    }

    @Autowired protected MockMvc mvc;
    @Autowired protected ObjectMapper json;
    @Autowired protected Db db;
    @Autowired protected Tokens tokens;
    @Autowired protected app.irlaround.api.common.RateLimits rateLimits;

    @BeforeEach
    void resetRateLimits() {
        rateLimits.reset();
    }

    /** A signed-in test user. */
    public record TestUser(UUID id, String username, String token) { }

    /** Creates an active user directly in the database and issues an access token. */
    protected TestUser newUser(String name) {
        return newUser(name, "user");
    }

    protected TestUser newUser(String name, String role) {
        String username = (name + Text.random("abcdefghjkmnpqrstuvwxyz23456789", 6)).toLowerCase();
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.users (id, email, email_verified_at, username, display_name, role, referral_code, adult_confirmed_at, onboarding_done_at, city_id) "
                        + "VALUES (:id, :email, now(), :username, :display, :role, :code, now(), now(), (SELECT id FROM irl.cities WHERE slug = 'blr'))",
                Db.p("id", id, "email", username + "@test.invalid", "username", username, "display", name, "role", role,
                        "code", Text.code(8)));
        return new TestUser(id, username, tokens.issue(id).token());
    }

    /** Response with parsed JSON. */
    public record Result(int status, String body, org.springframework.mock.web.MockHttpServletResponse raw, ObjectMapper mapper) {
        public JsonNode json() {
            try {
                return body.isBlank() ? mapper.nullNode() : mapper.readTree(body);
            } catch (java.io.IOException e) {
                throw new IllegalStateException("Response is not JSON: " + body);
            }
        }

        public String header(String name) { return raw.getHeader(name); }
    }

    protected Result get(String path, TestUser user) throws Exception { return call(MockMvcRequestBuilders.get(path), user, null); }
    protected Result post(String path, TestUser user, Object body) throws Exception { return call(MockMvcRequestBuilders.post(path), user, body); }
    protected Result put(String path, TestUser user, Object body) throws Exception { return call(MockMvcRequestBuilders.put(path), user, body); }
    protected Result patch(String path, TestUser user, Object body) throws Exception { return call(MockMvcRequestBuilders.patch(path), user, body); }
    protected Result delete(String path, TestUser user) throws Exception { return call(MockMvcRequestBuilders.delete(path), user, null); }
    protected Result delete(String path, TestUser user, Object body) throws Exception { return call(MockMvcRequestBuilders.delete(path), user, body); }

    protected Result call(MockHttpServletRequestBuilder request, TestUser user, Object body) throws Exception {
        if (user != null) request.header(HttpHeaders.AUTHORIZATION, "Bearer " + user.token());
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(body instanceof String s ? s : json.writeValueAsString(body));
        MvcResult result = mvc.perform(request).andReturn();
        return new Result(result.getResponse().getStatus(), result.getResponse().getContentAsString(), result.getResponse(), json);
    }
}
