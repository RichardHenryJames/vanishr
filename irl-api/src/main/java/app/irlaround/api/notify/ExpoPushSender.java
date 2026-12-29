package app.irlaround.api.notify;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import app.irlaround.api.net.HttpTransport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Expo's push service for tokens that look like {@code ExponentPushToken[...]}: batches of 100, dead devices are returned. */
public class ExpoPushSender implements PushSender {
    static final String ENDPOINT = "https://exp.host/--/api/v2/push/send";
    static final int BATCH = 100;
    private static final Logger log = LoggerFactory.getLogger(ExpoPushSender.class);

    private final HttpTransport http;
    private final ObjectMapper json;

    public ExpoPushSender(HttpTransport http, ObjectMapper json) {
        this.http = http;
        this.json = json;
    }

    public static boolean accepts(String token) {
        return token != null && (token.startsWith("ExponentPushToken[") || token.startsWith("ExpoPushToken["));
    }

    @Override
    public boolean enabled() {
        return true;
    }

    @Override
    public Set<String> send(List<String> tokens, Message message) {
        Set<String> invalid = new HashSet<>();
        for (int from = 0; from < tokens.size(); from += BATCH) {
            List<String> batch = tokens.subList(from, Math.min(tokens.size(), from + BATCH));
            try {
                HttpTransport.Response response = http.postJson(ENDPOINT, Map.of("Accept", "application/json"), body(batch, message));
                if (!response.ok()) {
                    log.warn("Expo push rejected a batch with status {}", response.status());
                    continue;
                }
                JsonNode tickets = json.readTree(response.body()).path("data");
                for (int i = 0; i < batch.size() && i < tickets.size(); i++) {
                    JsonNode ticket = tickets.get(i);
                    if ("error".equals(ticket.path("status").asText()) && "DeviceNotRegistered".equals(ticket.path("details").path("error").asText()))
                        invalid.add(batch.get(i));
                }
            } catch (IOException | RuntimeException e) {
                log.warn("Expo push request failed ({})", e.getClass().getSimpleName());
            }
        }
        return invalid;
    }

    private String body(List<String> batch, Message message) throws JsonProcessingException {
        List<Map<String, Object>> messages = new ArrayList<>();
        for (String token : batch) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("to", token);
            item.put("title", message.title() == null ? "" : message.title());
            item.put("body", message.body() == null ? "" : message.body());
            item.put("data", message.data() == null ? Map.of() : message.data());
            item.put("sound", "default");
            item.put("priority", "high");
            item.put("channelId", "irl_default");
            messages.add(item);
        }
        return json.writeValueAsString(messages);
    }
}
