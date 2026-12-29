package app.irlaround.api.auth;

import java.time.Clock;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.net.HttpTransport;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Chooses the MailSender from irl.mail.provider: console (development), acs, brevo, or none (codes cannot be delivered). */
@Configuration
public class MailConfig {
    private static final Logger log = LoggerFactory.getLogger(MailConfig.class);

    @Bean
    MailSender irlMailSender(IrlProperties properties, HttpTransport http, ObjectMapper json, Clock clock) {
        String provider = properties.mail().provider().strip().toLowerCase(java.util.Locale.ROOT);
        return switch (provider) {
            case "console" -> new ConsoleMailSender(clock);
            case "brevo" -> new BrevoMailSender(http, json, properties.mail().brevoApiKey(), properties.mail().from());
            case "acs" -> new AcsMailSender(http, json, clock, properties.mail().acsEndpoint(), properties.mail().acsAccessKey(), properties.mail().from());
            case "none", "" -> {
                log.warn("irl.mail.provider is not set: email sign-in codes cannot be delivered");
                yield new MailSender() {
                    @Override public void sendLoginCode(String toEmail, String code) { }
                    @Override public boolean enabled() { return false; }
                };
            }
            default -> throw new IllegalStateException("Unknown irl.mail.provider (use console, acs, brevo or none)");
        };
    }
}
