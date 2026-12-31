package app.irlaround.api.places.osm;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.zip.GZIPInputStream;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Reads the places dataset ({@code data/places/<city>.jsonl.gz}: a meta line, then one OSM object per line, then neighbourhood points
 * as {@code {"area":{...}}} lines) and, for fixtures and cached responses, a raw Overpass JSON document ({@code {"elements":[...]}}).
 */
public final class OsmDataset {
    /** A named neighbourhood, suburb or village ({@code place=*}), used to give places a locality. */
    public record Area(String name, String kind, double lat, double lon) { }

    public record Data(Map<String, Object> meta, List<OsmElement> elements, List<Area> areas) { }

    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() { };

    private OsmDataset() { }

    public static Data readFile(Path file, ObjectMapper json) throws IOException {
        try (InputStream raw = Files.newInputStream(file)) {
            return read(file.getFileName().toString().endsWith(".gz") ? new GZIPInputStream(raw) : raw, json);
        }
    }

    /** JSONL when the first line is a complete object with "meta" or "type"; otherwise one Overpass JSON document. */
    public static Data read(InputStream in, ObjectMapper json) throws IOException {
        String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        List<OsmElement> elements = new ArrayList<>();
        List<Area> areas = new ArrayList<>();
        Map<String, Object> meta = new LinkedHashMap<>();
        JsonNode first = parseOrNull(text.stripLeading().lines().findFirst().orElse(""), json);
        if (first != null && (first.has("meta") || first.has("type"))) {
            for (String line : (Iterable<String>) text.lines()::iterator) {
                if (line.isBlank()) continue;
                JsonNode node = json.readTree(line);
                if (node.has("meta")) meta.putAll(json.convertValue(node.get("meta"), MAP));
                else if (node.has("area")) area(node.get("area")).ifPresent(areas::add);
                else element(node).ifPresent(elements::add);
            }
        } else {
            JsonNode document = json.readTree(text);
            if (document.has("elements")) for (JsonNode node : document.get("elements")) element(node).ifPresent(elements::add);
        }
        return new Data(meta, elements, areas);
    }

    private static Optional<Area> area(JsonNode node) {
        if (node == null || !node.path("name").isTextual() || !node.path("lat").isNumber() || !node.path("lon").isNumber()) return Optional.empty();
        String name = OsmCleaner.text(node.get("name").asText(), 80);
        return name == null ? Optional.empty()
                : Optional.of(new Area(name, node.path("kind").asText("locality"), node.get("lat").asDouble(), node.get("lon").asDouble()));
    }

    private static JsonNode parseOrNull(String line, ObjectMapper json) {
        try {
            return line.isBlank() ? null : json.readTree(line);
        } catch (IOException e) {
            return null;
        }
    }

    private static Optional<OsmElement> element(JsonNode node) {
        if (node == null || !node.hasNonNull("type") || !node.hasNonNull("id")) return Optional.empty();
        String type = node.get("type").asText();
        if (!type.equals("node") && !type.equals("way") && !type.equals("relation")) return Optional.empty();
        JsonNode centre = node.get("center");
        Box box = box(node);
        JsonNode lat = node.has("lat") ? node.get("lat") : centre == null ? null : centre.get("lat");
        JsonNode lon = node.has("lon") ? node.get("lon") : centre == null ? null : centre.get("lon");
        boolean hasPoint = lat != null && lon != null && lat.isNumber() && lon.isNumber();
        if (!hasPoint && box == null) return Optional.empty();
        Map<String, String> tags = new LinkedHashMap<>();
        JsonNode tagNode = node.get("tags");
        if (tagNode != null) tagNode.fields().forEachRemaining(e -> tags.put(e.getKey(), e.getValue().asText()));
        int count = node.hasNonNull("n") ? node.get("n").asInt() : tags.size();
        double y = hasPoint ? lat.asDouble() : (box.minLat() + box.maxLat()) / 2;
        double x = hasPoint ? lon.asDouble() : (box.minLon() + box.maxLon()) / 2;
        return Optional.of(new OsmElement(type, node.get("id").asLong(), y, x, Math.max(count, tags.size()), tags, box));
    }

    /** {@code "box":[minLat,minLon,maxLat,maxLon]} as the fetcher writes it, or Overpass {@code bounds}. */
    private static Box box(JsonNode node) {
        JsonNode array = node.get("box");
        if (array != null && array.isArray() && array.size() == 4) {
            return new Box(array.get(0).asDouble(), array.get(1).asDouble(), array.get(2).asDouble(), array.get(3).asDouble());
        }
        JsonNode bounds = node.get("bounds");
        if (bounds != null && bounds.path("minlat").isNumber()) {
            return new Box(bounds.path("minlat").asDouble(), bounds.path("minlon").asDouble(), bounds.path("maxlat").asDouble(), bounds.path("maxlon").asDouble());
        }
        return null;
    }
}
