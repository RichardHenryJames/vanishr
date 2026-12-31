package app.irlaround.api.places.osm;

import java.util.List;
import java.util.UUID;

/** A city as the importer needs it: where it is and how far its places may be from the centre. */
public record CityArea(UUID id, String slug, String timezone, double lat, double lng, int radiusKm) {

    /** A place cleaned and mapped, before the per-city dedupe, caps and popularity percentile. {@code box} is null for points. */
    public record Candidate(String osmRef, String name, String description, String venueType, String kind, String group, List<String> categoryIds,
                            double lat, double lng, String cuisine, String openingHours, String address, String locality, String website,
                            int tagCount, double richness, double score, Box box) {
        public Candidate(String osmRef, String name, String description, String venueType, String kind, String group, List<String> categoryIds,
                         double lat, double lng, String cuisine, String openingHours, String address, String locality, String website,
                         int tagCount, double richness, double score) {
            this(osmRef, name, description, venueType, kind, group, categoryIds, lat, lng, cuisine, openingHours, address, locality, website,
                    tagCount, richness, score, null);
        }

        public Candidate withLocality(String value) {
            return new Candidate(osmRef, name, description, venueType, kind, group, categoryIds, lat, lng, cuisine, openingHours, address, value,
                    website, tagCount, richness, score, box);
        }
    }
}
