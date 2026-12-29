package app.irlaround.api.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import app.irlaround.api.IrlProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Sign-in for Google Play and App Store reviewers, who cannot receive emailed codes: one configured address signs in with a
 * static 6-digit code. Off unless both irl.review.email and irl.review.code are set; meant to be set only while a review runs.
 * Ten wrong codes within an hour lock the address for an hour (held in memory, like the other limits of this single instance).
 */
@Component
public class ReviewAccess {
    static final int MAX_FAILURES = 10;
    static final Duration WINDOW = Duration.ofHours(1);
    private static final Logger log = LoggerFactory.getLogger(ReviewAccess.class);

    private final String email;
    private final byte[] code;
    private final Clock clock;
    private Instant windowEnds = Instant.MIN;
    private Instant lockedUntil = Instant.MIN;
    private int failures;

    public ReviewAccess(IrlProperties properties, Clock clock) {
        String address = properties.review().email().strip().toLowerCase(Locale.ROOT);
        String secret = properties.review().code().strip();
        boolean enabled = !address.isEmpty() && !secret.isEmpty();
        this.email = enabled ? address : null;
        this.code = secret.getBytes(StandardCharsets.UTF_8);
        this.clock = clock;
        if (enabled) log.warn("Store-review sign-in is enabled. Unset IRL_REVIEW_EMAIL and IRL_REVIEW_CODE when the review is over.");
    }

    /** @param normalised an address as returned by {@code Text.email} */
    public boolean covers(String normalised) {
        return email != null && email.equals(normalised);
    }

    /** True when the code is right and the address is not locked. Only meaningful for an address that {@link #covers} accepts. */
    public synchronized boolean accept(String presented) {
        Instant now = clock.instant();
        if (email == null || now.isBefore(lockedUntil)) return false;
        if (MessageDigest.isEqual(code, presented.getBytes(StandardCharsets.UTF_8))) return true;
        if (!now.isBefore(windowEnds)) {
            windowEnds = now.plus(WINDOW);
            failures = 0;
        }
        if (++failures >= MAX_FAILURES) {
            lockedUntil = now.plus(WINDOW);
            windowEnds = Instant.MIN;
            log.warn("Store-review sign-in is locked for an hour after too many wrong codes.");
        }
        return false;
    }

    /** Forgets failed attempts (tests). */
    public synchronized void reset() {
        windowEnds = Instant.MIN;
        lockedUntil = Instant.MIN;
        failures = 0;
    }
}
