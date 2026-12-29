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
    public static final double DUPLICATE_METRES = 60;
    private static final double LOCALITY_KM = 1.5;
    private static final double CELL_DEGREES = 0.01;

    public record Selected(Candidate place, double popularity) { }

    public record Selection(List<Selected> places, int duplicates, int cappedOut, Map<String, Integer> perType) { }

    private PlaceSelector() { }

    public static Selection select(List<Candidate> cleaned) {
        List<Candidate> ordered = new ArrayList<>(cleaned);
        ordered.sort(Comparator.comparingDouble(Candidate::score).reversed().thenComparing(Comparator.comparingInt(Candidate::tagCount).reversed())
                .thenComparing(Candidate::osmRef));

        List<Candidate> kept = new ArrayList<>();
        Map<String, List<Candidate>> byName = new HashMap<>();
        int duplicates = 0;
        for (Candidate candidate : ordered) {
            List<Candidate> same = byName.computeIfAbsent(OsmCleaner.nameKey(candidate.name()), k -> new ArrayList<>());
            boolean duplicate = same.stream().anyMatch(o -> Geo.haversineKm(o.lat(), o.lng(), candidate.lat(), candidate.lng()) * 1000 <= DUPLICATE_METRES);
            if (duplicate) {
                duplicates++;
                continue;
            }
            same.add(candidate);
            kept.add(candidate);
        }

        List<Candidate> filled = fillLocalities(kept);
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

    /** A place without an addr:suburb takes the locality of the nearest place (within 1.5 km) that has one, or none. */
    static List<Candidate> fillLocalities(List<Candidate> places) {
        Map<Long, List<Candidate>> grid = new HashMap<>();
        for (Candidate c : places) if (c.locality() != null) grid.computeIfAbsent(cell(c.lat(), c.lng()), k -> new ArrayList<>()).add(c);
        List<Candidate> out = new ArrayList<>(places.size());
        for (Candidate c : places) {
            if (c.locality() != null) {
                out.add(c);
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

    private static long cell(double lat, double lng) {
        return key(Math.round(Math.floor(lat / CELL_DEGREES)), Math.round(Math.floor(lng / CELL_DEGREES)));
    }

    private static long key(long row, long column) {
        return row * 100_000L + column;
    }
}
