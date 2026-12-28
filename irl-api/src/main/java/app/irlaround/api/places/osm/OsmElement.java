package app.irlaround.api.places.osm;

import java.util.Map;

/**
 * One OpenStreetMap object as stored in the dataset files and in recorded Overpass responses. Nodes have lat/lon, ways and
 * relations have a centre point. {@code tagCount} is the number of tags the object had before the fetcher dropped the ones
 * the product never uses (it feeds the popularity score).
 */
public record OsmElement(String type, long id, double lat, double lon, int tagCount, Map<String, String> tags) {
    public String ref() {
        return type + "/" + id;
    }

    public String tag(String key) {
        String value = tags.get(key);
        return value == null || value.isBlank() ? null : value;
    }
}
