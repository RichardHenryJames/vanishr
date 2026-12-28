package app.irlaround.api.auth;

import java.util.Base64;
import java.util.List;
import java.util.Map;
import app.irlaround.api.common.Db;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.security.Tokens;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Refresh tokens: rotation, reuse detection, expiry, logout, and what is stored. */
class AuthTokensTest extends CoreIntegrationTest {
    private Result refresh(String token) throws Exception {
        return post("/v1/auth/refresh", null, Map.of("refreshToken", token));
    }

    @Test
    void aRefreshTokenIsRandomAndOnlyItsHashIsStored() throws Exception {
        Session session = newSession("hashed");
        String token = session.refreshToken();
        assertEquals(43, token.length());
        assertEquals(32, Base64.getUrlDecoder().decode(token).length);
        List<byte[]> stored = db.column("SELECT token_hash FROM irl.refresh_tokens WHERE user_id = :u", Db.p("u", session.user().id()), byte[].class);
        assertEquals(1, stored.size());
        assertArrayEquals(Tokens.sha256(token), stored.get(0));
        long days = db.value("SELECT round(extract(epoch FROM expires_at - created_at) / 86400)::bigint FROM irl.refresh_tokens WHERE user_id = :u",
                Db.p("u", session.user().id()), Long.class);
        assertEquals(60, days);
        assertEquals(0, db.count("SELECT count(*) FROM irl.refresh_tokens WHERE encode(token_hash, 'escape') LIKE :t", Db.p("t", "%" + token + "%")));
    }

    @Test
    void refreshingIssuesANewPairInTheSameFamily() throws Exception {
        Session session = newSession("rotate");
        Result renewed = refresh(session.refreshToken());
        assertEquals(200, renewed.status(), renewed.body());
        JsonNode body = renewed.json();
        assertNotEquals(session.refreshToken(), body.get("refreshToken").asText());
        assertFalse(body.get("isNewUser").asBoolean());
        assertEquals(session.user().id().toString(), body.at("/user/id").asText());
        assertEquals(session.user().id(), tokens.verify(body.get("accessToken").asText()));
        assertEquals(1, db.count("SELECT count(DISTINCT family_id) FROM irl.refresh_tokens WHERE user_id = :u", Db.p("u", session.user().id())));
        assertEquals(2, db.count("SELECT count(*) FROM irl.refresh_tokens WHERE user_id = :u", Db.p("u", session.user().id())));
        assertEquals(1, db.count("SELECT count(*) FROM irl.refresh_tokens WHERE user_id = :u AND rotated_at IS NOT NULL", Db.p("u", session.user().id())));
        assertEquals("no-store", renewed.header("Cache-Control"));
    }

    @Test
    void theNewTokenWorksAndTheChainCanContinue() throws Exception {
        Session session = newSession("chain");
        String token = session.refreshToken();
        for (int i = 0; i < 3; i++) {
            Result renewed = refresh(token);
            assertEquals(200, renewed.status(), renewed.body());
            token = renewed.json().get("refreshToken").asText();
        }
    }

    @Test
    void presentingARotatedTokenRevokesTheWholeFamily() throws Exception {
        Session session = newSession("theft");
        String stolen = session.refreshToken();
        String current = refresh(stolen).json().get("refreshToken").asText();
        Result replay = refresh(stolen);
        assertEquals(401, replay.status());
        assertEquals("unauthorized", replay.json().at("/error/code").asText());
        assertEquals(401, refresh(current).status(), "the legitimate token of the family is revoked too");
        assertEquals(0, db.count("SELECT count(*) FROM irl.refresh_tokens WHERE user_id = :u AND revoked_at IS NULL", Db.p("u", session.user().id())));
    }

    @Test
    void anotherDevicesFamilyIsNotAffectedByAReplay() throws Exception {
        Session phone = newSession("phone");
        JsonNode laptop = signIn(phone.email());
        String stolen = phone.refreshToken();
        refresh(stolen);
        assertEquals(401, refresh(stolen).status());
        assertEquals(200, refresh(laptop.get("refreshToken").asText()).status());
    }

    @Test
    void unknownMalformedAndMissingTokensAreRefused() throws Exception {
        assertEquals(401, refresh(Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32])).status());
        assertEquals(401, refresh("short").status());
        assertEquals(401, refresh(" ").status());
        assertEquals(401, post("/v1/auth/refresh", null, "{}").status());
        assertEquals(401, refresh("x".repeat(500)).status());
    }

    @Test
    void anExpiredTokenIsRefused() throws Exception {
        Session session = newSession("expired");
        db.update("UPDATE irl.refresh_tokens SET expires_at = now() - interval '1 second' WHERE user_id = :u", Db.p("u", session.user().id()));
        assertEquals(401, refresh(session.refreshToken()).status());
    }

    @Test
    void aTamperedAccessTokenIsRefusedButTheRefreshTokenStillWorks() throws Exception {
        Session session = newSession("access");
        assertEquals(200, get("/v1/me", session.user()).status());
        var forged = new TestUser(session.user().id(), session.user().username(), session.user().token().substring(0, session.user().token().length() - 3) + "abc");
        assertEquals(401, get("/v1/me", forged).status());
        assertEquals(200, refresh(session.refreshToken()).status());
    }

    @Test
    void anExpiredAccessTokenIsRefused() throws Exception {
        Session session = newSession("old-token");
        var claims = new com.nimbusds.jwt.JWTClaimsSet.Builder().issuer("irlaround").subject(session.user().id().toString())
                .issueTime(java.util.Date.from(java.time.Instant.now().minusSeconds(3600)))
                .expirationTime(java.util.Date.from(java.time.Instant.now().minusSeconds(120))).build();
        var jwt = new com.nimbusds.jwt.SignedJWT(new com.nimbusds.jose.JWSHeader(com.nimbusds.jose.JWSAlgorithm.HS256), claims);
        jwt.sign(new com.nimbusds.jose.crypto.MACSigner("integration-test-secret-integration-test-secret".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        Result refused = get("/v1/me", new TestUser(session.user().id(), session.user().username(), jwt.serialize()));
        assertEquals(401, refused.status());
        assertEquals("unauthorized", refused.json().at("/error/code").asText());
    }

    @Test
    void logoutRevokesTheFamilyAndCanBeRepeated() throws Exception {
        Session session = newSession("logout");
        Result first = post("/v1/auth/logout", null, Map.of("refreshToken", session.refreshToken()));
        assertEquals(204, first.status());
        assertEquals(401, refresh(session.refreshToken()).status());
        assertEquals(204, post("/v1/auth/logout", null, Map.of("refreshToken", session.refreshToken())).status());
        assertEquals(204, post("/v1/auth/logout", null, Map.of("refreshToken", Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32]))).status());
        assertEquals(401, post("/v1/auth/logout", null, "{}").status());
    }

    @Test
    void logoutAfterARotationStillEndsTheSession() throws Exception {
        Session session = newSession("late-logout");
        String current = refresh(session.refreshToken()).json().get("refreshToken").asText();
        assertEquals(204, post("/v1/auth/logout", null, Map.of("refreshToken", session.refreshToken())).status());
        assertEquals(401, refresh(current).status());
    }

    @Test
    void refreshIsLimitedPerClient() throws Exception {
        for (int i = 0; i < 30; i++) assertEquals(401, refresh("not-a-token-" + i).status());
        Result limited = refresh("not-a-token-again");
        assertEquals(429, limited.status());
        assertTrue(limited.header("Retry-After") != null);
    }

    @Test
    void reuseDetectionHoldsUnderConcurrency() throws Exception {
        Session session = newSession("race");
        String token = session.refreshToken();
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var barrier = new java.util.concurrent.CyclicBarrier(2);
            java.util.concurrent.Callable<Integer> call = () -> {
                barrier.await();
                return refresh(token).status();
            };
            var one = pool.submit(call);
            var two = pool.submit(call);
            List<Integer> statuses = List.of(one.get(), two.get());
            assertTrue(statuses.contains(200), statuses.toString());
            assertTrue(statuses.stream().allMatch(s -> s == 200 || s == 401), statuses.toString());
            assertEquals(1, db.count("SELECT count(*) FROM irl.refresh_tokens WHERE user_id = :u AND rotated_at IS NOT NULL", Db.p("u", session.user().id())));
        } finally {
            pool.shutdownNow();
        }
    }
}
