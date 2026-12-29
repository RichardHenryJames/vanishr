package app.irlaround.api.coretest;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

/**
 * Throwaway signing material for the sign-in tests: RSA keys generated per run, a minimal self-signed X.509 certificate (the format
 * Google publishes its keys in) and a minter for ID tokens that can be made wrong in every way a verifier must catch.
 */
public final class TestPki {
    public static final String GOOGLE_KEY_ID = "test-google-key";
    public static final String APPLE_KEY_ID = "test-apple-key";
    public static final KeyPair GOOGLE = generate();
    public static final KeyPair APPLE = generate();
    /** A key the verifiers do not trust, to produce "bad signature" tokens. */
    public static final KeyPair STRANGER = generate();

    private TestPki() { }

    public static KeyPair generate() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            return generator.generateKeyPair();
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** The JSON document Google serves at its certificate URL: key id to PEM certificate. */
    public static String googleCertificates(KeyPair pair, String keyId) {
        String pem = "-----BEGIN CERTIFICATE-----\n" + Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII))
                .encodeToString(selfSigned(pair)) + "\n-----END CERTIFICATE-----\n";
        return "{\"" + keyId + "\":\"" + pem.replace("\n", "\\n") + "\"}";
    }

    /** What a provider ID token carries; null values are left out. */
    public record Claims(String issuer, String audience, String subject, String email, Boolean emailVerified, String name, Instant expires,
                         String nonce) {
        public static Claims google(String audience, String subject, String email) {
            return new Claims("https://accounts.google.com", audience, subject, email, true, null, Instant.now().plusSeconds(3600), null);
        }

        public static Claims apple(String audience, String subject, String email) {
            return new Claims("https://appleid.apple.com", audience, subject, email, true, null, Instant.now().plusSeconds(3600), null);
        }

        public Claims audience(String value) { return new Claims(issuer, value, subject, email, emailVerified, name, expires, nonce); }
        public Claims issuer(String value) { return new Claims(value, audience, subject, email, emailVerified, name, expires, nonce); }
        public Claims expires(Instant value) { return new Claims(issuer, audience, subject, email, emailVerified, name, value, nonce); }
        public Claims name(String value) { return new Claims(issuer, audience, subject, email, emailVerified, value, expires, nonce); }
        public Claims verified(Boolean value) { return new Claims(issuer, audience, subject, email, value, name, expires, nonce); }
        public Claims nonce(String value) { return new Claims(issuer, audience, subject, email, emailVerified, name, expires, value); }
    }

    public static String token(KeyPair signer, String keyId, Claims claims) {
        try {
            JWTClaimsSet.Builder set = new JWTClaimsSet.Builder().issuer(claims.issuer()).audience(claims.audience()).subject(claims.subject())
                    .issueTime(Date.from(Instant.now().minusSeconds(60))).expirationTime(Date.from(claims.expires()));
            if (claims.email() != null) set.claim("email", claims.email());
            if (claims.emailVerified() != null) set.claim("email_verified", claims.emailVerified());
            if (claims.name() != null) set.claim("name", claims.name());
            if (claims.nonce() != null) set.claim("nonce", claims.nonce());
            SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(keyId).build(), set.build());
            jwt.sign(new RSASSASigner((RSAPrivateKey) signer.getPrivate()));
            return jwt.serialize();
        } catch (com.nimbusds.jose.JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    public static RSAPublicKey publicKey(KeyPair pair) {
        return (RSAPublicKey) pair.getPublic();
    }

    // ---------------------------------------------------------------- minimal DER for a self-signed v1 certificate

    private static byte[] selfSigned(KeyPair pair) {
        try {
            byte[] algorithm = der(0x30, der(0x06, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x0B), new byte[]{0x05, 0x00});
            byte[] name = der(0x30, der(0x31, der(0x30, der(0x06, 0x55, 0x04, 0x03), der(0x0C, "irl-test".getBytes(StandardCharsets.US_ASCII)))));
            byte[] validity = der(0x30, der(0x17, "250101000000Z".getBytes(StandardCharsets.US_ASCII)),
                    der(0x17, "450101000000Z".getBytes(StandardCharsets.US_ASCII)));
            byte[] tbs = der(0x30, der(0x02, 0x01), algorithm, name, validity, name, pair.getPublic().getEncoded());
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(pair.getPrivate());
            signature.update(tbs);
            byte[] signed = signature.sign();
            byte[] bits = new byte[signed.length + 1];
            System.arraycopy(signed, 0, bits, 1, signed.length);
            return der(0x30, tbs, algorithm, der(0x03, bits));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] der(int tag, int... content) {
        byte[] bytes = new byte[content.length];
        for (int i = 0; i < content.length; i++) bytes[i] = (byte) content[i];
        return der(tag, new byte[][]{bytes});
    }

    private static byte[] der(int tag, byte[]... parts) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        for (byte[] part : parts) body.writeBytes(part);
        byte[] content = body.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(tag);
        if (content.length < 128) out.write(content.length);
        else if (content.length < 256) { out.write(0x81); out.write(content.length); }
        else { out.write(0x82); out.write(content.length >> 8); out.write(content.length & 0xFF); }
        out.writeBytes(content);
        return out.toByteArray();
    }
}
