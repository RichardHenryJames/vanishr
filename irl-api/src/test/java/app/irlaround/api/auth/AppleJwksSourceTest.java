package app.irlaround.api.auth;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicBoolean;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.coretest.MutableClock;
import app.irlaround.api.coretest.ScriptedHttp;
import app.irlaround.api.coretest.TestPki;
import app.irlaround.api.net.HttpTransport;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Apple's key set: fetched from the documented URL, cached for an hour, refreshed on unknown keys but never in a loop. */
class AppleJwksSourceTest {
    private static String keySet(String... keyIds) {
        JWKSet set = new JWKSet(java.util.Arrays.stream(keyIds).map(id -> (com.nimbusds.jose.jwk.JWK) new RSAKey.Builder(TestPki.publicKey(TestPki.APPLE)).keyID(id).build()).toList());
        return set.toString();
    }

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-28T10:00:00Z"));

    @Test
    void keysAreFetchedFromApplesUrlAndCachedForAnHour() {
        ScriptedHttp http = ScriptedHttp.always(200, keySet("k1"));
        AppleJwksSource source = new AppleJwksSource(http, clock);
        assertNotNull(source.rsaKey("k1"));
        assertNotNull(source.rsaKey("k1"));
        clock.advance(Duration.ofMinutes(59));
        assertNotNull(source.rsaKey("k1"));
        assertEquals(1, http.calls.size());
        assertEquals("https://appleid.apple.com/auth/keys", http.calls.get(0).url());
        clock.advance(Duration.ofMinutes(2));
        assertNotNull(source.rsaKey("k1"));
        assertEquals(2, http.calls.size(), "refreshed after an hour");
    }

    @Test
    void anUnknownKeyIdTriggersARefreshButNeverMoreOftenThanEveryFiveMinutes() {
        ScriptedHttp http = ScriptedHttp.always(200, keySet("k1"));
        AppleJwksSource source = new AppleJwksSource(http, clock);
        assertNotNull(source.rsaKey("k1"));
        assertNull(source.rsaKey("forged"));
        assertEquals(1, http.calls.size(), "the key set was fetched a moment ago");
        clock.advance(Duration.ofMinutes(6));
        assertNull(source.rsaKey("forged"));
        assertEquals(2, http.calls.size(), "one refresh for the unknown key");
        for (int i = 0; i < 20; i++) assertNull(source.rsaKey("forged"));
        assertEquals(2, http.calls.size(), "a forged token cannot make the server hammer Apple");
        clock.advance(Duration.ofMinutes(6));
        assertNull(source.rsaKey("forged"));
        assertEquals(3, http.calls.size());
    }

    @Test
    void aRotatedInKeyIsPickedUpOnDemand() {
        ScriptedHttp http = ScriptedHttp.always(200, keySet("old"));
        AppleJwksSource source = new AppleJwksSource(http, clock);
        assertNotNull(source.rsaKey("old"));
        clock.advance(Duration.ofMinutes(10));
        http.handler(call -> new HttpTransport.Response(200, keySet("old", "new")));
        assertNotNull(source.rsaKey("new"));
    }

    @Test
    void aFailedRefreshKeepsServingTheCachedKeys() {
        AtomicBoolean down = new AtomicBoolean();
        ScriptedHttp http = new ScriptedHttp(call -> {
            if (down.get()) throw new IOException("apple is down");
            return new HttpTransport.Response(200, keySet("k1"));
        });
        AppleJwksSource source = new AppleJwksSource(http, clock);
        assertNotNull(source.rsaKey("k1"));
        down.set(true);
        clock.advance(Duration.ofHours(2));
        assertNotNull(source.rsaKey("k1"), "an outage at Apple does not lock everybody out");
    }

    @Test
    void withNothingCachedAFailureIsReportedAsUnavailable() {
        for (ScriptedHttp http : new ScriptedHttp[]{ScriptedHttp.always(500, "oops"), ScriptedHttp.always(200, "{\"keys\":[]}"),
                ScriptedHttp.always(200, "not json"), new ScriptedHttp(call -> { throw new IOException("down"); })}) {
            ApiException failure = assertThrows(ApiException.class, () -> new AppleJwksSource(http, clock).rsaKey("k1"));
            assertEquals(503, failure.status().value());
        }
    }

    @Test
    void aNullKeyIdYieldsNoKeyWithoutAFetch() {
        ScriptedHttp http = ScriptedHttp.always(200, keySet("k1"));
        assertNull(new AppleJwksSource(http, clock).rsaKey(null));
        assertEquals(0, http.calls.size());
    }
}
