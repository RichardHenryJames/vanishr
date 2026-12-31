package app.irlaround.api.places.osm;

import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * OSM tags to venue types (ids from irl.venue_types, V1004), the place kind, the per-city cap group and the type weight used
 * by the popularity score. One tag is not trusted on its own: a "restaurant" that brews beer, sells sweets or only serves coffee
 * is filed as what it is, and tourist attractions are filed by what their name says they are. The mapping is documented in
 * docs/irl/PLACES.md.
 */
public final class PlaceTypes {
    /** What a tag set means for us. {@code group} is the cap group: several types can share one cap. */
    public record Classified(String venueType, String kind, String group) { }

    /** Maximum places kept per city for each cap group; groups not listed here keep {@link #DEFAULT_CAP} per type. */
    public static final Map<String, Integer> CAPS = Map.of(
            "restaurants", 1200, "cafes", 800, "nightlife", 400, "quick_bites", 500, "parks", 400, "heritage", 300);
    public static final int DEFAULT_CAP = 200;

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
            Map.entry("fast_food", 0.30), Map.entry("activity_centre", 0.30), Map.entry("comedy_club", 0.45),
            Map.entry("live_music", 0.45), Map.entry("other", 0.25));

    private static final Set<String> DESSERT_CUISINES = Set.of("ice_cream", "sweets", "sweet", "dessert", "desserts", "cake", "cakes",
            "mithai", "donut", "doughnut", "frozen_yogurt", "waffle", "waffles", "kulfi", "gelato");
    private static final Set<String> CAFE_CUISINES = Set.of("coffee_shop", "coffee", "tea", "tea_shop", "chai");
    private static final Set<String> HERITAGE = Set.of("fort", "monument", "castle", "archaeological_site", "temple", "tomb", "ruins",
            "city_gate", "stepwell", "palace", "church", "mosque", "monastery");
    private static final Set<String> NOT_LAKE_WATER = Set.of("river", "canal", "stream", "drain", "wastewater", "pool", "swimming_pool",
            "lock", "fountain", "reflecting_pool", "moat", "ditch", "fish_pass", "oxbow");

    private static final Pattern SWEETS = words("sweets?|mithai\\w*|ice ?creams?|gelato|gelateria|creamery|kulfi\\w*|misthan(na)?|halwai");
    private static final Pattern MEALS = words("restaurant|dhaba|biryani|kitchen|family|bhavan|bhawan|meals|tiffin|pizza|cafe|coffee|bar");
    private static final Pattern BREWERY = words("brewery|brewpub|brew ?pub|microbrewery|brewhouse|brewing|taproom|brewworks|breworks");
    private static final Pattern COFFEE = words("coffee|tea|chai|kaapi|kapi");
    private static final Pattern LIQUOR_SHOP = words("wine ?shop|wines|liquor|beer ?shop|daru|toddy|wine ?mart");
    private static final Pattern DRINKING = words("bar|pub|lounge|kitchen|restaurant|bistro|tavern|club");
    private static final Pattern STREET_FOOD = words("chaat|chat ?corner|pani ?puri|golgappa|gol ?gappa|bhel\\w*|pav ?bhaji|vada ?pav|kathi ?roll|momos?|food ?street|khau ?gall?i");
    private static final Pattern CINEMA = words("cinemas?|talkies|multiplex|pvr|inox|cinepolis|miraj|imax");
    private static final Pattern LAKE = words("lake|talab|talav|talaab|tank|sagar|kere|cheruvu|eri|jheel|jhil|sarovar|sarobar|lagoon|bandh|pukur|taal");
    private static final Pattern WATER_TREATMENT = words("sewage|treatment|stp|effluent|swimming|pool|sump|drain");
    private static final Pattern NOT_AN_ATTRACTION = words("circle|junction|jn|estate|industr\\w*|pvt|ltd|limited|chemicals?|engineering|flag|guest ?house|shop|store|"
            + "logo|feeder|sign ?board|idol|statue|bust|bus ?stop|station|hotel|resort|farm ?house|apartments?|society|school|college|office|gate ?(no\\.? ?)?\\d+|chawl|phase|sector");
    private static final Pattern STATUE_LIKE = words("statue|bust|chawl|chowk|circle|jamat ?(khana|hall)|flag|plaque|pratima|murti");
    private static final Pattern PLACE_OF_WORSHIP = words("temple|mandir|masjid|mosque|church|cathedral|basilica|gurud?wara|dargah|math|mutt|ashram|monastery|derasar|jinalaya|devasthan\\w*|kovil|koil|gudi|synagogue");
    private static final Pattern MONUMENT_WORDS = words("fort|palace|tomb|baoli|baori|bawdi|vav|stepwell|gate|darwaza|haveli|caves?|memorial|samadhi|minar|mahal|ruins|stupa|qila|kila|burj|maqbara|rauza|roza|chhatri");
    private static final Pattern NATURE_WORDS = words("falls|waterfalls?|sanctuary|forest|trek|trail|hills?|peak");
    private static final Pattern VIEWPOINT_WORDS = words("view ?point|sunset point|sunrise point|hill ?top|view");
    private static final Pattern GARDEN_WORDS = words("garden|udyan|uddyan|vatika|baug|bagh");
    private static final Pattern AMUSEMENT_WORDS = words("zoo|aquarium|amusement|water ?park|fun ?world|snow ?world|theme ?park");
    private static final Pattern MUSEUM_WORDS = words("museum|sangrahalaya|planetarium|science centre|science center");
    private static final Pattern COMEDY_VENUE = words("comedy (club|theatre|theater|store|house|bar|cafe)|laugh store");
    private static final Set<String> COMEDY_HOSTS = Set.of("theatre", "arts_centre", "bar", "pub", "nightclub", "cafe", "restaurant");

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
        String name = name(tags);
        String amenity = tags.get("amenity");
        if (amenity != null) {
            if (COMEDY_HOSTS.contains(amenity) && (COMEDY_VENUE.matcher(name).find() || tags.getOrDefault("theatre:genre", "").contains("comedy"))) {
                return single("comedy_club");
            }
            switch (amenity) {
                case "music_venue": return single("live_music");
                case "restaurant": return eatery("restaurant", "restaurants", tags, name);
                case "cafe": return eatery("cafe", "cafes", tags, name);
                case "fast_food": return eatery("fast_food", "quick_bites", tags, name);
                case "food_court": return of("food_court", "quick_bites");
                case "ice_cream": return of("dessert", "quick_bites");
                case "bar", "pub", "biergarten": return drinks(amenity, tags, name);
                case "nightclub": return of("nightclub", "nightlife");
                case "theatre": return CINEMA.matcher(name).find() ? single("cinema") : single("theatre");
                case "cinema": return single("cinema");
                case "arts_centre": return single("art_gallery");
                case "marketplace": return single("market");
                case "coworking_space": return single("coworking");
                case "place_of_worship":
                    return notable(tags) || tags.containsKey("historic") || "attraction".equals(tags.get("tourism")) ? single("heritage") : null;
                default: break;
            }
        }
        if ("brewery".equals(tags.get("craft"))) return of("brewery", "nightlife");
        String leisure = tags.get("leisure");
        if (leisure != null) {
            switch (leisure) {
                case "park": return of("park", "parks");
                case "garden": return single("garden");
                case "nature_reserve": return single("trail");
                case "bowling_alley": return single("bowling");
                case "amusement_arcade", "miniature_golf", "trampoline_park": return single("arcade");
                case "escape_game", "hackerspace": return single("activity_centre");
                case "sports_centre", "stadium", "track":
                    if (activitySport(tags.get("sport"))) return single("activity_centre");
                    if (!leisure.equals("track")) return single("sports_venue");
                    break;
                case "water_park": return single("amusement");
                default: break;
            }
        }
        if ("waterfall".equals(tags.get("waterway")) || "waterfall".equals(tags.get("natural"))) return single("trail");
        String natural = tags.get("natural");
        if ("beach".equals(natural)) return single("beach");
        if ("water".equals(natural)) {
            String water = tags.get("water");
            if (oneOf(water, "lake", "reservoir")) return single("lake");
            boolean namedLake = (water == null || !NOT_LAKE_WATER.contains(water)) && LAKE.matcher(name).find() && !WATER_TREATMENT.matcher(name).find();
            return namedLake ? single("lake") : null;
        }
        String boundary = tags.get("boundary");
        if ("national_park".equals(boundary) || ("protected_area".equals(boundary) && NATURE_WORDS.matcher(name).find())) return single("trail");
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
        String historic = tags.get("historic");
        if (historic != null && HERITAGE.contains(historic)) {
            return STATUE_LIKE.matcher(name).find() && !notable(tags) ? null : single("heritage");
        }
        String shop = tags.get("shop");
        if (shop != null) {
            switch (shop) {
                case "ice_cream", "bakery", "pastry", "confectionery": return of("dessert", "quick_bites");
                case "mall": return single("mall");
                case "books": return single("bookstore");
                default: break;
            }
        }
        if ("attraction".equals(tourism)) return attraction(tags, name);
        if (historic != null && !historic.equals("memorial") && notable(tags)) return single("heritage");
        return null;
    }

    /** Restaurants, cafes and quick bites, minus the breweries, sweet shops and coffee houses among them. */
    private static Classified eatery(String base, String group, Map<String, String> tags, String name) {
        if (brews(tags, name)) return of("brewery", "nightlife");
        if ("amusement_arcade".equals(tags.get("leisure"))) return single("arcade");
        String shop = tags.get("shop");
        boolean sweetShop = oneOf(shop, "confectionery", "ice_cream") || (!base.equals("cafe") && oneOf(shop, "bakery", "pastry"));
        if (sweetShop || onlyCuisine(tags, DESSERT_CUISINES) || (SWEETS.matcher(name).find() && !MEALS.matcher(name).find())) {
            return of("dessert", "quick_bites");
        }
        if (base.equals("restaurant") && onlyCuisine(tags, CAFE_CUISINES)) return of("cafe", "cafes");
        if (base.equals("fast_food") && (streetFood(tags.get("cuisine")) || STREET_FOOD.matcher(name).find())) return of("street_food", group);
        return of(base, group);
    }

    /** Bars and pubs; a "wine shop" tagged as a bar is a liquor store, not somewhere to sit. */
    private static Classified drinks(String amenity, Map<String, String> tags, String name) {
        if (LIQUOR_SHOP.matcher(name).find() && !DRINKING.matcher(name).find()) return null;
        if (brews(tags, name)) return of("brewery", "nightlife");
        return of(amenity.equals("bar") ? "bar" : "pub", "nightlife");
    }

    private static boolean brews(Map<String, String> tags, String name) {
        return "yes".equals(tags.get("microbrewery")) || "brewery".equals(tags.get("craft"))
                || (BREWERY.matcher(name).find() && !COFFEE.matcher(name).find() && !"no".equals(tags.get("microbrewery")));
    }

    /** Tourist attractions are tagged loosely, so the name decides what they are; what looks like a road sign or an office is dropped. */
    private static Classified attraction(Map<String, String> tags, String name) {
        if (oneOf(tags.get("memorial"), "statue", "bust", "plaque", "stone", "blue_plaque")) return null;
        if (tags.get("historic") != null || tags.get("heritage") != null) return single("heritage");
        if (STREET_FOOD.matcher(name).find()) return of("street_food", "quick_bites");
        if (NOT_AN_ATTRACTION.matcher(name).find()) return null;
        if (MUSEUM_WORDS.matcher(name).find()) return single("museum");
        if (AMUSEMENT_WORDS.matcher(name).find()) return single("amusement");
        if (PLACE_OF_WORSHIP.matcher(name).find() || MONUMENT_WORDS.matcher(name).find()) return single("heritage");
        if (VIEWPOINT_WORDS.matcher(name).find()) return single("viewpoint");
        if (LAKE.matcher(name).find()) return single("lake");
        if (NATURE_WORDS.matcher(name).find()) return single("trail");
        if (GARDEN_WORDS.matcher(name).find()) return single("garden");
        return single("other");
    }

    /** Linked to Wikidata or Wikipedia, so more than a passing mapper knows it. */
    static boolean notable(Map<String, String> tags) {
        return tags.get("wikidata") != null || tags.get("wikipedia") != null;
    }

    private static String name(Map<String, String> tags) {
        String english = tags.get("name:en");
        return english != null ? english : tags.getOrDefault("name", "");
    }

    static Pattern words(String alternatives) {
        return Pattern.compile("(?i)(?<![\\p{L}\\p{N}])(" + alternatives + ")(?![\\p{L}\\p{N}])");
    }

    private static boolean oneOf(String value, String... options) {
        return value != null && Arrays.asList(options).contains(value);
    }

    private static boolean onlyCuisine(Map<String, String> tags, Set<String> accepted) {
        String cuisine = tags.get("cuisine");
        if (cuisine == null || cuisine.isBlank()) return false;
        return Arrays.stream(cuisine.toLowerCase(Locale.ROOT).split("[;,]")).map(String::strip).filter(c -> !c.isEmpty()).allMatch(accepted::contains);
    }

    private static boolean activitySport(String sport) {
        return sport != null && Arrays.stream(sport.split(";")).map(String::strip).anyMatch(s -> s.equals("karting") || s.equals("paintball") || s.equals("laser_tag"));
    }

    private static boolean streetFood(String cuisine) {
        if (cuisine == null) return false;
        String c = cuisine.toLowerCase(Locale.ROOT);
        return c.contains("street_food") || c.contains("chaat") || c.contains("pani_puri") || c.contains("vada_pav") || c.contains("street food");
    }

    private static Classified of(String venueType, String group) {
        return new Classified(venueType, kind(venueType), group);
    }

    private static Classified single(String venueType) {
        return of(venueType, venueType);
    }
}
