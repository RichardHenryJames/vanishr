package app.irlaround.api.coretest;

import java.util.Map;
import java.util.UUID;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Base of every core test: the shared integration base plus the fake key sources of {@link CoreTestConfig}, the provider client ids
 * and a few sign-in helpers. All core tests use the same configuration, so they share one application context and one database.
 */
@Import(CoreTestConfig.class)
public abstract class CoreIntegrationTest extends IrlIntegrationTest {
    protected static final String REVIEW_EMAIL = "store-review@test.invalid";
    protected static final String REVIEW_CODE = "424242";
    protected static final String PROXY_SECRET = "test-web-proxy-secret-0123456789abcdef";

    @DynamicPropertySource
    static void coreProperties(DynamicPropertyRegistry registry) {
        registry.add("irl.proxy.secret", () -> PROXY_SECRET);
        registry.add("irl.review.email", () -> REVIEW_EMAIL);
        registry.add("irl.review.code", () -> REVIEW_CODE);
        registry.add("irl.google.client-ids", () -> CoreTestConfig.GOOGLE_WEB_CLIENT + "," + CoreTestConfig.GOOGLE_ANDROID_CLIENT);
        registry.add("irl.apple.client-id", () -> CoreTestConfig.APPLE_CLIENT);
        registry.add("irl.min-app-version.android", () -> "1.2.0");
        registry.add("irl.min-app-version.ios", () -> "1.1.0");
        registry.add("irl.features.phoneLogin", () -> "true");
        registry.add("irl.web-base-url", () -> "https://irl.test");
    }

    protected String uniqueEmail(String stem) {
        return stem + app.irlaround.api.common.Text.random("abcdefghjkmnpqrstuvwxyz23456789", 8) + "@test.invalid";
    }

    protected Result start(String email) throws Exception {
        return post("/v1/auth/email/start", null, Map.of("email", email));
    }

    /** The latest code the console sender "mailed" to the address, read through the development endpoint. */
    protected String lastCode(String email) throws Exception {
        Result result = call(MockMvcRequestBuilders.get("/v1/dev/last-email-code").param("email", email), null, null);
        assertEquals(200, result.status(), result.body());
        return result.json().get("code").asText();
    }

    protected Result verify(String email, String code, Boolean adultConfirmed, String referralCode) throws Exception {
        java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("email", email);
        body.put("code", code);
        if (adultConfirmed != null) body.put("adultConfirmed", adultConfirmed);
        if (referralCode != null) body.put("referralCode", referralCode);
        return post("/v1/auth/email/verify", null, body);
    }

    /** Full email sign-in of an adult; returns the AuthResult JSON. */
    protected JsonNode signIn(String email) throws Exception {
        return signIn(email, null);
    }

    protected JsonNode signIn(String email, String referralCode) throws Exception {
        assertEquals(204, start(email).status());
        Result result = verify(email, lastCode(email), true, referralCode);
        assertEquals(200, result.status(), result.body());
        return result.json();
    }

    protected TestUser userOf(JsonNode auth) {
        return new TestUser(UUID.fromString(auth.at("/user/id").asText()), auth.at("/user/username").asText(), auth.get("accessToken").asText());
    }

    /** A user who signed in through the real flow, so a refresh token and identities exist too. */
    protected record Session(JsonNode auth, TestUser user, String email) {
        public String refreshToken() { return auth.get("refreshToken").asText(); }
    }

    protected Session newSession(String stem) throws Exception {
        String email = uniqueEmail(stem);
        JsonNode auth = signIn(email);
        return new Session(auth, userOf(auth), email);
    }
}
