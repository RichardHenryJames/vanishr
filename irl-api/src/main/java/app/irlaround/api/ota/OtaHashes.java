package app.irlaround.api.ota;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.HexFormat;

/** Hash encodings used by the protocol: base64url SHA-256 in manifests, lowercase hex for file names, hex MD5 for asset keys. */
final class OtaHashes {
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder URL_DECODER = Base64.getUrlDecoder();

    private OtaHashes() { }

    static MessageDigest digest(String algorithm) {
        try {
            return MessageDigest.getInstance(algorithm);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String base64Url(byte[] digest) {
        return URL.encodeToString(digest);
    }

    static String hex(byte[] bytes) {
        return HexFormat.of().formatHex(bytes);
    }

    /** True for exactly the strings {@link #base64Url} can produce for a SHA-256 digest (rejects padding and non-canonical tails). */
    static boolean isSha256Base64Url(String value) {
        if (value == null || value.length() != 43) return false;
        try {
            byte[] decoded = URL_DECODER.decode(value);
            return decoded.length == 32 && URL.encodeToString(decoded).equals(value);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    /** Lowercase hex of a validated base64url SHA-256, the on-disk name (case-insensitive file systems cannot collide). */
    static String toHex(String base64UrlSha256) {
        return hex(URL_DECODER.decode(base64UrlSha256));
    }

    /** Relative, content-addressed path: ab/cd/abcd... (two fan-out levels keep directories small). */
    static String relativePath(String base64UrlSha256) {
        String hex = toHex(base64UrlSha256);
        return hex.substring(0, 2) + "/" + hex.substring(2, 4) + "/" + hex;
    }
}
