package app.irlaround.api.ota;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import jakarta.servlet.http.HttpServletRequest;

/** Checks the publisher token (not a user JWT) in constant time against irl.ota.publish-token-sha256. */
@OtaComponent
public class OtaAuth {
    private final byte[] expected;

    public OtaAuth(OtaProperties properties) {
        String configured = properties.publishTokenSha256();
        this.expected = configured.isBlank() ? null : HexFormat.of().parseHex(configured.toLowerCase());
    }

    public boolean configured() { return expected != null; }

    /** Throws 401 for a missing, malformed or wrong token, and for every request when no token is configured. */
    public void require(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        byte[] presented = new byte[32];
        boolean wellFormed = header != null && header.startsWith("Bearer ") && header.length() > 7 && header.length() <= 600;
        if (wellFormed) presented = OtaHashes.digest("SHA-256").digest(header.substring(7).strip().getBytes(StandardCharsets.UTF_8));
        boolean matches = MessageDigest.isEqual(presented, expected == null ? new byte[32] : expected);
        if (!wellFormed || expected == null || !matches) throw OtaException.unauthorized();
    }
}
