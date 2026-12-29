package app.irlaround.api.ota;

import org.springframework.http.HttpStatus;

/** An expected failure of the update server with a stable machine-readable code; messages never contain request data. */
public final class OtaException extends RuntimeException {
    private final HttpStatus status;
    private final String code;

    public OtaException(HttpStatus status, String code, String message) {
        super(message, null, false, false);
        this.status = status;
        this.code = code;
    }

    public HttpStatus status() { return status; }
    public String code() { return code; }

    public static OtaException badRequest(String code, String message) { return new OtaException(HttpStatus.BAD_REQUEST, code, message); }
    public static OtaException tooLarge(String code, String message) { return new OtaException(HttpStatus.PAYLOAD_TOO_LARGE, code, message); }
    public static OtaException unauthorized() { return new OtaException(HttpStatus.UNAUTHORIZED, "unauthorized", "A valid publisher token is required."); }
    public static OtaException notFound() { return new OtaException(HttpStatus.NOT_FOUND, "not_found", "Not found."); }
    public static OtaException conflict(String code, String message) { return new OtaException(HttpStatus.CONFLICT, code, message); }
    public static OtaException unavailable(String code, String message) { return new OtaException(HttpStatus.SERVICE_UNAVAILABLE, code, message); }
    public static OtaException insufficientStorage(String code, String message) { return new OtaException(HttpStatus.INSUFFICIENT_STORAGE, code, message); }
    public static OtaException notAcceptable(String message) { return new OtaException(HttpStatus.NOT_ACCEPTABLE, "not_acceptable", message); }
}
