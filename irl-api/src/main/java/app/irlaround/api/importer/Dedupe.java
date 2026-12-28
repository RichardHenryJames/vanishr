package app.irlaround.api.importer;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;

/**
 * The duplicate rule from docs/irl/API.md: sha1(lower(title without punctuation) | date of starts_at in the city's time zone |
 * venue id, or the location rounded to 3 decimals, about 110 m). Letters and digits of any script are kept (Devanagari
 * combining marks included); undated suggestions use "undated".
 */
public final class Dedupe {
    private Dedupe() { }

    public static String key(String title, Instant startsAt, ZoneId zone, UUID venueId, Double lat, Double lng) {
        String normalised = (title == null ? "" : title).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{M}\\p{N}\\s]", "")
                .replaceAll("\\s+", " ").strip();
        String date = startsAt == null ? "undated" : startsAt.atZone(zone).toLocalDate().toString();
        String place = venueId != null ? venueId.toString() : lat != null && lng != null ? String.format(Locale.ROOT, "%.3f,%.3f", lat, lng) : "none";
        return HexFormat.of().formatHex(sha1((normalised + "|" + date + "|" + place).getBytes(StandardCharsets.UTF_8)));
    }

    private static byte[] sha1(byte[] value) {
        try {
            return java.security.MessageDigest.getInstance("SHA-1").digest(value);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
