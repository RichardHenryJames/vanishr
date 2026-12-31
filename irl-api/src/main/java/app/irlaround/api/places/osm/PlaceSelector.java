package app.irlaround.api.places.osm;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import app.irlaround.api.common.Geo;
import app.irlaround.api.places.osm.CityArea.Candidate;

/** Per-city decisions over the cleaned candidates: collapse duplicates, fill missing localities, apply the caps, rank. */
public final class PlaceSelector {
    private static final double LOCALITY_KM = 1.5;
    private static final double CELL_DEGREES = 0.01;
    private static final int MAX_BOX_CELLS = 20;

    public record Selected(Candidate place, double popularity) { }

    public record Selection(List<Selected> places, int duplicates, int cappedOut, Map<String, Integer> perType) { }

    private record Kept(Candidate place, Duplicates.Fingerprint name) { }

    private PlaceSelector() { }

    public static Selection select(List<Candidate> cleaned) {
        return select(cleaned, List.of());
    }

    public static Selection select(List<Candidate> cleaned, List<OsmDataset.Area> areas) {
        List<Candidate> ordered = new ArrayList<>(cleaned);
        // A specific type wins over a bare "attraction" with the same name; then the better described one.
        ordered.sort(Comparator.<Candidate, Boolean>comparing(c -> c.venueType().equals("other"))
                .thenComparing(Comparator.comparingDouble(Candidate::score).reversed())
                .thenComparing(Comparator.comparingInt(Candidate::tagCount).reversed())
                .thenComparing(Candidate::osmRef));

        List<Candidate> kept = new ArrayList<>();
        Map<Long, List<Kept>> grid = new HashMap<>();
        int duplicates = 0;
        for (Candidate candidate : ordered) {
            Duplicates.Fingerprint name = Duplicates.fingerprint(candidate.name());
            if (isDuplicate(candidate, name, grid)) {
                duplicates++;
                continue;
            }
            index(new Kept(candidate, name), grid);
            kept.add(candidate);
        }

        List<Candidate> filled = fillLocalities(kept, areas);
        Map<String, Integer> taken = new HashMap<>();
        List<Candidate> selected = new ArrayList<>();
        int cappedOut = 0;
        for (Candidate candidate : filled) {
            int used = taken.merge(candidate.group(), 1, Integer::sum);
            if (used > PlaceTypes.cap(candidate.group())) cappedOut++;
            else selected.add(candidate);
        }

        Map<String, List<Double>> scoresByType = new HashMap<>();
        for (Candidate c : selected) scoresByType.computeIfAbsent(c.venueType(), k -> new ArrayList<>()).add(c.score());
        scoresByType.values().forEach(java.util.Collections::sort);

        List<Selected> places = new ArrayList<>(selected.size());
        Map<String, Integer> perType = new LinkedHashMap<>();
        for (Candidate c : selected) {
            places.add(new Selected(c, Popularity.popularity(percentile(scoresByType.get(c.venueType()), c.score()), c.venueType())));
            perType.merge(c.venueType(), 1, Integer::sum);
        }
        return new Selection(places, duplicates, cappedOut, perType);
    }

    /** Mid-rank percentile in (0, 1): ties share the middle of their rank range, so identical places get identical popularity. */
    static double percentile(List<Double> sorted, double value) {
        int below = lowerBound(sorted, value);
        int upTo = lowerBound(sorted, Math.nextUp(value));
        return (below + (upTo - below) / 2.0) / sorted.size();
    }

    private static int lowerBound(List<Double> sorted, double value) {
        int low = 0, high = sorted.size();
        while (low < high) {
            int mid = (low + high) >>> 1;
            if (sorted.get(mid) < value) low = mid + 1;
            else high = mid;
        }
        return low;
    }

    private static boolean isDuplicate(Candidate c, Duplicates.Fingerprint name, Map<Long, List<Kept>> grid) {
        long row = Math.round(Math.floor(c.lat() / CELL_DEGREES)), column = Math.round(Math.floor(c.lng() / CELL_DEGREES));
        for (long dr = -1; dr <= 1; dr++) {
            for (long dc = -1; dc <= 1; dc++) {
                for (Kept other : grid.getOrDefault(key(row + dr, column + dc), List.of())) {
                    Candidate o = other.place();
                    if (Duplicates.same(name, c.venueType(), c.lat(), c.lng(), c.box(), other.name(), o.venueType(), o.lat(), o.lng(), o.box())) return true;
                }
            }
        }
        return false;
    }

    /** A place is filed under its own cell and, for large outlines, every cell the outline covers. */
    private static void index(Kept kept, Map<Long, List<Kept>> grid) {
        Candidate c = kept.place();
        grid.computeIfAbsent(cell(c.lat(), c.lng()), k -> new ArrayList<>()).add(kept);
        Box box = c.box();
        if (box == null) return;
        long rows = Math.round(Math.floor(box.minLat() / CELL_DEGREES)), rowEnd = Math.round(Math.floor(box.maxLat() / CELL_DEGREES));
        long columns = Math.round(Math.floor(box.minLon() / CELL_DEGREES)), columnEnd = Math.round(Math.floor(box.maxLon() / CELL_DEGREES));
        if (rowEnd - rows > MAX_BOX_CELLS || columnEnd - columns > MAX_BOX_CELLS) return;
        for (long r = rows; r <= rowEnd; r++) {
            for (long col = columns; col <= columnEnd; col++) {
                if (key(r, col) != cell(c.lat(), c.lng())) grid.computeIfAbsent(key(r, col), k -> new ArrayList<>()).add(kept);
            }
        }
    }

    /**
     * A place without an addr:suburb takes the name of the neighbourhood it sits in (the nearest {@code place=*} point), else the
     * locality of the nearest place (within 1.5 km) that has one, or none.
     */
    static List<Candidate> fillLocalities(List<Candidate> places, List<OsmDataset.Area> areas) {
        Map<Long, List<Candidate>> grid = new HashMap<>();
        for (Candidate c : places) if (c.locality() != null) grid.computeIfAbsent(cell(c.lat(), c.lng()), k -> new ArrayList<>()).add(c);
        Map<Long, List<OsmDataset.Area>> areaGrid = new HashMap<>();
        for (OsmDataset.Area a : areas) areaGrid.computeIfAbsent(cell(a.lat(), a.lon()), k -> new ArrayList<>()).add(a);
        List<Candidate> out = new ArrayList<>(places.size());
        for (Candidate c : places) {
            if (c.locality() != null) {
                out.add(c);
                continue;
            }
            String neighbourhood = neighbourhood(c, areaGrid);
            if (neighbourhood != null) {
                out.add(c.withLocality(neighbourhood));
                continue;
            }
            long row = Math.round(Math.floor(c.lat() / CELL_DEGREES)), column = Math.round(Math.floor(c.lng() / CELL_DEGREES));
            String best = null;
            double bestKm = LOCALITY_KM;
            for (long dr = -1; dr <= 1; dr++) {
                for (long dc = -1; dc <= 1; dc++) {
                    for (Candidate other : grid.getOrDefault(key(row + dr, column + dc), List.of())) {
                        double km = Geo.haversineKm(c.lat(), c.lng(), other.lat(), other.lng());
                        if (km < bestKm) {
                            bestKm = km;
                            best = other.locality();
                        }
                    }
                }
            }
            out.add(best == null ? c : c.withLocality(best));
        }
        return out;
    }

    private static String neighbourhood(Candidate c, Map<Long, List<OsmDataset.Area>> grid) {
        long row = Math.round(Math.floor(c.lat() / CELL_DEGREES)), column = Math.round(Math.floor(c.lng() / CELL_DEGREES));
        String best = null;
        double bestKm = Double.MAX_VALUE;
        for (long dr = -2; dr <= 2; dr++) {
            for (long dc = -2; dc <= 2; dc++) {
                for (OsmDataset.Area area : grid.getOrDefault(key(row + dr, column + dc), List.of())) {
                    double km = Geo.haversineKm(c.lat(), c.lng(), area.lat(), area.lon());
                    double reach = switch (area.kind()) {
                        case "suburb", "quarter", "town" -> 2.0;
                        case "village" -> 1.5;
                        default -> 1.0;
                    };
                    if (km <= reach && km < bestKm) {
                        bestKm = km;
                        best = area.name();
                    }
                }
            }
        }
        return best;
    }

    private static long cell(double lat, double lng) {
        return key(Math.round(Math.floor(lat / CELL_DEGREES)), Math.round(Math.floor(lng / CELL_DEGREES)));
    }

    private static long key(long row, long column) {
        return row * 100_000L + column;
    }
}
