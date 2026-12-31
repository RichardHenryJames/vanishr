package app.irlaround.api.common;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

/** Opaque cursors: keyset (time + id) for chronological lists and bounded offsets for ranked lists. */
public final class Cursors {
    public static final int DEFAULT_LIMIT = 20;
    public static final int MAX_LIMIT = 50;

    private Cursors() { }

    public record TimeKey(Instant time, String id) { }

    public record Page<T>(List<T> items, String nextCursor) { }

    public static int limit(Integer requested) {
        if (requested == null) return DEFAULT_LIMIT;
        return Math.max(1, Math.min(MAX_LIMIT, requested));
    }

    public static String encodeTime(Instant time, Object id) {
        return encode("t|" + time.getEpochSecond() + "|" + time.getNano() + "|" + id);
    }

    public static TimeKey decodeTime(String cursor) {
        if (cursor == null || cursor.isBlank()) return null;
        String[] parts = decode(cursor).split("\\|", 4);
        if (parts.length != 4 || !parts[0].equals("t")) throw ApiException.invalid("cursor", "The page cursor is not valid.");
        try {
            return new TimeKey(Instant.ofEpochSecond(Long.parseLong(parts[1]), Long.parseLong(parts[2])), parts[3]);
        } catch (RuntimeException e) {
            throw ApiException.invalid("cursor", "The page cursor is not valid.");
        }
    }

    public static TimeKey decodeTimeId(String cursor) {
        TimeKey key = decodeTime(cursor);
        if (key != null) UUID.fromString(key.id());
        return key;
    }

    public static String encodeOffset(int offset) {
        return encode("o|" + offset);
    }

    public static int decodeOffset(String cursor) {
        if (cursor == null || cursor.isBlank()) return 0;
        String value = decode(cursor);
        if (!value.startsWith("o|")) throw ApiException.invalid("cursor", "The page cursor is not valid.");
        try {
            int offset = Integer.parseInt(value.substring(2));
            if (offset < 0 || offset > 10_000) throw ApiException.invalid("cursor", "The page cursor is not valid.");
            return offset;
        } catch (NumberFormatException e) {
            throw ApiException.invalid("cursor", "The page cursor is not valid.");
        }
    }

    /** Keyset cursor on a unique text column; an empty string before the first page. */
    public static String encodeText(String value) {
        return encode("s|" + value);
    }

    public static String decodeText(String cursor) {
        if (cursor == null || cursor.isBlank()) return "";
        String value = decode(cursor);
        if (!value.startsWith("s|")) throw ApiException.invalid("cursor", "The page cursor is not valid.");
        return value.substring(2);
    }

    /** Builds a page from a query that fetched limit+1 rows. */
    public static <R, T> Page<T> page(List<R> rows, int limit, Function<R, String> cursorOf, Function<List<R>, List<T>> map) {
        boolean more = rows.size() > limit;
        List<R> shown = more ? rows.subList(0, limit) : rows;
        String next = more ? cursorOf.apply(shown.get(shown.size() - 1)) : null;
        return new Page<>(map.apply(shown), next);
    }

    private static String encode(String value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private static String decode(String cursor) {
        try {
            return new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("cursor", "The page cursor is not valid.");
        }
    }
}
