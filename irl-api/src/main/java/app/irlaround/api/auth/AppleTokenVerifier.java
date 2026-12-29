package app.irlaround.api.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.interfaces.RSAPublicKey;
import java.text.ParseException;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.security.Tokens;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.springframework.stereotype.Component;

/**
 * Verifies a Sign in with Apple identity token: RS256 signature against Apple's key set, issuer https://appleid.apple.com,
 * audience irl.apple.client-id and expiry. A nonce is checked only when the client sent one.
 */
@Component
public class AppleTokenVerifier {
    static final String ISSUER = "https://appleid.apple.com";
    private static final long SKEW_SECONDS = 30;

    public record Profile(String subject, String email, boolean emailVerified) {
        @Override public String toString() { return "Profile[redacted]"; }
    }

    private final JwksSource keys;
    private final String clientId;
    private final Clock clock;

    public AppleTokenVerifier(JwksSource keys, IrlProperties properties, Clock clock) {
        this.keys = keys;
        this.clientId = properties.apple().clientId().strip();
        this.clock = clock;
    }

    /** @param nonce the raw nonce the client generated, or null; the token may carry it as is or as its SHA-256 hex */
    public Profile verify(String identityToken, String nonce) {
        if (clientId.isEmpty()) throw ApiException.unavailable("Apple sign-in is not available right now.");
        if (identityToken == null || identityToken.isBlank() || identityToken.length() > 4096) throw ApiException.unauthorized();
        try {
            SignedJWT jwt = SignedJWT.parse(identityToken);
            String keyId = jwt.getHeader().getKeyID();
            if (!JWSAlgorithm.RS256.equals(jwt.getHeader().getAlgorithm()) || keyId == null) throw ApiException.unauthorized();
            RSAPublicKey key = keys.rsaKey(keyId);
            if (key == null || !jwt.verify(new RSASSAVerifier(key))) throw ApiException.unauthorized();
            JWTClaimsSet claims = jwt.getJWTClaimsSet();
            Instant now = clock.instant();
            Date expires = claims.getExpirationTime();
            Date notBefore = claims.getNotBeforeTime();
            List<String> audience = claims.getAudience();
            String subject = claims.getSubject();
            if (!ISSUER.equals(claims.getIssuer()) || audience == null || !audience.contains(clientId)
                    || expires == null || expires.toInstant().plusSeconds(SKEW_SECONDS).isBefore(now)
                    || (notBefore != null && notBefore.toInstant().minusSeconds(SKEW_SECONDS).isAfter(now))
                    || subject == null || !subject.matches("[A-Za-z0-9_.-]{1,255}")) throw ApiException.unauthorized();
            if (nonce != null && !nonce.isBlank() && !nonceMatches(claims.getStringClaim("nonce"), nonce)) throw ApiException.unauthorized();
            Object verified = claims.getClaim("email_verified");
            boolean emailVerified = Boolean.TRUE.equals(verified) || "true".equals(verified);
            return new Profile(subject, claims.getStringClaim("email"), emailVerified);
        } catch (ParseException | JOSEException | IllegalArgumentException e) {
            throw ApiException.unauthorized();
        }
    }

    private static boolean nonceMatches(String claim, String nonce) {
        if (claim == null) return false;
        byte[] actual = claim.getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(actual, nonce.getBytes(StandardCharsets.UTF_8))
                || MessageDigest.isEqual(actual, HexFormat.of().formatHex(Tokens.sha256(nonce)).getBytes(StandardCharsets.UTF_8));
    }
}
