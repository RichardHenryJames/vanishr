package app.irlaround.api.notify;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Delivers a push message to device tokens. Implementations: no-op (default), FCM and Expo push (see docs/irl/BACKEND.md).
 * Never log tokens or message text.
 */
public interface PushSender {
    record Message(String title, String body, Map<String, String> data) { }

    /** Sends to the given tokens and returns the ones the provider reported as invalid so they can be disabled. */
    Set<String> send(List<String> tokens, Message message);

    boolean enabled();
}
