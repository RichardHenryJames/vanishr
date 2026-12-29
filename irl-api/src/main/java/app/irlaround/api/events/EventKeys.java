package app.irlaround.api.events;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.Instant;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;
import app.irlaround.api.common.Text;

/** Slugs and the duplicate-detection key, shared by event creation and ingestion. */
public final class EventKeys {
    private EventKeys() { }

    /** kebab-case of the ASCII part of the title (max 60), or "event" when nothing is left (for example a Hindi title). */
    public static String slugBase(String title) {
        String ascii = Normalizer.normalize(title == null ? "" : title, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        String slug = ascii.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (slug.length() > 60) slug = slug.substring(0, 60).replaceAll("-+$", "");
        return slug.length() < 2 ? "event" : slug;
    }

    public static String slugCandidate(String title) {
        return slugBase(title) + "-" + Text.slugSuffix();
    }

    /** A slug unused in the city: base plus four random base36 characters, retried, then a UUID fragment. */
    public static String uniqueSlug(app.irlaround.api.common.Db db, UUID cityId, String title) {
        for (int attempt = 0; attempt < 8; attempt++) {
            String slug = slugCandidate(title);
            if (!db.exists("SELECT 1 FROM irl.events WHERE city_id = :c AND slug = :s", app.irlaround.api.common.Db.p("c", cityId, "s", slug))) return slug;
        }
        return slugBase(title) + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    /** Lower-cased title without punctuation and extra spaces (letters in any script are kept). */
    public static String normaliseTitle(String title) {
        String folded = Normalizer.normalize(title == null ? "" : title, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        return folded.replaceAll("[^\\p{L}\\p{N}\\p{M}\\s]", "").replaceAll("\\s+", " ").strip();
    }

    /** sha1(title | local date | venue id or location rounded to 3 decimals). */
    public static String dedupeKey(String title, Instant startsAt, ZoneId zone, UUID venueId, Double lat, Double lng) {
        String date = startsAt == null ? "none" : startsAt.atZone(zone).toLocalDate().toString();
        String place = venueId != null ? venueId.toString()
                : lat != null && lng != null ? String.format(Locale.ROOT, "%.3f,%.3f", lat, lng) : "none";
        try {
            byte[] hash = MessageDigest.getInstance("SHA-1").digest((normaliseTitle(title) + "|" + date + "|" + place).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
