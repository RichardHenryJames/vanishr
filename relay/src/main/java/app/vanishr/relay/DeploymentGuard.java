package app.vanishr.relay;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Outside tests, the server refuses to run without TLS for its clients and verified TLS to the database. */
@Component
public class DeploymentGuard implements ApplicationRunner {
    private final Environment environment;
    public DeploymentGuard(Environment environment) { this.environment = environment; }

    @Override public void run(ApplicationArguments arguments) {
        if (environment.matchesProfiles("test")) return;
        if (!environment.getProperty("server.ssl.enabled", Boolean.class, false)
                || !environment.getProperty("spring.datasource.url", "").contains("sslmode=verify-full"))
            throw new IllegalStateException("Production connections must use verified TLS");
    }
}
