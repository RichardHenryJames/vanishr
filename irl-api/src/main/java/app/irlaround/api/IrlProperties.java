package app.irlaround.api;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** All platform configuration. Names and meaning: docs/irl/ENVIRONMENT.md. */
@ConfigurationProperties("irl")
public record IrlProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("false") boolean production,
        @DefaultValue("http://localhost:3000") String webBaseUrl,
        @DefaultValue("http://localhost:8080") String apiBaseUrl,
        @DefaultValue Jwt jwt,
        @DefaultValue Cors cors,
        @DefaultValue Google google,
        @DefaultValue Apple apple,
        @DefaultValue Mail mail,
        @DefaultValue Media media,
        @DefaultValue Push push,
        @DefaultValue DemoData demoData,
        @DefaultValue Review review,
        @DefaultValue Proxy proxy,
        @DefaultValue Moderation moderation,
        @DefaultValue List<String> adminEmails,
        @DefaultValue("60") int analyticsRetentionDays) {

    public record Jwt(@DefaultValue("") String secret) {
        @Override public String toString() { return "Jwt[redacted]"; }
    }

    /** The web server's shared secret: with it, the visitor address it forwards is trusted for rate limits. */
    public record Proxy(@DefaultValue("") String secret) {
        @Override public String toString() { return "Proxy[redacted]"; }
    }

    /**
     * Running without daily admin work: {@code autoPublish} puts members' events, places and communities live at once (unless that
     * account recently had something taken down); {@code hideAfterReports} established accounts reporting one item hides it.
     */
    public record Moderation(@DefaultValue("true") boolean autoPublish, @DefaultValue("3") int hideAfterReports) { }

    public record Cors(@DefaultValue List<String> allowedOrigins) { }

    public record Google(@DefaultValue List<String> clientIds) { }

    public record Apple(@DefaultValue("") String clientId) { }

    public record Mail(@DefaultValue("none") String provider, @DefaultValue("") String from,
                       @DefaultValue("") String acsEndpoint, @DefaultValue("") String acsAccessKey,
                       @DefaultValue("") String brevoApiKey) {
        @Override public String toString() { return "Mail[provider=" + provider + "]"; }
    }

    public record Media(@DefaultValue("irl-media") String directory) { }

    public record Push(@DefaultValue("false") boolean enabled, @DefaultValue("") String fcmProjectId) { }

    public record DemoData(@DefaultValue("false") boolean enabled) { }

    /** Store-review sign-in: both or neither. See {@code auth/ReviewAccess}. */
    public record Review(@DefaultValue("") String email, @DefaultValue("") String code) {
        @Override public String toString() { return "Review[redacted]"; }
    }

    /** Public web origin without a trailing slash (share links, deep links). */
    public String baseUrl() {
        return webBaseUrl.endsWith("/") ? webBaseUrl.substring(0, webBaseUrl.length() - 1) : webBaseUrl;
    }

    /** Public API origin without a trailing slash (media URLs). */
    public String apiBase() {
        return apiBaseUrl.endsWith("/") ? apiBaseUrl.substring(0, apiBaseUrl.length() - 1) : apiBaseUrl;
    }
}
