package app.irlaround.api.events;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import app.irlaround.api.common.ApiException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

/**
 * Cache headers for public GET responses: anonymous requests without coordinates are cacheable for 30 seconds (with a strong
 * ETag so revalidation is cheap); anything personalised is private and not stored. Always Vary: Authorization, Accept-Language.
 */
@Component
public class PublicCache {
    private static final String VARY = "Authorization, Accept-Language";
    private final ObjectMapper json;

    public PublicCache(ObjectMapper json) {
        this.json = json;
    }

    public static boolean cacheable(HttpServletRequest request) {
        return request.getHeader(HttpHeaders.AUTHORIZATION) == null && request.getParameter("lat") == null && request.getParameter("lng") == null;
    }

    /** JSON body with caching headers; answers 304 when If-None-Match matches (detail endpoints). */
    public ResponseEntity<String> respond(HttpServletRequest request, Object body, boolean etag) {
        return respond(request, body, etag, 30, 120);
    }

    public ResponseEntity<String> respond(HttpServletRequest request, Object body, boolean etag, int maxAge, int staleWhileRevalidate) {
        String text;
        try {
            text = json.writeValueAsString(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Response could not be written");
        }
        ResponseEntity.BodyBuilder response = ResponseEntity.ok().header(HttpHeaders.VARY, VARY).contentType(MediaType.APPLICATION_JSON);
        if (!cacheable(request)) return response.header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(text);
        response.header(HttpHeaders.CACHE_CONTROL, "public, max-age=" + maxAge + ", stale-while-revalidate=" + staleWhileRevalidate);
        if (!etag) return response.body(text);
        String tag = "\"" + hash(text) + "\"";
        String candidate = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (candidate != null) {
            for (String part : candidate.split(",")) {
                String value = part.strip();
                if (value.startsWith("W/")) value = value.substring(2);
                if (value.equals(tag) || value.equals("*")) {
                    return ResponseEntity.status(HttpStatus.NOT_MODIFIED).header(HttpHeaders.VARY, VARY).header(HttpHeaders.ETAG, tag)
                            .header(HttpHeaders.CACHE_CONTROL, "public, max-age=" + maxAge + ", stale-while-revalidate=" + staleWhileRevalidate).build();
                }
            }
        }
        return response.header(HttpHeaders.ETAG, tag).body(text);
    }

    /** The caller key used for anonymous rate limits (set by the security filter). */
    public static String client(HttpServletRequest request) {
        Object value = request.getAttribute("irl.client");
        if (value == null) throw ApiException.unauthorized();
        return value.toString();
    }

    private static String hash(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8))).substring(0, 32);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
