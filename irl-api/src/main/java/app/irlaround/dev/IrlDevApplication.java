package app.irlaround.dev;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;

/**
 * Standalone host for development, end-to-end tests and integration tests: plain HTTP on 8080 and PostgreSQL only (no TLS).
 * Production runs the same code inside the server application (the relay module) with irl.enabled=true.
 */
@SpringBootApplication(exclude = {UserDetailsServiceAutoConfiguration.class, FlywayAutoConfiguration.class})
public class IrlDevApplication {
    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(IrlDevApplication.class);
        application.setAdditionalProfiles("irldev");
        application.run(args);
    }
}
