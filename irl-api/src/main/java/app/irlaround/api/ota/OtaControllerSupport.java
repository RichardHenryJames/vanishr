package app.irlaround.api.ota;

import java.util.Map;
import app.irlaround.api.common.ApiErrorHandler;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;

/**
 * Shared error mapping for the update-server controllers. A handler inside the controller class wins over the application-wide advice,
 * so these errors keep their own status codes and codes (the global advice would turn an unknown exception into a 500).
 */
abstract class OtaControllerSupport {
    @ExceptionHandler(OtaException.class)
    ResponseEntity<Map<String, Object>> otaError(OtaException e) {
        return ResponseEntity.status(e.status()).header(HttpHeaders.CACHE_CONTROL, "no-store").contentType(MediaType.APPLICATION_JSON)
                .body(ApiErrorHandler.body(e.code(), e.getMessage(), null));
    }
}
