package app.irlaround.api.places.osm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import app.irlaround.api.places.osm.CityArea.Candidate;
import app.irlaround.api.places.osm.PlaceSelector.Selected;
import org.junit.jupiter.api.Test;

/** Per-city decisions: duplicates, caps, localities and the popularity ranking. */
class PlaceSelectorTest {
    static int serial;

    static Candidate place(String name, String type, double lat, double lng, double score, String locality) {
        PlaceTypes.Classified classified = switch (type) {
            case "restaurant" -> new PlaceTypes.Classified(type, "venue", "restaurants");
            case "cafe" -> new PlaceTypes.Classified(type, "venue", "cafes");
            case "bar", "pub", "brewery", "nightclub" -> new PlaceTypes.Classified(type, "venue", "nightlife");
            case "fast_food", "street_food", "dessert" -> new PlaceTypes.Classified(type, "venue", "quick_bites");
            case "park", "garden" -> new PlaceTypes.Classified(type, "outdoor", "parks");
            default -> new PlaceTypes.Classified(type, "venue", type);
        };
        return new Candidate("node/" + (++serial), name, null, type, classified.kind(), classified.group(), List.of(), lat, lng, null, null, null, locality,
                null, 5, score, score);
    }

    /** A spread of distinct places on a grid so nothing is a duplicate by accident. */
    static List<Candidate> many(String type, int count, Random random) {
        List<Candidate> out = new ArrayList<>();
        for (int i = 0; i < count; i++) out.add(place(type + " number " + i, type, 12.8 + (i / 100) * 0.003, 77.4 + (i % 100) * 0.003, random.nextDouble(), null));
        return out;
    }

    @Test
    void sameNameWithin60MetresIsOnePlaceButFurtherApartIsTwo() {
        Candidate rich = place("Twin Brew Cafe", "cafe", 12.9350, 77.6245, 0.8, null);
        Candidate poor = place("Twin Brew Café", "cafe", 12.93518, 77.6245, 0.3, null);          // 20 m away, accent and case differ
        Candidate elsewhere = place("Twin Brew Cafe", "cafe", 12.9550, 77.6245, 0.3, null);        // 2.2 km away
        Candidate otherName = place("Tiny Brew Cafe", "cafe", 12.93502, 77.6245, 0.3, null);      // same spot, other name
        Candidate theCafe = place("The Twin Brew Cafe", "cafe", 12.93503, 77.6245, 0.2, null);    // "the" is ignored
        PlaceSelector.Selection selection = PlaceSelector.select(List.of(poor, elsewhere, rich, otherName, theCafe));
        Set<String> refs = new java.util.HashSet<>();
        selection.places().forEach(s -> refs.add(s.place().osmRef()));
        assertEquals(Set.of(rich.osmRef(), elsewhere.osmRef(), otherName.osmRef()), refs, "the richer duplicate survives");
        assertEquals(2, selection.duplicates());
        assertEquals(0, selection.cappedOut());
    }

    @Test
    void duplicateNamesJustOutsideSixtyMetresAreKept() {
        Candidate a = place("Corner Cafe", "cafe", 12.9000, 77.6000, 0.5, null);
        Candidate b = place("Corner Cafe", "cafe", 12.90070, 77.6000, 0.4, null);                  // about 78 m
        assertEquals(2, PlaceSelector.select(List.of(a, b)).places().size());
    }

    @Test
    void capsKeepTheBestPlacesPerGroup() {
        Random random = new Random(7);
        List<Candidate> all = new ArrayList<>();
        all.addAll(many("restaurant", 700, random));
        all.addAll(many("cafe", 450, random));
        all.addAll(many("bar", 200, random));
        all.addAll(many("pub", 150, random));
        all.addAll(many("fast_food", 130, random));
        all.addAll(many("street_food", 60, random));
        all.addAll(many("park", 100, random));
        all.addAll(many("garden", 90, random));
        all.addAll(many("museum", 130, random));
        all.addAll(many("cinema", 40, random));
        PlaceSelector.Selection selection = PlaceSelector.select(all);
        Map<String, Integer> perType = selection.perType();
        assertEquals(600, perType.get("restaurant"));
        assertEquals(400, perType.get("cafe"));
        assertEquals(250, perType.get("bar") + perType.get("pub"), "bars and pubs share one cap of 250");
        assertEquals(150, perType.get("fast_food") + perType.get("street_food"), "quick bites share one cap of 150");
        assertEquals(150, perType.get("park") + perType.get("garden"), "parks and gardens share one cap of 150");
        assertEquals(100, perType.get("museum"), "every other type has its own cap of 100");
        assertEquals(40, perType.get("cinema"));
        assertEquals(600 + 400 + 250 + 150 + 150 + 100 + 40, selection.places().size());
        assertEquals(100 + 50 + 100 + 40 + 40 + 30, selection.cappedOut());
    }

    @Test
    void capsDropTheLowestScoresNotRandomPlaces() {
        List<Candidate> all = new ArrayList<>();
        for (int i = 0; i < 650; i++) all.add(place("Restaurant " + i, "restaurant", 12.8 + (i / 100) * 0.003, 77.4 + (i % 100) * 0.003, i / 1000.0, null));
        PlaceSelector.Selection selection = PlaceSelector.select(all);
        assertEquals(600, selection.places().size());
        assertEquals(50, selection.cappedOut());
        double lowestKept = selection.places().stream().mapToDouble(s -> s.place().score()).min().orElseThrow();
        assertEquals(0.050, lowestKept, 1e-9, "places 0..49 (the lowest scores) are the ones dropped");
    }

    @Test
    void popularityIsAMidRankPercentileWithinTheTypeBlendedWithTheTypeWeight() {
        Candidate low = place("Low Cafe", "cafe", 12.90, 77.50, 0.1, null);
        Candidate mid = place("Mid Cafe", "cafe", 12.91, 77.50, 0.5, null);
        Candidate high = place("High Cafe", "cafe", 12.92, 77.50, 0.9, null);
        Candidate tieA = place("Tie A Park", "park", 12.93, 77.50, 0.4, null);
        Candidate tieB = place("Tie B Park", "park", 12.94, 77.50, 0.4, null);
        Map<String, Double> popularity = new java.util.HashMap<>();
        PlaceSelector.select(List.of(low, mid, high, tieA, tieB)).places().forEach(s -> popularity.put(s.place().name(), s.popularity()));
        assertEquals(0.7 * (0.5 / 3) + 0.3 * 0.5, popularity.get("Low Cafe"), 1e-4);
        assertEquals(0.7 * (1.5 / 3) + 0.3 * 0.5, popularity.get("Mid Cafe"), 1e-4);
        assertEquals(0.7 * (2.5 / 3) + 0.3 * 0.5, popularity.get("High Cafe"), 1e-4);
        assertEquals(popularity.get("Tie A Park"), popularity.get("Tie B Park"), "ties share a rank");
        assertEquals(0.7 * 0.5 + 0.3 * 0.6, popularity.get("Tie A Park"), 1e-4);
        for (double value : popularity.values()) assertTrue(value >= 0 && value <= 1);
    }

    @Test
    void aMissingLocalityIsBorrowedFromTheNearestPlaceWithinOneAndAHalfKilometres() {
        Candidate known = place("Known Cafe", "cafe", 12.9500, 77.6000, 0.5, "Indiranagar");
        Candidate near = place("Near Cafe", "cafe", 12.9540, 77.6000, 0.5, null);                  // 440 m
        Candidate far = place("Far Cafe", "cafe", 12.9700, 77.6000, 0.5, null);                    // 2.2 km
        Map<String, String> localities = new java.util.HashMap<>();
        PlaceSelector.select(List.of(known, near, far)).places().forEach(s -> localities.put(s.place().name(), s.place().locality()));
        assertEquals("Indiranagar", localities.get("Known Cafe"));
        assertEquals("Indiranagar", localities.get("Near Cafe"));
        assertNull(localities.get("Far Cafe"));
    }

    @Test
    void theSelectionIsDeterministic() {
        Random random = new Random(3);
        List<Candidate> all = many("restaurant", 50, random);
        List<String> first = PlaceSelector.select(all).places().stream().map(Selected::place).map(Candidate::osmRef).toList();
        List<Candidate> shuffled = new ArrayList<>(all);
        java.util.Collections.shuffle(shuffled, new Random(99));
        assertEquals(first, PlaceSelector.select(shuffled).places().stream().map(Selected::place).map(Candidate::osmRef).toList());
        assertFalse(first.isEmpty());
    }
}
