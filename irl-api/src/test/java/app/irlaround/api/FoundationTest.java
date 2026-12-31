package app.irlaround.api;

import app.irlaround.api.testing.IrlIntegrationTest;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Proves the foundation: migrations apply, /v1 security chain answers in the documented error shape, tokens work. */
class FoundationTest extends IrlIntegrationTest {
    @Test
    void migrationsCreateTheSchemaAndReferenceData() {
        assertTrue(db.count("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'irl'", app.irlaround.api.common.Db.p()) >= 50);
        // the seeded cities only: other tests add their own to the shared database
        assertEquals(9, db.count("SELECT count(*) FROM irl.cities WHERE status = 'live' AND slug IN ('blr','bom','del','hyd','pnq','maa','ccu','amd','ixr')",
                app.irlaround.api.common.Db.p()));
        assertEquals(12, db.count("SELECT count(*) FROM irl.categories", app.irlaround.api.common.Db.p()));
            assertTrue(db.count("SELECT count(*) FROM irl.venue_types", app.irlaround.api.common.Db.p()) >= 30);
    }

    @Test
    void protectedRouteWithoutTokenReturnsJsonUnauthorized() throws Exception {
        var result = get("/v1/me", null);
        assertEquals(401, result.status());
        assertEquals("unauthorized", result.json().at("/error/code").asText());
    }

    @Test
    void invalidTokenOnAPublicRouteIsRejectedSoClientsRefresh() throws Exception {
        var result = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/v1/cities")
                .header("Authorization", "Bearer not-a-token"), null, null);
        assertEquals(401, result.status());
    }

    @Test
    void securityHeadersAreSetOnTheApiChain() throws Exception {
        var result = get("/v1/me", null);
        assertEquals("nosniff", result.header("X-Content-Type-Options"));
        assertTrue(result.header("Content-Security-Policy").contains("default-src 'none'"));
        assertEquals("no-referrer", result.header("Referrer-Policy"));
    }

    @Test
    void corsPreflightAllowsOnlyConfiguredOrigins() throws Exception {
        var allowed = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/v1/events")
                .header("Origin", "http://localhost:3000").header("Access-Control-Request-Method", "GET")).andReturn().getResponse();
        var denied = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/v1/events")
                .header("Origin", "https://evil.example").header("Access-Control-Request-Method", "GET")).andReturn().getResponse();
        assertEquals("http://localhost:3000", allowed.getHeader("Access-Control-Allow-Origin"));
        assertEquals(403, denied.getStatus());
    }

    @org.springframework.beans.factory.annotation.Autowired app.irlaround.api.security.Accounts accounts;

    @Test
    void issuedTokenAuthenticatesAndSuspendedUsersAreRefused() throws Exception {
        var user = newUser("tok");
        // /v1/me belongs to the auth module; an authenticated call must at least pass the security chain
        assertTrue(get("/v1/me", user).status() != 401);
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", app.irlaround.api.common.Db.p("id", user.id()));
        accounts.invalidate(user.id()); // production caches account status for 20 seconds
        assertEquals(401, get("/v1/me", user).status());
    }
}
