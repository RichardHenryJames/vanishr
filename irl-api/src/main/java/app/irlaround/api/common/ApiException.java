package app.irlaround.api.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** An expected failure with a stable error code. Messages are written for end users and never contain input values. */
public final class ApiException extends RuntimeException {
    private final HttpStatus status;
    private final String code;
    private final Map<String, String> fields;
    private final long retryAfterSeconds;

    private ApiException(HttpStatus status, String code, String message, Map<String, String> fields, long retryAfterSeconds) {
        super(message, null, false, false);
        this.status = status;
        this.code = code;
        this.fields = fields;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public HttpStatus status() { return status; }
    public String code() { return code; }
    public Map<String, String> fields() { return fields; }
    public long retryAfterSeconds() { return retryAfterSeconds; }

    private static ApiException of(HttpStatus status, String code, String message) {
        return new ApiException(status, code, message, null, 0);
    }

    public static ApiException invalid(String field, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "validation_failed", message, Map.of(field, message), 0);
    }

    public static ApiException invalid(Map<String, String> fields) {
        return new ApiException(HttpStatus.BAD_REQUEST, "validation_failed", "Check the highlighted fields.", fields, 0);
    }

    public static ApiException badRequest(String message) { return of(HttpStatus.BAD_REQUEST, "validation_failed", message); }
    public static ApiException unauthorized() { return of(HttpStatus.UNAUTHORIZED, "unauthorized", "Sign in to continue."); }
    public static ApiException forbidden() { return of(HttpStatus.FORBIDDEN, "forbidden", "You don't have permission to do that."); }
    public static ApiException forbidden(String message) { return of(HttpStatus.FORBIDDEN, "forbidden", message); }
    public static ApiException notFound() { return of(HttpStatus.NOT_FOUND, "not_found", "Not found."); }
    public static ApiException conflict(String message) { return of(HttpStatus.CONFLICT, "conflict", message); }
    public static ApiException duplicate(String message) { return of(HttpStatus.CONFLICT, "duplicate", message); }
    public static ApiException gone(String message) { return of(HttpStatus.GONE, "gone", message); }
    public static ApiException blocked() { return of(HttpStatus.FORBIDDEN, "blocked", "You can't interact with this person."); }
    public static ApiException tooLarge(String message) { return of(HttpStatus.PAYLOAD_TOO_LARGE, "too_large", message); }
    public static ApiException unsupported(String message) { return of(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "unsupported_media", message); }
    public static ApiException unavailable(String message) { return of(HttpStatus.SERVICE_UNAVAILABLE, "internal", message); }

    public static ApiException rateLimited(long retryAfterSeconds) {
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS, "rate_limited", "Too many requests. Please slow down.", null, retryAfterSeconds);
    }
}
