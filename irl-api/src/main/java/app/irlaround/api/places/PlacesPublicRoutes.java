package app.irlaround.api.places;

import java.io.IOException;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiErrorHandler;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.security.IrlSecurity;
import app.irlaround.api.security.Tokens;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * The two public GET routes of this module ({@code /v1/hangouts} and {@code /v1/venues/{id}/going}) are not in the main chain's
 * public list (IrlSecurity, owned by the lead), where only single-segment venue paths are public. Until the lead adds them there
 * (see docs/irl/notes/places.md) this chain, which runs first, lets them through anonymously and still authenticates a bearer token so
 * responses can be personalised. It applies the same headers, CORS, per-caller rate limit and token rules as the main chain, and can
 * be deleted once the paths are public there.
 */
@Configuration
public class PlacesPublicRoutes {
    @Bean
    @Order(0)
    SecurityFilterChain placesPublicChain(HttpSecurity http, Tokens tokens, Accounts accounts, RateLimits limits, IrlProperties properties) throws Exception {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(properties.cors().allowedOrigins().stream().filter(o -> !o.isBlank()).toList());
        cors.setAllowedMethods(List.of("GET", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept-Language", "Idempotency-Key", "X-Irl-Client"));
        cors.setExposedHeaders(List.of("Retry-After", "X-Unread-Count"));
        cors.setAllowCredentials(true);
        cors.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/v1/**", cors);
        PathPatternRequestMatcher.Builder paths = PathPatternRequestMatcher.withDefaults();

        http.securityMatcher(new OrRequestMatcher(paths.matcher(HttpMethod.GET, "/v1/hangouts"), paths.matcher(HttpMethod.GET, "/v1/venues/*/going")))
                .csrf(c -> c.disable())
                .cors(c -> c.configurationSource(source))
                .formLogin(c -> c.disable()).httpBasic(c -> c.disable()).logout(c -> c.disable())
                .requestCache(c -> c.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(h -> h.cacheControl(c -> c.disable())
                        .contentSecurityPolicy(p -> p.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                        .httpStrictTransportSecurity(t -> t.includeSubDomains(true).maxAgeInSeconds(31536000))
                        .referrerPolicy(r -> r.policy(ReferrerPolicy.NO_REFERRER)))
                .authorizeHttpRequests(r -> r.anyRequest().permitAll())
                .addFilterBefore(new OptionalBearerFilter(tokens, accounts, limits), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    /** Same token and rate-limit rules as the main chain's filter: an invalid token is a 401 so clients refresh; anonymous callers are limited per address. */
    static final class OptionalBearerFilter extends OncePerRequestFilter {
        private final Tokens tokens;
        private final Accounts accounts;
        private final RateLimits limits;

        OptionalBearerFilter(Tokens tokens, Accounts accounts, RateLimits limits) {
            this.tokens = tokens;
            this.accounts = accounts;
            this.limits = limits;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
            try {
                UUID userId = null;
                String header = request.getHeader("Authorization");
                if (header != null && !header.isBlank()) {
                    if (!header.startsWith("Bearer ") || header.length() > 2000) throw ApiException.unauthorized();
                    userId = tokens.verify(header.substring(7));
                    if (!accounts.isActive(userId)) throw ApiException.unauthorized();
                }
                if (userId != null) limits.require("user:" + userId, 600, 60);
                else limits.require("ip:" + IrlSecurity.clientKey(request), 600, 60);
                if (userId != null) {
                    var context = SecurityContextHolder.createEmptyContext();
                    context.setAuthentication(new UsernamePasswordAuthenticationToken(new Viewer.Principal(userId), null, List.of()));
                    SecurityContextHolder.setContext(context);
                }
                chain.doFilter(request, response);
            } catch (ApiException e) {
                if (e.retryAfterSeconds() > 0) response.setHeader("Retry-After", Long.toString(e.retryAfterSeconds()));
                ApiErrorHandler.write(response, e.status().value(), e.code(), e.getMessage());
            } finally {
                SecurityContextHolder.clearContext();
            }
        }
    }
}
