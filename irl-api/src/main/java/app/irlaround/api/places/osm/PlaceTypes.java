package app.irlaround.api.places.osm;

import java.util.Map;
import java.util.Set;

/**
 * OSM tags to venue types (ids from irl.venue_types, V1004), the place kind, the per-city cap group and the type weight used
 * by the popularity score. The mapping table is documented in docs/irl/PLACES.md.
 */
public final class PlaceTypes {
    /** What a tag set means for us. {@code group} is the cap group: several types can share one cap. */
    public record Classified(String venueType, String kind, String group) { }

    /** Maximum places kept per city for each cap group; groups not listed here keep {@link #DEFAULT_CAP} per type. */
    public static final Map<String, Integer> CAPS = Map.of(
            "restaurants", 600, "cafes", 400, "nightlife", 250, "quick_bites", 150, "parks", 150);
    public static final int DEFAULT_CAP = 100;

    private static final Set<String> OUTDOOR = Set.of("park", "garden", "lake", "beach", "viewpoint", "trail");
    private static final Set<String> LANDMARK = Set.of("heritage", "other");

    /** Base weight of a type in [0, 1]: how much a typical place of that type matters to someone choosing where to go. */
    private static final Map<String, Double> WEIGHT = Map.ofEntries(
            Map.entry("mall", 0.70), Map.entry("amusement", 0.70), Map.entry("museum", 0.60), Map.entry("heritage", 0.45),
            Map.entry("park", 0.60), Map.entry("lake", 0.60), Map.entry("beach", 0.60), Map.entry("market", 0.60),
            Map.entry("viewpoint", 0.50), Map.entry("restaurant", 0.50), Map.entry("cafe", 0.50), Map.entry("brewery", 0.50),
            Map.entry("cinema", 0.50), Map.entry("theatre", 0.50), Map.entry("bar", 0.45), Map.entry("pub", 0.45),
            Map.entry("nightclub", 0.45), Map.entry("art_gallery", 0.45), Map.entry("garden", 0.45), Map.entry("trail", 0.40),
            Map.entry("bowling", 0.40), Map.entry("arcade", 0.40), Map.entry("street_food", 0.40), Map.entry("sports_venue", 0.35),
            Map.entry("bookstore", 0.35), Map.entry("dessert", 0.35), Map.entry("food_court", 0.35), Map.entry("coworking", 0.30),
            Map.entry("fast_food", 0.30), Map.entry("activity_centre", 0.30), Map.entry("other", 0.25));

    private PlaceTypes() { }

    public static double weight(String venueType) {
        return WEIGHT.getOrDefault(venueType, 0.25);
    }

    public static int cap(String group) {
        return CAPS.getOrDefault(group, DEFAULT_CAP);
    }

    public static String kind(String venueType) {
        if (OUTDOOR.contains(venueType)) return "outdoor";
        if (LANDMARK.contains(venueType)) return "landmark";
        return "venue";
    }

    /** Null when the tags are not a place we import. Order matters: amenity, craft, leisure, natural, tourism, historic, shop. */
    public static Classified classify(Map<String, String> tags) {
        String amenity = tags.get("amenity");
        if (amenity != null) {
            switch (amenity) {
                case "restaurant": return of("restaurant", "restaurants");
                case "cafe": return of("cafe", "cafes");
                case "fast_food": return of(streetFood(tags.get("cuisine")) ? "street_food" : "fast_food", "quick_bites");
                case "food_court": return of("food_court", "quick_bites");
                case "ice_cream": return of("dessert", "quick_bites");
                case "bar": return of("bar", "nightlife");
                case "pub": return of("yes".equals(tags.get("microbrewery")) ? "brewery" : "pub", "nightlife");
                case "biergarten": return of("pub", "nightlife");
                case "nightclub": return of("nightclub", "nightlife");
                case "theatre": return single("theatre");
                case "cinema": return single("cinema");
                case "arts_centre": return single("art_gallery");
                case "marketplace": return single("market");
                case "coworking_space": return single("coworking");
                default: break;
            }
        }
        if ("brewery".equals(tags.get("craft"))) return of("brewery", "nightlife");
        String leisure = tags.get("leisure");
        if (leisure != null) {
            switch (leisure) {
                case "park": return of("park", "parks");
                case "garden": return of("garden", "parks");
                case "nature_reserve": return single("trail");
                case "bowling_alley": return single("bowling");
                case "amusement_arcade", "miniature_golf", "trampoline_park": return single("arcade");
                case "sports_centre", "stadium": return single("sports_venue");
                case "water_park": return single("amusement");
                default: break;
            }
        }
        String natural = tags.get("natural");
        if ("beach".equals(natural)) return single("beach");
        if ("water".equals(natural) && oneOf(tags.get("water"), "lake", "reservoir")) return single("lake");
        String tourism = tags.get("tourism");
        if (tourism != null) {
            switch (tourism) {
                case "viewpoint": return single("viewpoint");
                case "museum": return single("museum");
                case "gallery": return single("art_gallery");
                case "zoo", "theme_park", "aquarium": return single("amusement");
                default: break;
            }
        }
        // Memorials are mostly statues and plaques, not somewhere to go; notable ones are also tagged as attractions (below).
        if (oneOf(tags.get("historic"), "fort", "monument", "castle", "archaeological_site")) return single("heritage");
        String shop = tags.get("shop");
        if (shop != null) {
            switch (shop) {
                case "ice_cream", "bakery": return of("dessert", "quick_bites");
                case "mall": return single("mall");
                case "books": return single("bookstore");
                default: break;
            }
        }
        if ("attraction".equals(tourism) && !oneOf(tags.get("memorial"), "statue", "bust", "plaque", "stone", "blue_plaque"))
            return tags.get("historic") != null ? single("heritage") : single("other");
        return null;
    }

    private static boolean oneOf(String value, String... options) {
        return value != null && Set.of(options).contains(value);
    }

    private static boolean streetFood(String cuisine) {
        if (cuisine == null) return false;
        String c = cuisine.toLowerCase(java.util.Locale.ROOT);
        return c.contains("street_food") || c.contains("chaat") || c.contains("pani_puri") || c.contains("vada_pav") || c.contains("street food");
    }

    private static Classified of(String venueType, String group) {
        return new Classified(venueType, kind(venueType), group);
    }

    private static Classified single(String venueType) {
        return of(venueType, venueType);
    }
}
