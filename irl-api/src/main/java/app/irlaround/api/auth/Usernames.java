package app.irlaround.api.auth;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import app.irlaround.api.common.Text;

/** Username rules (3 to 30 of a-z 0-9 _ .) and the generator used for new accounts. */
public final class Usernames {
    public static final Pattern VALID = Pattern.compile("[a-z0-9_.]{3,30}");
    private static final Set<String> RESERVED = Set.of("admin", "administrator", "root", "support", "help", "moderator", "mod", "staff",
            "irl", "irlaround", "system", "null", "undefined", "me", "api", "www", "deleted", "anonymous", "official", "team");

    private Usernames() { }

    public static boolean reserved(String username) {
        return RESERVED.contains(username) || username.startsWith("deleted_") || username.startsWith("deleted.");
    }

    /** Lowercase letters, digits, dots and underscores from a name, accents folded; empty when nothing usable remains. */
    public static String sanitize(String text) {
        if (text == null) return "";
        String ascii = Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT);
        String cleaned = ascii.replaceAll("[^a-z0-9_.]+", ".").replaceAll("\\.{2,}", ".").replaceAll("^[._]+|[._]+$", "");
        return cleaned.length() > 30 ? cleaned.substring(0, 30).replaceAll("[._]+$", "") : cleaned;
    }

    /** The first choice for a new account: the display name, else the part of the email before @, else "member". */
    public static String base(String displayName, String email) {
        String fromName = sanitize(displayName);
        if (fromName.length() >= 3) return fromName;
        String local = email == null ? "" : sanitize(email.substring(0, Math.max(0, email.indexOf('@'))).replaceAll("\\+.*$", ""));
        if (local.length() >= 3) return local;
        return "member";
    }

    /** Candidates to try in order: the base alone, then with 3 and 6 random digits, then a fully random fallback. */
    public static List<String> candidates(String base) {
        String trimmed = base.length() > 30 ? base.substring(0, 30) : base;
        return List.of(trimmed,
                withDigits(base, 3), withDigits(base, 3), withDigits(base, 4), withDigits(base, 4),
                withDigits(base, 6), withDigits(base, 6), "member" + Text.random("0123456789abcdefghjkmnpqrstuvwxyz", 10));
    }

    private static String withDigits(String base, int digits) {
        String stem = base.length() > 30 - digits ? base.substring(0, 30 - digits).replaceAll("[._]+$", "") : base;
        return stem + Text.random("0123456789", digits);
    }
}
