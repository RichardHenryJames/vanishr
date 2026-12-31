package app.irlaround.api.places.osm;

import java.net.URI;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import app.irlaround.api.common.Geo;
import app.irlaround.api.places.osm.CityArea.Candidate;

/**
 * Turns one OSM object into a place we are willing to show, or says why not. Pure functions, no database, so the rules are
 * easy to test with a recorded Overpass response. Privacy: phone numbers and email addresses are never read, and anything that
 * looks like one is scrubbed from the free-text fields.
 */
public final class OsmCleaner {
    public enum Skip { NO_NAME, NOT_A_PLACE, CLOSED_OR_PRIVATE, OUTSIDE_AREA, BAD_COORDINATES, GENERIC_NAME, TOO_SMALL, NOT_A_HANGOUT }

    public record Result(Candidate candidate, Skip skip) {
        static Result ok(Candidate candidate) { return new Result(candidate, null); }
        static Result skipped(Skip skip) { return new Result(null, skip); }
    }

    // The joiners U+200C and U+200D stay: Devanagari, Bengali and the south Indian scripts need them for correct conjuncts.
    private static final Pattern INVISIBLE = Pattern.compile("[\\p{Cntrl}\\u200B\\u200E\\u200F\\u2028\\u2029\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]");
    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+");
    private static final Pattern PHONE = Pattern.compile("(?<![\\w])\\+?\\d[\\d\\s().-]{6,}\\d(?![\\w])");
    private static final Pattern URL_IN_TEXT = Pattern.compile("(?i)\\b(?:https?://|www\\.)\\S+");
    /** "Maya CINEMA -CLOSED", "Cafe X (closed)", "permanently closed": mappers often note closures in the name. */
    private static final Pattern CLOSED_NAME = Pattern.compile("(?i)\\b(permanently closed|closed down|shut down)\\b|[-–(\\[]\\s*closed\\s*[)\\]]?\\s*$");
    private static final double RADIUS_TOLERANCE_KM = 0.25;

    private final Map<String, String> categoryByType;

    /** @param categoryByType venue type id to its category id (irl.venue_types.category_id); types without one map to no category. */
    public OsmCleaner(Map<String, String> categoryByType) {
        this.categoryByType = categoryByType;
    }

    public Result clean(OsmElement element, CityArea city) {
        Map<String, String> tags = element.tags();
        if (Double.isNaN(element.lat()) || Double.isNaN(element.lon()) || Math.abs(element.lat()) > 90 || Math.abs(element.lon()) > 180
                || (element.lat() == 0 && element.lon() == 0)) return Result.skipped(Skip.BAD_COORDINATES);
        PlaceTypes.Classified type = PlaceTypes.classify(tags);
        if (type == null) return Result.skipped(Skip.NOT_A_PLACE);
        if (closedOrPrivate(tags)) return Result.skipped(Skip.CLOSED_OR_PRIVATE);

        String english = text(tags.get("name:en"), 120);
        String local = text(tags.get("name"), 120);
        String name = english != null ? english : local;
        if (name == null || name.codePointCount(0, name.length()) < 2 || name.codePoints().noneMatch(Character::isLetter)) {
            return Result.skipped(Skip.NO_NAME);
        }
        if (Geo.haversineKm(city.lat(), city.lng(), element.lat(), element.lon()) > city.radiusKm() + RADIUS_TOLERANCE_KM) {
            return Result.skipped(Skip.OUTSIDE_AREA);
        }
        Skip rejected = PlaceQuality.reject(type.venueType(), name, tags, element.box());
        if (rejected != null) return Result.skipped(rejected);

        String otherName = null;
        if (english != null && local != null && !local.equalsIgnoreCase(english)) otherName = local;
        else if (otherName == null) {
            String hindi = text(tags.get("name:hi"), 120);
            if (hindi != null && !hindi.equalsIgnoreCase(name)) otherName = hindi;
        }
        String description = join(" · ", text(first(tags, "description:en", "description"), 300), otherName);

        List<String> categories = new ArrayList<>();
        String category = categoryByType.get(type.venueType());
        if (category != null) categories.add(category);

        double richness = Popularity.richness(tags, element.tagCount());
        double score = Popularity.score(richness, type.venueType());
        // Six decimals (about 0.1 m): events copy their venue's position at that precision and compare it on every reload.
        Candidate candidate = new Candidate(element.ref(), name, description, type.venueType(), type.kind(), type.group(), List.copyOf(categories),
                Geo.round(element.lat()), Geo.round(element.lon()), cuisine(tags.get("cuisine")), text(tags.get("opening_hours"), 200), address(tags),
                locality(tags), website(first(tags, "website", "contact:website")), element.tagCount(), richness, score, element.box());
        return Result.ok(candidate);
    }

    static boolean closedOrPrivate(Map<String, String> tags) {
        for (String key : List.of("disused", "abandoned", "demolished", "razed")) {
            String value = tags.get(key);
            if (value != null && !value.equalsIgnoreCase("no")) return true;
        }
        for (String key : List.of("name", "name:en")) {
            String value = tags.get(key);
            if (value != null && CLOSED_NAME.matcher(value).find()) return true;
        }
        String hours = tags.get("opening_hours");
        if (hours != null && (hours.strip().equalsIgnoreCase("closed") || hours.strip().equalsIgnoreCase("off"))) return true;
        String access = tags.get("access");
        return access != null && (access.equalsIgnoreCase("private") || access.equalsIgnoreCase("no"));
    }

    /** Control and invisible characters removed, whitespace collapsed, emails, phone numbers and links scrubbed. */
    public static String text(String value, int max) {
        if (value == null) return null;
        String cleaned = INVISIBLE.matcher(value).replaceAll(" ");
        cleaned = EMAIL.matcher(cleaned).replaceAll(" ");
        cleaned = URL_IN_TEXT.matcher(cleaned).replaceAll(" ");
        cleaned = PHONE.matcher(cleaned).replaceAll(" ");
        cleaned = cleaned.replaceAll("\\s+", " ").strip();
        if (cleaned.isEmpty()) return null;
        if (cleaned.codePointCount(0, cleaned.length()) > max) {
            cleaned = cleaned.substring(0, cleaned.offsetByCodePoints(0, max)).strip();
        }
        return cleaned.isEmpty() ? null : cleaned;
    }

    private static String first(Map<String, String> tags, String... keys) {
        for (String key : keys) {
            String value = tags.get(key);
            if (value != null && !value.isBlank()) return value;
        }
        return null;
    }

    private static String join(String separator, String... parts) {
        List<String> present = new ArrayList<>();
        for (String part : parts) if (part != null && !part.isBlank()) present.add(part);
        return present.isEmpty() ? null : String.join(separator, present);
    }

    static String cuisine(String raw) {
        String cleaned = text(raw, 120);
        if (cleaned == null) return null;
        List<String> out = new ArrayList<>();
        for (String part : cleaned.split("[;,]")) {
            String word = part.strip().replace('_', ' ').toLowerCase(Locale.ROOT);
            if (word.isEmpty()) continue;
            StringBuilder title = new StringBuilder();
            for (String piece : word.split(" ")) {
                if (piece.isEmpty()) continue;
                if (title.length() > 0) title.append(' ');
                title.append(Character.toUpperCase(piece.charAt(0))).append(piece.substring(1));
            }
            if (!out.contains(title.toString())) out.add(title.toString());
            if (out.size() == 3) break;
        }
        return out.isEmpty() ? null : String.join(", ", out);
    }

    static String locality(Map<String, String> tags) {
        return text(first(tags, "addr:suburb", "addr:neighbourhood", "addr:locality", "addr:place"), 80);
    }

    /** "Tower B, 12, MG Road, Bengaluru 560001": only built when there is something more specific than the city. */
    static String address(Map<String, String> tags) {
        String street = text(tags.get("addr:street"), 100);
        String number = text(tags.get("addr:housenumber"), 30);
        String house = text(tags.get("addr:housename"), 60);
        if (street == null && number == null && house == null) return null;
        String city = text(tags.get("addr:city"), 60);
        String postcode = text(tags.get("addr:postcode"), 12);
        String cityLine = join(" ", city, postcode);
        return text(join(", ", house, number, street, cityLine), 200);
    }

    /** Only https links to a real host, without credentials and not longer than the database column allows. */
    static String website(String raw) {
        String value = raw == null ? null : raw.strip();
        if (value == null || value.length() > 200 || !value.regionMatches(true, 0, "https://", 0, 8) || INVISIBLE.matcher(value).find()) return null;
        try {
            URI uri = URI.create(value);
            if (uri.getHost() == null || uri.getHost().indexOf('.') < 0 || uri.getUserInfo() != null) return null;
            return value;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** Lower-case letters and digits only, Latin accents removed, a leading "the" dropped: the key duplicates are matched on. */
    public static String nameKey(String name) {
        String folded = Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("\\p{InCombiningDiacriticalMarks}+", "").toLowerCase(Locale.ROOT);
        // Vowel signs of Indic scripts are marks too and must stay, or different names would collapse into one.
        String key = folded.replaceAll("[^\\p{L}\\p{M}\\p{N}]+", "");
        return key.startsWith("the") && key.length() > 6 ? key.substring(3) : key;
    }

    public static Optional<String> slugBase(String name) {
        String ascii = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        String slug = ascii.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        return slug.length() < 2 ? Optional.empty() : Optional.of(slug);
    }
}
