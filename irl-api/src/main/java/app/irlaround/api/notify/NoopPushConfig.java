package app.irlaround.api.notify;

import java.util.List;
import java.util.Set;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Used until a real sender is configured (irl.push.enabled=true). Notifications still appear in the app's Activity tab. */
@Configuration
public class NoopPushConfig {
    @Bean
    @ConditionalOnMissingBean(PushSender.class)
    PushSender noopPushSender() {
        return new PushSender() {
            @Override public Set<String> send(List<String> tokens, Message message) { return Set.of(); }
            @Override public boolean enabled() { return false; }
        };
    }
}
