package app.irlaround.api.auth;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Development and test sender: keeps the latest code per address in a bounded in-memory buffer (oldest evicted first) and never
 * writes it to a log. Read through {@code GET /v1/dev/last-email-code}, which exists only when irl.mail.provider=console and
 * irl.production=false.
 */
public class ConsoleMailSender implements MailSender {
    static final int CAPACITY = 200;

    public record Sent(String code, Instant at) {
        @Override public String toString() { return "Sent[redacted]"; }
    }

    private final Clock clock;
    private final Map<String, Sent> latest = new LinkedHashMap<>(16, 0.75f, false) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Sent> eldest) {
            return size() > CAPACITY;
        }
    };

    public ConsoleMailSender(Clock clock) {
        this.clock = clock;
    }

    @Override
    public synchronized void sendLoginCode(String toEmail, String code) {
        String key = toEmail.toLowerCase(Locale.ROOT);
        latest.remove(key);
        latest.put(key, new Sent(code, clock.instant()));
    }

    public synchronized Optional<Sent> latest(String email) {
        return Optional.ofNullable(latest.get(email == null ? "" : email.strip().toLowerCase(Locale.ROOT)));
    }

    synchronized int size() {
        return latest.size();
    }
}
