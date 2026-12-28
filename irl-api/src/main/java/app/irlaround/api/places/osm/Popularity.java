package app.irlaround.api.places.osm;

import java.util.List;
import java.util.Map;

/**
 * The popularity heuristic, explained in docs/irl/PLACES.md. There is no visitor data, so it measures how much the OSM
 * community has bothered to describe a place (a well described place is usually a well known place), nudged by what kind of
 * place it is, and then ranks places against others of the same type in the same city.
 *
 * <pre>
 * richness = 0.35 wikidata or wikipedia + 0.10 website + 0.05 opening_hours + 0.05 cuisine + 0.10 brand
 *          + 0.02 each of stars/rating, outdoor_seating, wheelchair, internet_access, reservation + 0.01 per tag (at most 15)
 * score    = min(1, richness + 0.2 * typeWeight)            decides who survives the per-city cap
 * popularity = 0.7 * percentile(score within city and type) + 0.3 * typeWeight       stored in venues.popularity, in [0, 1]
 * </pre>
 */
public final class Popularity {
    private Popularity() { }

    public static double richness(Map<String, String> tags, int tagCount) {
        double value = 0;
        if (has(tags, "wikidata") || has(tags, "wikipedia")) value += 0.35;
        if (has(tags, "website") || has(tags, "contact:website")) value += 0.10;
        if (has(tags, "opening_hours")) value += 0.05;
        if (has(tags, "cuisine")) value += 0.05;
        if (has(tags, "brand") || has(tags, "brand:wikidata")) value += 0.10;
        if (has(tags, "stars") || has(tags, "rating")) value += 0.02;
        for (String key : List.of("outdoor_seating", "wheelchair", "internet_access", "reservation")) if (has(tags, key)) value += 0.02;
        value += 0.01 * Math.min(tagCount, 15);
        return value;
    }

    public static double score(double richness, String venueType) {
        return Math.min(1.0, richness + 0.2 * PlaceTypes.weight(venueType));
    }

    /** Final stored value from the mid-rank percentile of the place's score among its (city, type) peers. */
    public static double popularity(double percentile, String venueType) {
        double value = 0.7 * percentile + 0.3 * PlaceTypes.weight(venueType);
        return Math.round(Math.max(0, Math.min(1, value)) * 10_000d) / 10_000d;
    }

    private static boolean has(Map<String, String> tags, String key) {
        String value = tags.get(key);
        return value != null && !value.isBlank() && !value.equalsIgnoreCase("no");
    }
}
