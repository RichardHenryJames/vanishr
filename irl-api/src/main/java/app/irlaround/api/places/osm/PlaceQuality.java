package app.irlaround.api.places.osm;

import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import app.irlaround.api.places.osm.OsmCleaner.Skip;

/**
 * Keeps out what OpenStreetMap maps but nobody would pick for a meet-up: nameless neighbourhood lawns, office "tech parks", gyms tagged
 * as sports centres, shops tagged as malls or markets, college auditoriums and places too small to be what they claim.
 */
final class PlaceQuality {
    private static final double SMALL_PARK = 3_000, SMALL_GARDEN = 2_000, SMALL_LAKE = 2_000, SMALL_UNCLASSED_LAKE = 10_000,
            SMALL_MALL = 600, LARGE_PARK = 20_000;

    /** Words that say what kind of place it is but not which one: a name made only of these identifies nothing. */
    private static final Set<String> GENERIC = Set.of("a", "amc", "amphitheater", "amphitheatre", "area", "association", "auditorium",
            "bakery", "bar", "bbmp", "block", "bmc", "building", "cafe", "cafeteria", "canteen", "cinema", "colony", "community", "complex",
            "corporation", "court", "dda", "fast", "food", "for", "garden", "gardens", "ghmc", "ground", "hall", "hmda", "hotel", "ka", "kids",
            "child", "childrens", "children", "lake", "library", "mall", "mandir", "market", "mc", "mcd", "mess", "municipal", "nana", "nani",
            "new", "nmmc", "no", "number", "of", "old", "open", "air", "park", "parks", "parking", "phase", "play", "playground", "point",
            "pmc", "public", "residents", "restaurant", "rwa", "s", "sector", "shop", "small", "stadium", "stage", "store", "tea", "temple",
            "the", "theatre", "theater", "tikona", "triangle", "welfare", "mini", "and", "senior", "citizen", "citizens", "stall", "juice",
            "centre", "center", "gate", "sports", "pub", "lounge", "kitchen");

    private static final Pattern OFFICE_PARK = PlaceTypes.words("(tech|it|software|business|industrial|logistics|technology) park");
    private static final Pattern HOUSING = PlaceTypes.words("society|apartments?|residency|villas?|township");
    private static final Pattern VENUE_HALL = PlaceTypes.words("auditorium|amphitheat(re|er)|function hall|convention|assembly");
    private static final Pattern NOT_A_MARKET = PlaceTypes.words("stores?|showroom|hotel|provisions?|agency|agencies|traders|enterprises|homemart|supermarket");
    private static final Pattern MARKET = PlaceTypes.words("market|bazaar|bazar|mandi|haat|peth|chowk|plaza|complex|marketplace");
    private static final Pattern NOT_A_BOOKSHOP = PlaceTypes.words("stationery|stationary|xerox|news agenc(y|ies)|tuition|tution|publications?|stores?|stall");
    private static final Pattern BOOKS = PlaceTypes.words("books?|bookshop|bookstore|booksellers?|bookhouse");
    private static final Pattern NOT_A_MALL = PlaceTypes.words("silks?|sarees?|textiles?|ceramics?|cermanic|clothing|fashion wear|suites|hotel|"
            + "big bazaar|star bazaar|reliance (mart|trends|digital|fresh|smart)|brand factory|westside|pantaloons|manyavar|d ?mart|supermarket|hypermarket");
    private static final Pattern GYM = PlaceTypes.words("gym|gymnasium|fitness|workout|yoga|slimming|zumba|aerobics|store|showroom");
    private static final Pattern SPORTS_GROUND = PlaceTypes.words("stadium|arena|sports complex|court|courts|turf|academy|club");

    private PlaceQuality() { }

    /** Why a classified, named place is still left out, or null to keep it. */
    static Skip reject(String venueType, String name, Map<String, String> tags, Box box) {
        boolean notable = PlaceTypes.notable(tags);
        if (!notable && generic(name) && !(box != null && box.areaSquareMetres() >= LARGE_PARK && isGreen(venueType))) return Skip.GENERIC_NAME;
        double area = box == null ? Double.NaN : box.areaSquareMetres();
        switch (venueType) {
            case "park", "garden" -> {
                if (OFFICE_PARK.matcher(name).find()) return Skip.NOT_A_HANGOUT;
                if (!notable && HOUSING.matcher(name).find() && !(area >= LARGE_PARK)) return Skip.NOT_A_HANGOUT;
                String kind = tags.get("garden:type");
                if (!notable && ("residential".equals(kind) || "private".equals(kind))) return Skip.NOT_A_HANGOUT;
                if (!notable && !tags.containsKey("website") && area < (venueType.equals("park") ? SMALL_PARK : SMALL_GARDEN)) return Skip.TOO_SMALL;
            }
            case "lake" -> {
                boolean classed = tags.get("water") != null && Set.of("lake", "reservoir").contains(tags.get("water"));
                if (!notable && area < (classed ? SMALL_LAKE : SMALL_UNCLASSED_LAKE)) return Skip.TOO_SMALL;
            }
            case "mall" -> {
                if (NOT_A_MALL.matcher(name).find()) return Skip.NOT_A_HANGOUT;
                if (!notable && area < SMALL_MALL) return Skip.TOO_SMALL;
            }
            case "market" -> {
                if (NOT_A_MARKET.matcher(name).find() && !MARKET.matcher(name).find()) return Skip.NOT_A_HANGOUT;
            }
            case "bookstore" -> {
                if (NOT_A_BOOKSHOP.matcher(name).find() && !BOOKS.matcher(name).find()) return Skip.NOT_A_HANGOUT;
            }
            case "sports_venue" -> {
                if (GYM.matcher(name).find() && !SPORTS_GROUND.matcher(name).find()) return Skip.NOT_A_HANGOUT;
            }
            case "theatre" -> {
                if (!notable && !tags.containsKey("website") && VENUE_HALL.matcher(name).find()) return Skip.NOT_A_HANGOUT;
            }
            default -> { }
        }
        return null;
    }

    /** "BBMP Park", "Children's Park", "Sector 12 Park", "Auditorium 2": only generic words, numbers and single letters. */
    static boolean generic(String name) {
        String[] words = name.toLowerCase(Locale.ROOT).replace("'", "").replace("’", "").split("[^\\p{L}\\p{M}\\p{N}]+");
        return Arrays.stream(words).filter(w -> !w.isEmpty()).allMatch(w -> GENERIC.contains(w) || w.length() == 1 || w.matches("\\d+[a-z]?|[ivx]+"));
    }

    private static boolean isGreen(String venueType) {
        return venueType.equals("park") || venueType.equals("garden");
    }
}
