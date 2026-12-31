package app.irlaround.api.security;

import java.io.IOException;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiErrorHandler;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Viewer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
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
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * A chain in front of the legacy relay chain for /v1/** (bearer tokens, no cookies for authorisation, so no CSRF surface).
 * Every other path falls through to the relay's own rules unchanged.
 */
@Configuration
public class IrlSecurity {
    private static final String API_CSP = "default-src 'none'; frame-ancestors 'none'";
    private static final String WEB_VISITOR = "irl.web-visitor";
    private static final String WEB_SERVER = "web-server";

    static final String[] PUBLIC_GET = {
            "/v1/meta", "/v1/cities", "/v1/cities/*", "/v1/cities/*/home", "/v1/cities/*/events/*", "/v1/cities/*/venues/*",
            "/v1/cities/*/communities/*", "/v1/events", "/v1/events/map", "/v1/events/*", "/v1/events/*/similar",
            "/v1/events/*/attendees", "/v1/events/*/comments", "/v1/venues", "/v1/venues/*", "/v1/organizers/*",
            "/v1/organizers/by-slug/*", "/v1/search", "/v1/search/**", "/v1/communities", "/v1/communities/*",
            "/v1/communities/*/events", "/v1/users/*", "/v1/users/*/followers", "/v1/users/*/following",
            "/v1/plans/shared/*", "/v1/collections/*", "/v1/media/**", "/v1/credits/photos", "/v1/seo/**", "/v1/dev/**"};
    static final String[] PUBLIC_POST = {"/v1/auth/**", "/v1/analytics/events", "/v1/events/*/share", "/v1/cities/*/waitlist"};

    @Bean
    @Order(1)
    SecurityFilterChain irlApiChain(HttpSecurity http, Tokens tokens, Accounts accounts, RateLimits limits, IrlProperties properties) throws Exception {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(properties.cors().allowedOrigins().stream().filter(o -> !o.isBlank()).toList());
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept-Language", "Idempotency-Key", "X-Irl-Client"));
        cors.setExposedHeaders(List.of("Retry-After", "X-Unread-Count"));
        cors.setAllowCredentials(true);
        cors.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/v1/**", cors);

        http.securityMatcher("/v1/**")
                .csrf(c -> c.disable())
                .cors(c -> c.configurationSource(source))
                .formLogin(c -> c.disable()).httpBasic(c -> c.disable()).logout(c -> c.disable())
                .requestCache(c -> c.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(h -> h.cacheControl(c -> c.disable())
                        .contentSecurityPolicy(p -> p.policyDirectives(API_CSP))
                        .httpStrictTransportSecurity(t -> t.includeSubDomains(true).maxAgeInSeconds(31536000))
                        .referrerPolicy(r -> r.policy(ReferrerPolicy.NO_REFERRER)))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.OPTIONS).permitAll()
                        .requestMatchers(HttpMethod.GET, PUBLIC_GET).permitAll()
                        .requestMatchers(HttpMethod.POST, PUBLIC_POST).permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((req, res, ex) -> ApiErrorHandler.write(res, 401, "unauthorized", "Sign in to continue."))
                        .accessDeniedHandler((req, res, ex) -> ApiErrorHandler.write(res, 403, "forbidden", "You don't have permission to do that.")))
                .addFilterBefore(new BearerFilter(tokens, accounts, limits, properties.proxy().secret()), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    /** Authenticates the bearer token, applies per-caller rate limits and caps request bodies. Not a bean on purpose. */
    static final class BearerFilter extends OncePerRequestFilter {
        private static final int JSON_LIMIT = 64 * 1024;
        private static final int CSV_LIMIT = 2 * 1024 * 1024;
        private static final int IMAGE_LIMIT = 5 * 1024 * 1024;

        private final Tokens tokens;
        private final Accounts accounts;
        private final RateLimits limits;
        private final byte[] proxySecret;

        BearerFilter(Tokens tokens, Accounts accounts, RateLimits limits, String proxySecret) {
            this.tokens = tokens;
            this.accounts = accounts;
            this.limits = limits;
            this.proxySecret = proxySecret.length() < 32 ? null : proxySecret.getBytes(StandardCharsets.UTF_8);
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            try {
                String offered = request.getHeader("X-Irl-Proxy-Secret");
                if (proxySecret != null && offered != null && MessageDigest.isEqual(proxySecret, offered.getBytes(StandardCharsets.UTF_8))) {
                    String visitor = request.getHeader("X-Irl-Client-Ip");
                    request.setAttribute(WEB_VISITOR, visitor == null || visitor.isBlank() || visitor.length() > 64 ? WEB_SERVER : visitor.strip());
                }
                String path = request.getRequestURI();
                int bodyLimit = path.equals("/v1/uploads/images") ? IMAGE_LIMIT : path.startsWith("/v1/admin/imports/") ? CSV_LIMIT : JSON_LIMIT;
                if (request.getContentLengthLong() > bodyLimit) {
                    ApiErrorHandler.write(response, 413, "too_large", "That request is too large.");
                    return;
                }
                boolean write = !request.getMethod().equals("GET") && !request.getMethod().equals("HEAD") && !request.getMethod().equals("OPTIONS");
                UUID userId = null;
                String header = request.getHeader("Authorization");
                if (header != null && !header.isBlank()) {
                    if (!header.startsWith("Bearer ") || header.length() > 2000) throw ApiException.unauthorized();
                    userId = tokens.verify(header.substring(7));
                    if (!accounts.isActive(userId)) throw ApiException.unauthorized();
                }
                if (userId != null) {
                    limits.require("user:" + userId, 600, 60);
                    if (write) limits.require("write:" + userId, 90, 60);
                } else {
                    String client = clientKey(request);
                    // Server-rendered pages read through one address: that gets its own, larger bucket.
                    limits.require("ip:" + client, WEB_SERVER.equals(request.getAttribute(WEB_VISITOR)) ? 3000 : 600, 60);
                    if (write) limits.require("ip-write:" + client, 60, 60);
                }
                if (userId != null) {
                    var context = SecurityContextHolder.createEmptyContext();
                    context.setAuthentication(new UsernamePasswordAuthenticationToken(new Viewer.Principal(userId), null, List.of()));
                    SecurityContextHolder.setContext(context);
                }
                request.setAttribute("irl.client", userId == null ? clientKey(request) : userId.toString());
                chain.doFilter(write ? new BoundedRequest(request, bodyLimit) : request, response);
            } catch (ApiException e) {
                if (e.retryAfterSeconds() > 0) response.setHeader("Retry-After", Long.toString(e.retryAfterSeconds()));
                ApiErrorHandler.write(response, e.status().value(), e.code(), e.getMessage());
            } finally {
                SecurityContextHolder.clearContext();
            }
        }
    }

    /** Hashed client address: the visitor the web server vouches for, else behind Caddy the last X-Forwarded-For entry. Never stored. */
    public static String clientKey(HttpServletRequest request) {
        String address = request.getRemoteAddr();
        String forwarded = request.getHeader("X-Forwarded-For");
        if (request.getAttribute(WEB_VISITOR) instanceof String visitor) {
            address = visitor;
        } else if (forwarded != null && isPrivate(address)) {
            String[] hops = forwarded.split(",");
            address = hops[hops.length - 1].strip();
        }
        return Integer.toHexString(java.util.Arrays.hashCode(Tokens.sha256(address)));
    }

    private static boolean isPrivate(String address) {
        try {
            InetAddress parsed = InetAddress.getByName(address);
            return parsed.isLoopbackAddress() || parsed.isSiteLocalAddress();
        } catch (java.net.UnknownHostException e) {
            return false;
        }
    }

    static final class BoundedRequest extends HttpServletRequestWrapper {
        private final int limit;

        BoundedRequest(HttpServletRequest request, int limit) {
            super(request);
            this.limit = limit;
        }

        @Override
        public ServletInputStream getInputStream() throws IOException {
            ServletInputStream input = super.getInputStream();
            return new ServletInputStream() {
                private long count;

                private int check(int read) throws IOException {
                    if (read > 0 && (count += read) > limit) throw new IOException("Request body limit exceeded");
                    return read;
                }

                @Override public int read() throws IOException {
                    int value = input.read();
                    if (value >= 0) check(1);
                    return value;
                }

                @Override public int read(byte[] buffer, int offset, int length) throws IOException {
                    return check(input.read(buffer, offset, length));
                }

                @Override public boolean isFinished() { return input.isFinished(); }
                @Override public boolean isReady() { return input.isReady(); }
                @Override public void setReadListener(ReadListener listener) { input.setReadListener(listener); }
            };
        }
    }
}
