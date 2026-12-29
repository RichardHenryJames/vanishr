package app.irlaround.api.notify;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Sends each token through the provider it belongs to: Expo tokens to Expo, everything else to FCM (when configured). */
public class CompositePushSender implements PushSender {
    private final PushSender fcm;
    private final PushSender expo;

    /** @param fcm null when no FCM project is configured */
    public CompositePushSender(PushSender fcm, PushSender expo) {
        this.fcm = fcm;
        this.expo = expo;
    }

    @Override
    public boolean enabled() {
        return (fcm != null && fcm.enabled()) || (expo != null && expo.enabled());
    }

    @Override
    public Set<String> send(List<String> tokens, Message message) {
        List<String> expoTokens = new ArrayList<>();
        List<String> nativeTokens = new ArrayList<>();
        for (String token : tokens) (ExpoPushSender.accepts(token) ? expoTokens : nativeTokens).add(token);
        Set<String> invalid = new HashSet<>();
        if (!expoTokens.isEmpty() && expo != null) invalid.addAll(expo.send(expoTokens, message));
        if (!nativeTokens.isEmpty() && fcm != null) invalid.addAll(fcm.send(nativeTokens, message));
        return invalid;
    }
}
