package app.irlaround.api.common;

import java.net.URI;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Input cleaning, slugs, random codes and validation shared by the controllers. */
public final class Text {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
    private static final String BASE32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Pattern CONTROL = Pattern.compile("[\\p{Cntrl}&&[^\n\t]]");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]{1,64}@[^\\s@]{1,190}\\.[^\\s@]{2,24}$");

    private Text() { }

    /** Trims, removes control characters and collapses runs of blank lines. Returns null for blank input. */
    public static String clean(String value) {
        if (value == null) return null;
        String cleaned = CONTROL.matcher(value.replace("\r\n", "\n").replace('\r', '\n')).replaceAll("")
                .replaceAll("\n{3,}", "\n\n").strip();
        return cleaned.isEmpty() ? null : cleaned;
    }

    public static String slug(String value, int max) {
        String ascii = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        String slug = ascii.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (slug.length() > max) slug = slug.substring(0, max).replaceAll("-+$", "");
        return slug.length() < 2 ? "plan" : slug;
    }

    public static String random(String alphabet, int length) {
        StringBuilder out = new StringBuilder(length);
        for (int i = 0; i < length; i++) out.append(alphabet.charAt(RANDOM.nextInt(alphabet.length())));
        return out.toString();
    }

    public static String slugSuffix() { return random(BASE36, 4); }
    public static String code(int length) { return random(BASE32, length); }

    public static byte[] bytes(int length) {
        byte[] out = new byte[length];
        RANDOM.nextBytes(out);
        return out;
    }

    public static int randomInt(int bound) { return RANDOM.nextInt(bound); }

    public static String email(String value) {
        String email = value == null ? "" : value.strip().toLowerCase(Locale.ROOT);
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) throw ApiException.invalid("email", "Enter a valid email address.");
        return email;
    }

    /** Only https URLs with a host are accepted. */
    public static String httpsUrl(String field, String value) {
        String url = clean(value);
        if (url == null) return null;
        if (url.length() > 500) throw ApiException.invalid(field, "The link is too long.");
        try {
            URI uri = URI.create(url);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null)
                throw ApiException.invalid(field, "Use a full https:// link.");
            return uri.toString();
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid(field, "Use a full https:// link.");
        }
    }

    public static String instagram(String value) {
        String handle = clean(value);
        if (handle == null) return null;
        if (handle.startsWith("@")) handle = handle.substring(1);
        if (!handle.matches("[A-Za-z0-9_.]{1,30}")) throw ApiException.invalid("instagramHandle", "Enter a valid Instagram username.");
        return handle;
    }

    /** Collects field errors so a form can show all of them at once. */
    public static final class Checks {
        private final Map<String, String> errors = new LinkedHashMap<>();

        public Checks require(boolean ok, String field, String message) {
            if (!ok) errors.putIfAbsent(field, message);
            return this;
        }

        public Checks length(String value, int min, int max, String field) {
            int length = value == null ? 0 : value.codePointCount(0, value.length());
            if (value == null && min == 0) return this;
            if (length < min || length > max)
                errors.putIfAbsent(field, length < min ? "Use at least " + min + " characters." : "Use at most " + max + " characters.");
            return this;
        }

        public void verify() {
            if (!errors.isEmpty()) throw ApiException.invalid(errors);
        }
    }

    public static Checks checks() { return new Checks(); }
}
