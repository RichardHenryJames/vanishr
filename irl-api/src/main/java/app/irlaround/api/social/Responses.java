package app.irlaround.api.social;

import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

/**
 * Caching rules for public GETs: anonymous responses are cacheable for 30 seconds with a strong ETag; anything personalised
 * (a bearer token was sent) is private and never stored.
 */
@Component
public class Responses {
    private final ObjectMapper json;

    public Responses(ObjectMapper json) {
        this.json = json;
    }

    public <T> ResponseEntity<T> publicGet(HttpServletRequest request, T body) {
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok().header(HttpHeaders.VARY, "Authorization, Accept-Language");
        if (request.getHeader(HttpHeaders.AUTHORIZATION) != null || request.getParameter("lat") != null) {
            return builder.header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(body);
        }
        String etag;
        try {
            etag = "\"" + HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-1")
                    .digest(json.writeValueAsString(body).getBytes(StandardCharsets.UTF_8))) + "\"";
        } catch (JsonProcessingException | java.security.NoSuchAlgorithmException e) {
            return builder.header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(body);
        }
        builder.header(HttpHeaders.CACHE_CONTROL, "public, max-age=30, stale-while-revalidate=120").eTag(etag);
        if (etag.equals(request.getHeader(HttpHeaders.IF_NONE_MATCH))) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).header(HttpHeaders.VARY, "Authorization, Accept-Language")
                    .header(HttpHeaders.CACHE_CONTROL, "public, max-age=30, stale-while-revalidate=120").eTag(etag).build();
        }
        return builder.body(body);
    }
}
