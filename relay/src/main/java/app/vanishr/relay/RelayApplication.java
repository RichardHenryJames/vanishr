package app.vanishr.relay;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

/**
 * The server process: it hosts the IRL Around platform (irl-api, /v1) behind TLS and answers /health. The old chat that lived
 * here is retired; its tables stay, untouched, in the public schema, so Spring's Flyway is off (IRL migrates its own schema).
 */
@SpringBootApplication(exclude = {UserDetailsServiceAutoConfiguration.class, FlywayAutoConfiguration.class})
public class RelayApplication {
    public static void main(String[] args) { SpringApplication.run(RelayApplication.class, args); }
}
