package app.irlaround.api.auth;

import java.security.interfaces.RSAPublicKey;

/** Source of Apple's public signing keys. Replaced in tests by a generated RSA key. */
public interface JwksSource {
    /**
     * @return the RSA key for the key id, or null when the issuer has no such key
     * @throws app.irlaround.api.common.ApiException 503 when the key set cannot be fetched and nothing is cached
     */
    RSAPublicKey rsaKey(String keyId);
}
