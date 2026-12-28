package app.irlaround.api.ota;

import java.util.regex.Pattern;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.unit.DataSize;

/**
 * Configuration of the self-hosted update server (prefix irl.ota). Secrets are never part of toString.
 * Meaning and environment variables: docs/irl/OTA-SERVER.md.
 */
@ConfigurationProperties("irl.ota")
public record OtaProperties(
        @DefaultValue("true") boolean enabled,
        @DefaultValue(".irl-local/ota-files") String directory,
        @DefaultValue("") String publishTokenSha256,
        @DefaultValue("") String signingKeyPath,
        @DefaultValue("") String signingKey,
        @DefaultValue("main") String keyId,
        @DefaultValue("") String baseUrl,
        @DefaultValue("production-play") String defaultChannel,
        @DefaultValue("irl-around") String scopeKey,
        @DefaultValue("previous") String rollbackMode,
        @DefaultValue("20") int retainReleases,
        @DefaultValue("20") int publishesPerHour,
        @DefaultValue("30MB") DataSize maxBundleSize,
        @DefaultValue("15MB") DataSize maxAssetSize,
        @DefaultValue("100MB") DataSize maxReleaseSize,
        @DefaultValue("2GB") DataSize minFreeSpace,
        @DefaultValue("2GB") DataSize maxDirectorySize,
        // Per client address. Generous because mobile carriers put many phones behind one address.
        @DefaultValue("600") int manifestRequestsPerMinute,
        @DefaultValue("1500") int assetRequestsPerMinute) {

    public static final Pattern CHANNEL = Pattern.compile("[a-z0-9][a-z0-9._-]{0,63}");
    public static final Pattern RUNTIME = Pattern.compile("[A-Za-z0-9._+:-]{1,128}");

    @Override
    public String toString() {
        return "OtaProperties[enabled=" + enabled + ", directory=" + directory + ", channel=" + defaultChannel + "]";
    }
}
