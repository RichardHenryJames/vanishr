package app.irlaround.api.ota;

import java.nio.file.Path;
import app.irlaround.api.IrlProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** Registers the properties and refuses to start in production with an unsafe update-server configuration. */
@Configuration
@ConditionalOnProperty(prefix = "irl.ota", name = "enabled", havingValue = "true", matchIfMissing = true)
@EnableConfigurationProperties(OtaProperties.class)
public class OtaConfig {
    private static final Logger log = LoggerFactory.getLogger(OtaConfig.class);

    OtaConfig(OtaProperties properties, IrlProperties irl, OtaSigner signer) {
        check(properties, irl.production(), signer);
        if (!properties.signingKey().isBlank() && !properties.signingKeyPath().isBlank())
            log.warn("irl.ota.signing-key and irl.ota.signing-key-path are both set; the inline key is used.");
        if (properties.publishTokenSha256().isBlank())
            log.warn("irl.ota.publish-token-sha256 is not set: publishing, listing and rollback are disabled.");
        if (!signer.available()) log.warn("No OTA signing key: clients that expect a signature get a 400 (development only).");
    }

    /** The rules, separate from the Spring wiring so they can be tested with plain objects. */
    static void check(OtaProperties p, boolean production, OtaSigner signer) {
        if (!p.publishTokenSha256().isBlank() && !p.publishTokenSha256().matches("[0-9a-fA-F]{64}"))
            throw new IllegalStateException("irl.ota.publish-token-sha256 must be the 64 hex characters of the SHA-256 of the publisher token.");
        if (!OtaProperties.CHANNEL.matcher(p.defaultChannel()).matches())
            throw new IllegalStateException("irl.ota.default-channel is not a valid channel name.");
        if (!p.rollbackMode().equals("previous") && !p.rollbackMode().equals("embedded"))
            throw new IllegalStateException("irl.ota.rollback-mode must be 'previous' or 'embedded'.");
        if (p.retainReleases() < 2) throw new IllegalStateException("irl.ota.retain-releases must be at least 2.");
        if (p.publishesPerHour() < 1) throw new IllegalStateException("irl.ota.publishes-per-hour must be at least 1.");
        if (p.directory().isBlank()) throw new IllegalStateException("irl.ota.directory must be set.");
        if (p.manifestRequestsPerMinute() < 1 || p.assetRequestsPerMinute() < 1)
            throw new IllegalStateException("irl.ota.manifest-requests-per-minute and asset-requests-per-minute must be at least 1.");
        if (!production) return;
        if (!Path.of(p.directory()).isAbsolute())
            throw new IllegalStateException("Production needs irl.ota.directory (IRL_OTA_DIRECTORY) as an absolute path on persistent storage.");
        if (!signer.available()) throw new IllegalStateException("Production needs the OTA code-signing key (irl.ota.signing-key-path).");
        if (p.publishTokenSha256().isBlank())
            throw new IllegalStateException("Production needs irl.ota.publish-token-sha256 (SHA-256 of the publisher token) or irl.ota.enabled=false.");
        if (!p.baseUrl().startsWith("https://"))
            throw new IllegalStateException("Production needs irl.ota.base-url (IRL_OTA_BASE_URL) as the public https origin that clients download assets from.");
    }
}
