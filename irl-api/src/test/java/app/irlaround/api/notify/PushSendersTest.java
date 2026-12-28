package app.irlaround.api.notify;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.coretest.ScriptedHttp;
import app.irlaround.api.net.HttpTransport;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** FCM, Expo and the composite, against a scripted HTTP layer: no network is touched. */
class PushSendersTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final PushSender.Message MESSAGE = new PushSender.Message("Meera is going", "Cafe Aroma, Saturday", Map.of("kind", "going", "id", "42"));

    private static List<String> tokens(String prefix, int count) {
        List<String> out = new ArrayList<>();
        for (int i = 0; i < count; i++) out.add(prefix + i);
        return out;
    }

    private static String fcmError(int code, String status, String errorCode, String field) {
        String detail = errorCode != null ? "{\"@type\":\"type.googleapis.com/google.firebase.fcm.v1.FcmError\",\"errorCode\":\"" + errorCode + "\"}"
                : "{\"@type\":\"type.googleapis.com/google.rpc.BadRequest\",\"fieldViolations\":[{\"field\":\"" + field + "\",\"description\":\"bad\"}]}";
        return "{\"error\":{\"code\":" + code + ",\"message\":\"The registration token is not a valid FCM registration token\",\"status\":\"" + status + "\",\"details\":[" + detail + "]}}";
    }

    // ------------------------------------------------------------------ FCM

    private FcmPushSender fcm(ScriptedHttp http, AtomicInteger tokenFetches) {
        return new FcmPushSender(http, JSON, "irl-around-test", () -> "access-" + tokenFetches.incrementAndGet());
    }

    @Test
    void fcmSendsAHighPriorityNotificationWithDataOnTheDefaultChannel() throws Exception {
        ScriptedHttp http = ScriptedHttp.always(200, "{\"name\":\"projects/x/messages/1\"}");
        Set<String> invalid = fcm(http, new AtomicInteger()).send(List.of("device-token-1"), MESSAGE);
        assertTrue(invalid.isEmpty());
        assertEquals(1, http.calls.size());
        var call = http.calls.get(0);
        assertEquals("https://fcm.googleapis.com/v1/projects/irl-around-test/messages:send", call.url());
        assertEquals("Bearer access-1", call.headers().get("Authorization"));
        JsonNode message = JSON.readTree(call.body()).get("message");
        assertEquals("device-token-1", message.get("token").asText());
        assertEquals("Meera is going", message.at("/notification/title").asText());
        assertEquals("Cafe Aroma, Saturday", message.at("/notification/body").asText());
        assertEquals("going", message.at("/data/kind").asText());
        assertEquals("42", message.at("/data/id").asText());
        assertEquals("irl_default", message.at("/android/notification/channel_id").asText());
        assertEquals("HIGH", message.at("/android/priority").asText());
        assertEquals("10", message.at("/apns/headers/apns-priority").asText());
    }

    @Test
    void fcmReportsDeadTokensAndKeepsGoing() {
        ScriptedHttp http = new ScriptedHttp(call -> {
            String token = JSON.readTree(call.body()).at("/message/token").asText();
            return switch (token) {
                case "gone" -> new HttpTransport.Response(404, fcmError(404, "NOT_FOUND", "UNREGISTERED", null));
                case "malformed" -> new HttpTransport.Response(400, fcmError(400, "INVALID_ARGUMENT", null, "message.token"));
                case "payload" -> new HttpTransport.Response(400, fcmError(400, "INVALID_ARGUMENT", null, "message.data").replace("The registration token is not a valid FCM registration token", "Data too big"));
                case "busy" -> new HttpTransport.Response(503, "{\"error\":{\"status\":\"UNAVAILABLE\"}}");
                case "denied" -> new HttpTransport.Response(403, "{\"error\":{\"status\":\"PERMISSION_DENIED\"}}");
                default -> new HttpTransport.Response(200, "{}");
            };
        });
        Set<String> invalid = fcm(http, new AtomicInteger()).send(List.of("ok-1", "gone", "payload", "busy", "malformed", "denied", "ok-2"), MESSAGE);
        assertEquals(Set.of("gone", "malformed"), invalid, "a bad payload or an outage must not disable anyone's device");
        assertEquals(7, http.calls.size(), "every token was tried");
    }

    @Test
    void fcmSendsInChunksOfAtMostFiveHundredTokens() {
        AtomicInteger fetches = new AtomicInteger();
        ScriptedHttp http = ScriptedHttp.always(200, "{}");
        fcm(http, fetches).send(tokens("t", 1201), MESSAGE);
        assertEquals(1201, http.calls.size());
        assertEquals(3, fetches.get(), "1201 tokens are three chunks of 500, 500 and 201");
        assertEquals("Bearer access-1", http.calls.get(0).headers().get("Authorization"));
        assertEquals("Bearer access-2", http.calls.get(500).headers().get("Authorization"));
        assertEquals("Bearer access-3", http.calls.get(1000).headers().get("Authorization"));
    }

    @Test
    void fcmSurvivesNetworkFailuresAndAMissingAccessToken() {
        ScriptedHttp offline = new ScriptedHttp(call -> { throw new IOException("offline"); });
        assertTrue(fcm(offline, new AtomicInteger()).send(tokens("t", 3), MESSAGE).isEmpty());
        assertEquals(3, offline.calls.size());
        ScriptedHttp http = ScriptedHttp.always(200, "{}");
        var noCredentials = new FcmPushSender(http, JSON, "irl-around-test", () -> { throw new IllegalStateException("no credentials"); });
        assertTrue(noCredentials.send(tokens("t", 3), MESSAGE).isEmpty());
        assertEquals(0, http.calls.size());
    }

    @Test
    void fcmNeedsAValidProjectId() {
        for (String bad : new String[]{null, "", "Has Spaces", "x", "UPPER"})
            assertThrows(IllegalStateException.class, () -> new FcmPushSender(ScriptedHttp.always(200, "{}"), JSON, bad, () -> "t"), String.valueOf(bad));
    }

    // ------------------------------------------------------------------ Expo

    private static String tickets(List<String> statuses) throws IOException {
        List<Map<String, Object>> data = new ArrayList<>();
        for (String status : statuses) {
            if (status.equals("ok")) data.add(Map.of("status", "ok", "id", "ticket"));
            else data.add(Map.of("status", "error", "message", "boom", "details", Map.of("error", status)));
        }
        return JSON.writeValueAsString(Map.of("data", data));
    }

    @Test
    void expiSendsBatchesOfOneHundredAndReportsDeviceNotRegistered() throws Exception {
        List<String> all = tokens("ExponentPushToken[", 250).stream().map(t -> t + "]").toList();
        ScriptedHttp http = new ScriptedHttp(call -> {
            JsonNode batch = JSON.readTree(call.body());
            List<String> statuses = new ArrayList<>();
            for (JsonNode item : batch) statuses.add(item.get("to").asText().endsWith("7]") ? "DeviceNotRegistered" : item.get("to").asText().endsWith("9]") ? "MessageRateExceeded" : "ok");
            return new HttpTransport.Response(200, tickets(statuses));
        });
        Set<String> invalid = new ExpoPushSender(http, JSON).send(all, MESSAGE);
        assertEquals(3, http.calls.size());
        List<Integer> sizes = new ArrayList<>();
        for (var call : http.calls) sizes.add(JSON.readTree(call.body()).size());
        assertEquals(List.of(100, 100, 50), sizes);
        assertEquals("https://exp.host/--/api/v2/push/send", http.calls.get(0).url());
        JsonNode first = JSON.readTree(http.calls.get(0).body()).get(0);
        assertEquals("ExponentPushToken[0]", first.get("to").asText());
        assertEquals("Meera is going", first.get("title").asText());
        assertEquals("Cafe Aroma, Saturday", first.get("body").asText());
        assertEquals("going", first.at("/data/kind").asText());
        assertEquals("irl_default", first.get("channelId").asText());
        assertEquals("high", first.get("priority").asText());
        Set<String> expected = new HashSet<>();
        for (String token : all) if (token.endsWith("7]")) expected.add(token);
        assertEquals(expected, invalid, "only DeviceNotRegistered disables a token");
        assertFalse(invalid.isEmpty());
    }

    @Test
    void expoIgnoresRejectedBatchesAndBrokenAnswers() {
        List<String> all = tokens("ExponentPushToken[", 150).stream().map(t -> t + "]").toList();
        ScriptedHttp rejected = ScriptedHttp.always(429, "slow down");
        assertTrue(new ExpoPushSender(rejected, JSON).send(all, MESSAGE).isEmpty());
        assertEquals(2, rejected.calls.size(), "the second batch is still attempted");
        assertTrue(new ExpoPushSender(ScriptedHttp.always(200, "not json"), JSON).send(all, MESSAGE).isEmpty());
        assertTrue(new ExpoPushSender(new ScriptedHttp(call -> { throw new IOException("offline"); }), JSON).send(all, MESSAGE).isEmpty());
    }

    @Test
    void expoRecognisesItsOwnTokens() {
        assertTrue(ExpoPushSender.accepts("ExponentPushToken[abc]"));
        assertTrue(ExpoPushSender.accepts("ExpoPushToken[abc]"));
        assertFalse(ExpoPushSender.accepts("fcm:abc"));
        assertFalse(ExpoPushSender.accepts(null));
    }

    // ------------------------------------------------------------------ composite

    @Test
    void theCompositeRoutesEachTokenToItsProvider() {
        List<String> toExpo = new ArrayList<>();
        List<String> toFcm = new ArrayList<>();
        PushSender expo = recording(toExpo, Set.of("ExponentPushToken[dead]"));
        PushSender fcm = recording(toFcm, Set.of("native-dead"));
        var composite = new CompositePushSender(fcm, expo);
        Set<String> invalid = composite.send(List.of("ExponentPushToken[a]", "native-1", "ExponentPushToken[dead]", "native-dead", "native-2"), MESSAGE);
        assertEquals(List.of("ExponentPushToken[a]", "ExponentPushToken[dead]"), toExpo);
        assertEquals(List.of("native-1", "native-dead", "native-2"), toFcm);
        assertEquals(Set.of("ExponentPushToken[dead]", "native-dead"), invalid);
        assertTrue(composite.enabled());
    }

    @Test
    void withoutFcmOnlyExpoTokensAreDelivered() {
        List<String> toExpo = new ArrayList<>();
        var composite = new CompositePushSender(null, recording(toExpo, Set.of()));
        assertTrue(composite.send(List.of("native-1", "ExponentPushToken[a]"), MESSAGE).isEmpty());
        assertEquals(List.of("ExponentPushToken[a]"), toExpo);
        assertTrue(composite.enabled());
        assertFalse(new CompositePushSender(null, null).enabled());
    }

    private static PushSender recording(List<String> received, Set<String> dead) {
        return new PushSender() {
            @Override public Set<String> send(List<String> tokens, Message message) {
                received.addAll(tokens);
                Set<String> invalid = new HashSet<>(tokens);
                invalid.retainAll(dead);
                return invalid;
            }

            @Override public boolean enabled() { return true; }
        };
    }

    // ------------------------------------------------------------------ logging and wiring

    @Test
    void sendersNeverLogTokensOrMessageText() {
        ch.qos.logback.classic.Logger root = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> captured = new ListAppender<>();
        captured.start();
        Level before = root.getLevel();
        root.setLevel(Level.ALL);
        root.addAppender(captured);
        try {
            ScriptedHttp failing = ScriptedHttp.always(500, "secret-device-token Meera is going");
            fcm(failing, new AtomicInteger()).send(List.of("secret-device-token"), MESSAGE);
            new ExpoPushSender(failing, JSON).send(List.of("ExponentPushToken[secret-device-token]"), MESSAGE);
            fcm(new ScriptedHttp(call -> { throw new IOException("secret-device-token"); }), new AtomicInteger()).send(List.of("secret-device-token"), MESSAGE);
        } finally {
            root.detachAppender(captured);
            root.setLevel(before);
        }
        assertFalse(captured.list.isEmpty(), "failures are logged");
        for (ILoggingEvent event : captured.list) {
            assertFalse(event.getFormattedMessage().contains("secret-device-token"), event.getFormattedMessage());
            assertFalse(event.getFormattedMessage().contains("Meera"), event.getFormattedMessage());
        }
    }

    @EnableConfigurationProperties(IrlProperties.class)
    static class Properties { }

    @Test
    void pushIsOffUntilEnabledAndThenDeliversExpoTokensEvenWithoutAFcmProject() {
        ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(Properties.class, PushConfig.class, NoopPushConfig.class)
                .withBean(HttpTransport.class, () -> ScriptedHttp.always(200, "{}")).withBean(ObjectMapper.class, ObjectMapper::new);
        runner.run(context -> assertFalse(context.getBean(PushSender.class).enabled(), "the default sender does nothing"));
        runner.withPropertyValues("irl.push.enabled=true").run(context -> {
            PushSender sender = context.getBean(PushSender.class);
            assertInstanceOf(CompositePushSender.class, sender);
            assertTrue(sender.enabled());
        });
        runner.withPropertyValues("irl.push.enabled=false").run(context -> assertFalse(context.getBean(PushSender.class).enabled()));
    }
}
