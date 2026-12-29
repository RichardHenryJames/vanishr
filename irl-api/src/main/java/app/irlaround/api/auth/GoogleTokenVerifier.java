package app.irlaround.api.auth;

/** Verifies a Google ID token (signature, issuer, audience, expiry). Replaced by a fake in tests. */
public interface GoogleTokenVerifier {
    record Profile(String subject, String email, boolean emailVerified, String name) {
        @Override public String toString() { return "Profile[redacted]"; }
    }

    /**
     * @throws app.irlaround.api.common.ApiException 401 when the token is invalid for any reason, 503 when Google sign-in is not
     *         configured or Google's keys cannot be fetched
     */
    Profile verify(String idToken);
}
