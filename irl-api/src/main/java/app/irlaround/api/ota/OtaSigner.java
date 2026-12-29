package app.irlaround.api.ota;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.util.Base64;
import app.irlaround.api.IrlProperties;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Signs manifests and directives for Expo code signing: RSASSA-PKCS1-v1_5 with SHA-256 over the exact bytes of the part body, returned in the
 * expo-signature header as the Expo structured-field dictionary {@code sig="...", keyid="main", alg="rsa-v1_5-sha256"}.
 * The private key never leaves this class: it comes from a PEM file outside the repository (irl.ota.signing-key-path) or from the environment.
 */
@OtaComponent
public class OtaSigner {
    public static final String ALGORITHM = "rsa-v1_5-sha256";

    private final PrivateKey privateKey;
    private final PublicKey publicKey;
    private final String keyId;
    private final String publicKeySha256;

    @Autowired
    public OtaSigner(OtaProperties properties, IrlProperties irl) {
        this(properties, irl.production());
    }

    OtaSigner(OtaProperties properties, boolean production) {
        this.keyId = properties.keyId();
        if (!keyId.matches("[A-Za-z0-9._-]{1,64}")) throw new IllegalStateException("irl.ota.key-id may only contain letters, digits, '.', '_' and '-'.");
        String pem = readPem(properties);
        if (pem == null) {
            if (production) throw new IllegalStateException(
                    "Production needs the OTA code-signing key: set irl.ota.signing-key-path (IRL_OTA_SIGNING_KEY_PATH) to the PEM file, or disable the update server with irl.ota.enabled=false.");
            this.privateKey = null;
            this.publicKey = null;
            this.publicKeySha256 = null;
            return;
        }
        try {
            this.privateKey = parsePrivateKey(pem);
            RSAPrivateCrtKey crt = (RSAPrivateCrtKey) privateKey;
            if (crt.getModulus().bitLength() < 2048) throw new IllegalStateException("The OTA signing key must be RSA with at least 2048 bits.");
            this.publicKey = KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(crt.getModulus(), crt.getPublicExponent()));
            this.publicKeySha256 = OtaHashes.hex(MessageDigest.getInstance("SHA-256").digest(publicKey.getEncoded()));
            byte[] probe = "irl-ota-self-test".getBytes(StandardCharsets.UTF_8);
            Signature verify = Signature.getInstance("SHA256withRSA");
            verify.initVerify(publicKey);
            verify.update(probe);
            if (!verify.verify(rawSign(probe))) throw new IllegalStateException("The OTA signing key failed its self-test.");
        } catch (GeneralSecurityException | ClassCastException e) {
            throw new IllegalStateException("The OTA signing key could not be loaded: expected an unencrypted PKCS#8 RSA private key in PEM.");
        }
    }

    private static String readPem(OtaProperties properties) {
        String inline = properties.signingKey();
        if (!inline.isBlank()) return inline.replace("\\n", "\n");
        if (properties.signingKeyPath().isBlank()) return null;
        try {
            return Files.readString(Path.of(properties.signingKeyPath()), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("The OTA signing key file (irl.ota.signing-key-path) cannot be read.");
        }
    }

    static PrivateKey parsePrivateKey(String pem) throws GeneralSecurityException {
        if (pem.contains("BEGIN RSA PRIVATE KEY") || pem.contains("BEGIN ENCRYPTED PRIVATE KEY"))
            throw new IllegalStateException("The OTA signing key must be an unencrypted PKCS#8 key (BEGIN PRIVATE KEY). Convert with: openssl pkcs8 -topk8 -nocrypt -in old.pem -out private-key.pem");
        String body = pem.replaceAll("-----(BEGIN|END) PRIVATE KEY-----", "").replaceAll("\\s", "");
        if (body.isEmpty()) throw new IllegalStateException("The OTA signing key file is empty.");
        try {
            return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(body)));
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("The OTA signing key is not valid PEM.");
        }
    }

    public boolean available() { return privateKey != null; }
    public String keyId() { return keyId; }

    /** Hex SHA-256 of the public key (SubjectPublicKeyInfo), comparable with the fingerprint printed by gen-signing-key.mjs. Null without a key. */
    public String publicKeySha256() { return publicKeySha256; }

    public PublicKey publicKey() { return publicKey; }

    /** Standard base64 signature of the body bytes. */
    public String sign(byte[] body) {
        if (privateKey == null) throw new IllegalStateException("No signing key configured");
        try {
            return Base64.getEncoder().encodeToString(rawSign(body));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Signing failed", e);
        }
    }

    /** Value of the expo-signature header for these body bytes. */
    public String header(byte[] body) {
        return "sig=\"" + sign(body) + "\", keyid=\"" + keyId + "\", alg=\"" + ALGORITHM + "\"";
    }

    private byte[] rawSign(byte[] body) throws GeneralSecurityException {
        Signature signature = Signature.getInstance("SHA256withRSA");
        signature.initSign(privateKey);
        signature.update(body);
        return signature.sign();
    }
}
