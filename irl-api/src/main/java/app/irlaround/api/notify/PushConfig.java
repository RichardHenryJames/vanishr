package app.irlaround.api.notify;

import java.io.IOException;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.net.HttpTransport;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.auth.oauth2.GoogleCredentials;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

/**
 * Real push delivery when irl.push.enabled=true: FCM (needs irl.push.fcm-project-id and Google application default credentials,
 * the same service account the legacy relay uses) plus Expo. Without it the no-op sender stays and notifications only appear in
 * the app's Activity tab.
 */
@Configuration
public class PushConfig {
    private static final Logger log = LoggerFactory.getLogger(PushConfig.class);

    @Bean
    @Primary
    @ConditionalOnProperty(prefix = "irl.push", name = "enabled", havingValue = "true")
    PushSender irlPushSender(IrlProperties properties, HttpTransport http, ObjectMapper json) {
        PushSender fcm = null;
        String project = properties.push().fcmProjectId().strip();
        if (project.isEmpty()) {
            log.warn("irl.push.fcm-project-id is empty: only Expo push tokens will be delivered");
        } else {
            final GoogleCredentials credentials;
            try {
                credentials = GoogleCredentials.getApplicationDefault().createScoped(FcmPushSender.SCOPE);
            } catch (IOException e) {
                throw new IllegalStateException("FCM credentials are unavailable (set GOOGLE_APPLICATION_CREDENTIALS)");
            }
            fcm = new FcmPushSender(http, json, project, () -> {
                try {
                    credentials.refreshIfExpired();
                    return credentials.getAccessToken().getTokenValue();
                } catch (IOException e) {
                    throw new IllegalStateException("FCM access token could not be refreshed");
                }
            });
        }
        return new CompositePushSender(fcm, new ExpoPushSender(http, json));
    }
}
