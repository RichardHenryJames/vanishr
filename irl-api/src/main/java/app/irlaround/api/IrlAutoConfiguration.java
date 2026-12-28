package app.irlaround.api;

import java.time.Clock;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Activates the platform inside whatever Spring Boot application has it on the classpath, only when irl.enabled=true. */
@AutoConfiguration
@ConditionalOnProperty(prefix = "irl", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(IrlProperties.class)
@ComponentScan(basePackages = "app.irlaround.api")
@EnableScheduling
public class IrlAutoConfiguration {
    @Bean
    @ConditionalOnMissingBean
    public Clock irlClock() {
        return Clock.systemUTC();
    }
}
