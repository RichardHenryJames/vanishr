package app.irlaround.api.search;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.UUID;
import app.irlaround.api.common.ApiException;

/** Opaque keyset cursor over (number, id) pairs: popularity or engagement score descending with the id as tiebreak. */
public final class Keyset {
    public record Key(double value, UUID id) { }

    private Keyset() { }

    public static String encode(double value, UUID id) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(("k|" + value + "|" + id).getBytes(StandardCharsets.UTF_8));
    }

    /** Null for no cursor; a validation error for anything that was not produced by {@link #encode}. */
    public static Key decode(String cursor) {
        if (cursor == null || cursor.isBlank()) return null;
        try {
            String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|", 3);
            if (parts.length != 3 || !parts[0].equals("k")) throw new IllegalArgumentException();
            double value = Double.parseDouble(parts[1]);
            if (Double.isNaN(value) || Double.isInfinite(value)) throw new IllegalArgumentException();
            return new Key(value, UUID.fromString(parts[2]));
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("cursor", "The page cursor is not valid.");
        }
    }
}
