package app.irlaround.api.notify;

import java.io.IOException;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import app.irlaround.api.net.HttpTransport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Firebase Cloud Messaging HTTP v1. One request per token (the v1 API has no batch call), in chunks of at most 500 tokens.
 * A token FCM reports as unregistered, or as not a valid registration token, is returned so the caller can disable it.
 * Tokens and message text are never logged.
 */
public class FcmPushSender implements PushSender {
    static final String SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
    static final int CHUNK = 500;
    private static final Logger log = LoggerFactory.getLogger(FcmPushSender.class);

    private final HttpTransport http;
    private final ObjectMapper json;
    private final String url;
    private final Supplier<String> accessToken;

    /** @param accessToken supplies a current OAuth access token with {@link #SCOPE} (Google application default credentials in production) */
    public FcmPushSender(HttpTransport http, ObjectMapper json, String projectId, Supplier<String> accessToken) {
        if (projectId == null || !projectId.matches("[a-z][a-z0-9-]{4,62}")) throw new IllegalStateException("A valid FCM project id is required");
        this.http = http;
        this.json = json;
        this.url = "https://fcm.googleapis.com/v1/projects/" + projectId + "/messages:send";
        this.accessToken = accessToken;
    }

    @Override
    public boolean enabled() {
        return true;
    }

    @Override
    public Set<String> send(List<String> tokens, Message message) {
        Set<String> invalid = new HashSet<>();
        for (int from = 0; from < tokens.size(); from += CHUNK) {
            List<String> chunk = tokens.subList(from, Math.min(tokens.size(), from + CHUNK));
            String bearer;
            try {
                bearer = accessToken.get();
            } catch (RuntimeException e) {
                log.warn("FCM access token unavailable ({})", e.getClass().getSimpleName());
                return invalid;
            }
            Map<String, String> headers = Map.of("Authorization", "Bearer " + bearer);
            for (String token : chunk) {
                try {
                    HttpTransport.Response response = http.postJson(url, headers, body(token, message));
                    if (response.ok()) continue;
                    if (tokenRejected(response)) invalid.add(token);
                    else log.warn("FCM rejected a message with status {}", response.status());
                } catch (IOException | RuntimeException e) {
                    log.warn("FCM request failed ({})", e.getClass().getSimpleName());
                }
            }
        }
        return invalid;
    }

    private String body(String token, Message message) {
        Map<String, Object> fcm = new LinkedHashMap<>();
        fcm.put("token", token);
        fcm.put("notification", Map.of("title", message.title() == null ? "" : message.title(), "body", message.body() == null ? "" : message.body()));
        fcm.put("data", message.data() == null ? Map.of() : message.data());
        fcm.put("android", Map.of("priority", "HIGH", "notification", Map.of("channel_id", "irl_default")));
        fcm.put("apns", Map.of("headers", Map.of("apns-priority", "10"), "payload", Map.of("aps", Map.of("sound", "default"))));
        try {
            return json.writeValueAsString(Map.of("message", fcm));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Push message could not be built");
        }
    }

    /**
     * UNREGISTERED always means a dead token. INVALID_ARGUMENT can also mean a bad payload, so it counts only when FCM says the
     * registration token itself is wrong; otherwise one bad payload would disable every device.
     */
    static boolean tokenRejected(HttpTransport.Response response) {
        if (response.status() != 404 && response.status() != 400) return false;
        try {
            JsonNode error = new ObjectMapper().readTree(response.body()).path("error");
            for (JsonNode detail : error.path("details")) {
                if ("UNREGISTERED".equals(detail.path("errorCode").asText())) return true;
                for (JsonNode violation : detail.path("fieldViolations"))
                    if ("message.token".equals(violation.path("field").asText())) return true;
            }
            return response.status() == 400 && "INVALID_ARGUMENT".equals(error.path("status").asText())
                    && error.path("message").asText().toLowerCase(java.util.Locale.ROOT).contains("registration token");
        } catch (IOException e) {
            return false;
        }
    }
}
