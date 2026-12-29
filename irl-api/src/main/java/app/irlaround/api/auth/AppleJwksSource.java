package app.irlaround.api.auth;

import java.io.IOException;
import java.security.interfaces.RSAPublicKey;
import java.text.ParseException;
import java.time.Clock;
import java.util.HashMap;
import java.util.Map;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.net.HttpTransport;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Apple's key set, cached for an hour. An unknown key id triggers one refresh (Apple rotates keys) but never more often than every
 * five minutes, so a forged token cannot make the server hammer Apple. A failed refresh keeps serving the cached keys.
 */
@Component
public class AppleJwksSource implements JwksSource {
    static final String URL = "https://appleid.apple.com/auth/keys";
    private static final long TTL_MILLIS = 3_600_000L;
    private static final long MIN_REFRESH_MILLIS = 300_000L;
    private static final Logger log = LoggerFactory.getLogger(AppleJwksSource.class);

    private final HttpTransport http;
    private final Clock clock;
    private Map<String, RSAPublicKey> keys = Map.of();
    private long fetchedAt;
    private long attemptedAt;

    @Autowired
    public AppleJwksSource(HttpTransport http, Clock clock) {
        this.http = http;
        this.clock = clock;
    }

    @Override
    public synchronized RSAPublicKey rsaKey(String keyId) {
        if (keyId == null) return null;
        long now = clock.millis();
        boolean stale = keys.isEmpty() || now - fetchedAt >= TTL_MILLIS;
        boolean unknown = !keys.containsKey(keyId);
        if ((stale || unknown) && (keys.isEmpty() || now - attemptedAt >= MIN_REFRESH_MILLIS)) refresh(now);
        if (keys.isEmpty()) throw ApiException.unavailable("Apple sign-in is not available right now.");
        return keys.get(keyId);
    }

    private void refresh(long now) {
        attemptedAt = now;
        try {
            HttpTransport.Response response = http.get(URL, Map.of("accept", "application/json"));
            if (!response.ok()) throw new IOException("status " + response.status());
            Map<String, RSAPublicKey> loaded = new HashMap<>();
            for (JWK key : JWKSet.parse(response.body()).getKeys())
                if (key instanceof RSAKey rsa && rsa.getKeyID() != null) loaded.put(rsa.getKeyID(), rsa.toRSAPublicKey());
            if (loaded.isEmpty()) throw new IOException("no keys");
            keys = Map.copyOf(loaded);
            fetchedAt = now;
        } catch (IOException | ParseException | com.nimbusds.jose.JOSEException e) {
            log.warn("Apple signing keys could not be refreshed ({})", e.getClass().getSimpleName());
        }
    }
}
