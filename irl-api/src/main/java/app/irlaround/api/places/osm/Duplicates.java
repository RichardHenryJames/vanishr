package app.irlaround.api.places.osm;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import app.irlaround.api.common.Geo;

/**
 * Decides whether two places are the same one mapped twice: "Lalbagh Botanical Garden" and "Lalbagh Botanical Gardens", a park
 * drawn as an outline and again as a point, or "Koshy's" next to "Koshy's Restaurant". Shops must be next to each other (a chain
 * has many branches); parks, lakes and sights may be mapped hundreds of metres apart.
 */
public final class Duplicates {
    /** What a name is compared by: the strict key, the plural-free words and the word set. */
    public record Fingerprint(String key, String soft, Set<String> words) { }

    private static final double SHOP_METRES = 60, VENUE_METRES = 200, AREA_METRES = 400, BOX_MARGIN_METRES = 30, DESCRIPTOR_SHOP_METRES = 40;

    /** Words that describe rather than name: "Koshy's Restaurant" is "Koshy's", "Lalbagh Botanical Garden" is "Lalbagh". */
    private static final Set<String> DESCRIPTORS = Set.of("restaurant", "restaurants", "resturant", "cafe", "hotel", "veg", "pure", "family", "bar",
            "brewery", "cinema", "multiplex", "theatre", "theater", "mall", "botanical", "garden", "park", "lake", "beach", "fort", "temple", "mandir",
            "hindu", "museum", "palace", "memorial", "national", "zoological", "market", "stadium", "complex", "shopping", "sports", "of", "and");

    /** An explanation in brackets, as in "Nandan (West Bengal Film Centre)", is not part of the name. */
    private static final Pattern ASIDE = Pattern.compile("\\([^)]*\\)");

    private Duplicates() { }

    public static Fingerprint fingerprint(String full) {
        String bare = ASIDE.matcher(full).replaceAll(" ").strip();
        String name = bare.codePoints().anyMatch(Character::isLetter) ? bare : full;
        String folded = Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .toLowerCase(Locale.ROOT).replace("'", "").replace("’", "");
        Set<String> words = new LinkedHashSet<>();
        Arrays.stream(folded.split("[^\\p{L}\\p{M}\\p{N}]+")).filter(w -> !w.isEmpty() && !w.equals("the"))
                .map(w -> w.length() > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.substring(0, w.length() - 1) : w).forEach(words::add);
        return new Fingerprint(OsmCleaner.nameKey(name), transliteration(String.join("", words)), words);
    }

    /** Indian names are romanised in several ways: "Tippu"/"Tipu", "Bhawan"/"Bhavan", "Qila"/"Kila". */
    private static String transliteration(String key) {
        return key.replace('w', 'v').replace('q', 'k').replaceAll("([a-z])\\1+", "$1");
    }

    /** True when the two named places are one. {@code aBox}/{@code bBox} may be null (a point). */
    public static boolean same(Fingerprint a, String aType, double aLat, double aLng, Box aBox,
                               Fingerprint b, String bType, double bLat, double bLng, Box bBox) {
        boolean equal = a.key().equals(b.key()) || (!a.soft().isEmpty() && a.soft().equals(b.soft()));
        boolean descriptive = !equal && sameFamily(aType, bType) && describes(a.words(), b.words());
        if (!equal && !descriptive) return false;
        double metres = Geo.haversineKm(aLat, aLng, bLat, bLng) * 1000;
        double limit = Math.min(reach(aType), reach(bType));
        if (descriptive && limit == SHOP_METRES) limit = DESCRIPTOR_SHOP_METRES;
        if (metres <= limit) return true;
        boolean shops = reach(aType) == SHOP_METRES || reach(bType) == SHOP_METRES;
        return !shops && ((aBox != null && aBox.contains(bLat, bLng, BOX_MARGIN_METRES)) || (bBox != null && bBox.contains(aLat, aLng, BOX_MARGIN_METRES)));
    }

    /** One name is the other plus describing words only. */
    private static boolean describes(Set<String> a, Set<String> b) {
        Set<String> shorter = a.size() <= b.size() ? a : b, longer = shorter == a ? b : a;
        if (shorter.isEmpty() || !longer.containsAll(shorter) || shorter.stream().allMatch(DESCRIPTORS::contains)) return false;
        return longer.stream().filter(w -> !shorter.contains(w)).allMatch(DESCRIPTORS::contains);
    }

    private static boolean sameFamily(String a, String b) {
        return a.equals("other") || b.equals("other") || family(a).equals(family(b));
    }

    private static String family(String type) {
        return switch (type) {
            case "park", "garden" -> "green";
            case "restaurant", "cafe", "fast_food", "street_food", "dessert", "food_court" -> "food";
            case "bar", "pub", "brewery", "nightclub" -> "drinks";
            default -> type;
        };
    }

    private static double reach(String type) {
        return switch (type) {
            case "park", "garden", "lake", "beach", "trail", "viewpoint", "heritage", "amusement", "other" -> AREA_METRES;
            case "cinema", "theatre", "art_gallery", "museum", "market", "mall", "sports_venue" -> VENUE_METRES;
            default -> SHOP_METRES;
        };
    }
}
