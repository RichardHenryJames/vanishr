package app.irlaround.api.auth;

import java.util.Map;
import app.irlaround.api.testing.IrlIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Without irl.review.* (the default) the would-be review address is an ordinary address: a code is mailed and only that code works. */
class ReviewSignInOffTest extends IrlIntegrationTest {
    @Test
    void withoutTheSettingsThereIsNoStaticCode() throws Exception {
        String email = "store-review@test.invalid";
        assertEquals(204, post("/v1/auth/email/start", null, Map.of("email", email)).status());
        Result mailed = call(MockMvcRequestBuilders.get("/v1/dev/last-email-code").param("email", email), null, null);
        assertEquals(200, mailed.status(), "a code was sent like to anyone else: " + mailed.body());
        String other = mailed.json().get("code").asText().equals("424242") ? "424243" : "424242";
        Result refused = post("/v1/auth/email/verify", null, Map.of("email", email, "code", other, "adultConfirmed", true));
        assertEquals(400, refused.status(), refused.body());
    }
}
