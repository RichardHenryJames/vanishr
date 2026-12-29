package app.irlaround.api.auth;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.time.Clock;
import java.util.List;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.JsonFactory;
import com.google.api.client.json.gson.GsonFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Google's own library checks signature, issuer, audience (irl.google.client-ids) and expiry; keys are cached by the library. */
@Component
public class GoogleApiTokenVerifier implements GoogleTokenVerifier {
    private static final Logger log = LoggerFactory.getLogger(GoogleApiTokenVerifier.class);
    private static final JsonFactory JSON = GsonFactory.getDefaultInstance();

    private final GoogleIdTokenVerifier verifier;

    @org.springframework.beans.factory.annotation.Autowired
    public GoogleApiTokenVerifier(IrlProperties properties, Clock clock) {
        List<String> clientIds = properties.google().clientIds().stream().map(String::strip).filter(id -> !id.isEmpty()).toList();
        this.verifier = clientIds.isEmpty() ? null : new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), JSON)
                .setAudience(clientIds).setAcceptableTimeSkewSeconds(30).setClock(clock::millis).build();
    }

    /** For tests that bring their own key source (see CoreTestConfig). */
    public GoogleApiTokenVerifier(GoogleIdTokenVerifier verifier) {
        this.verifier = verifier;
    }

    @Override
    public Profile verify(String idToken) {
        if (verifier == null) throw ApiException.unavailable("Google sign-in is not available right now.");
        if (idToken == null || idToken.isBlank() || idToken.length() > 4096) throw ApiException.unauthorized();
        GoogleIdToken parsed;
        try {
            parsed = GoogleIdToken.parse(JSON, idToken);
        } catch (IOException | RuntimeException e) {
            throw ApiException.unauthorized();
        }
        try {
            if (!verifier.verify(parsed)) throw ApiException.unauthorized();
        } catch (GeneralSecurityException e) {
            throw ApiException.unauthorized();
        } catch (IOException e) {
            log.warn("Google signing keys could not be fetched");
            throw ApiException.unavailable("Google sign-in is not available right now.");
        }
        GoogleIdToken.Payload payload = parsed.getPayload();
        String subject = payload.getSubject();
        if (subject == null || !subject.matches("[A-Za-z0-9_.-]{1,255}")) throw ApiException.unauthorized();
        Object name = payload.get("name");
        return new Profile(subject, payload.getEmail(), Boolean.TRUE.equals(payload.getEmailVerified()),
                name instanceof String s ? s : null);
    }
}
