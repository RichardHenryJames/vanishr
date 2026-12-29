package app.irlaround.api.ota;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;

/**
 * The update server's own filter chain, in front of the platform chain (Order 1) that would treat the publisher token as a user JWT
 * and cap request bodies at 64 KB. Every route here authenticates itself: the manifest and assets are public by protocol, and the
 * publisher endpoints check the publisher token in their controller. There are no cookies or sessions, so there is no CSRF surface.
 */
@Configuration
@ConditionalOnProperty(prefix = "irl.ota", name = "enabled", havingValue = "true", matchIfMissing = true)
public class OtaSecurity {
    @Bean
    @Order(0)
    SecurityFilterChain otaChain(HttpSecurity http) throws Exception {
        http.securityMatcher("/v1/ota/**")
                .csrf(c -> c.disable())
                .cors(c -> c.disable())
                .formLogin(c -> c.disable()).httpBasic(c -> c.disable()).logout(c -> c.disable())
                .requestCache(c -> c.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(h -> h.cacheControl(c -> c.disable())
                        .contentSecurityPolicy(p -> p.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                        .httpStrictTransportSecurity(t -> t.includeSubDomains(true).maxAgeInSeconds(31536000))
                        .referrerPolicy(r -> r.policy(ReferrerPolicy.NO_REFERRER)))
                .authorizeHttpRequests(r -> r.anyRequest().permitAll());
        return http.build();
    }
}
