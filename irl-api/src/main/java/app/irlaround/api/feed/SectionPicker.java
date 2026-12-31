package app.irlaround.api.feed;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.spi.Spi.HomeSectionProvider.Positioned;
import app.irlaround.api.spi.Spi.HomeSectionProvider.Rotation;

/**
 * Chooses what each home section shows (pure: no database, clock or randomness). Sections are walked in feed order and nothing already
 * shown is repeated (events and venues are separate id spaces, except that an undated suggestion also shows its venue), so a later
 * section fills up with its next candidates. Items with a real photo come first; stand-ins only fill the places they leave. Within each
 * of the two groups the strongest remaining candidate stays first and the other places are filled by the section's {@link Rotation}: a
 * sample of the next candidates picked by a hash of (seed, section, item), so the same seed always gives the same feed. The viewer's own
 * "going" list keeps its order and is never trimmed of repeats, though its places count as shown. Items without an id (category chips,
 * collections ...) are never dropped as repeats.
 */
final class SectionPicker {
    static final int MAX_ITEMS = 12;
    static final int MAX_HERO = 5;

    /** An event, venue or community chosen by id and loaded only afterwards. */
    record Ref(Kind kind, UUID id) {
        enum Kind { EVENT, VENUE, COMMUNITY }

        static Ref event(UUID id) {
            return new Ref(Kind.EVENT, id);
        }

        static Ref venue(UUID id) {
            return new Ref(Kind.VENUE, id);
        }

        static Ref community(UUID id) {
            return new Ref(Kind.COMMUNITY, id);
        }
    }

    private SectionPicker() { }

    /**
     * @param realPhoto whether an item (by its {@link #ref} or, for items without one, its cover) shows a real photo
     * @param alsoShows the venue an item also stands for (an undated suggestion's), or null
     * @return what each draft shows, aligned with {@code drafts}; empty for a section with nothing left
     */
    static List<List<Object>> pick(List<Positioned> drafts, long seed, Predicate<Object> realPhoto, Function<Ref, Ref> alsoShows) {
        List<List<Object>> chosen = new ArrayList<>(Collections.nCopies(drafts.size(), List.of()));
        List<Integer> inFeedOrder = IntStream.range(0, drafts.size()).boxed()
                .sorted(Comparator.comparingInt((Integer i) -> drafts.get(i).position())).toList();
        Set<Ref> shown = new HashSet<>();
        for (int index : inFeedOrder) {
            HomeSection section = drafts.get(index).section();
            boolean own = "going".equals(section.kind());
            Set<Ref> here = new HashSet<>();
            List<Object> left = new ArrayList<>();
            for (Object item : section.items()) {
                Ref ref = ref(item);
                if (!own && ref != null) {
                    Ref place = alsoShows.apply(ref);
                    if (shown.contains(ref) || place != null && (shown.contains(place) || here.contains(place)) || !here.add(ref)) continue;
                    if (place != null) here.add(place);
                }
                left.add(item);
            }
            int max = switch (section.layout()) {
                case "hero" -> MAX_HERO;
                case "chips" -> Integer.MAX_VALUE;
                default -> MAX_ITEMS;
            };
            long mixed = mix(seed) ^ mix(section.id().hashCode());
            List<Object> picked = own ? vary(left, Rotation.NONE, max, mixed)
                    : realFirst(left, realPhoto, drafts.get(index).rotation(), max, mixed);
            for (Object item : picked) {
                Ref ref = ref(item);
                if (ref == null) continue;
                shown.add(ref);
                Ref place = alsoShows.apply(ref);
                if (place != null) shown.add(place);
            }
            chosen.set(index, picked);
        }
        return chosen;
    }

    private static List<Object> realFirst(List<Object> items, Predicate<Object> realPhoto, Rotation rotation, int max, long seed) {
        Map<Boolean, List<Object>> byPhoto = items.stream().collect(Collectors.partitioningBy(realPhoto));
        List<Object> picked = vary(byPhoto.get(true), rotation, max, seed);
        if (picked.size() < max) picked.addAll(vary(byPhoto.get(false), rotation, max - picked.size(), seed));
        return picked;
    }

    /** The first item, then {@code max - 1} of the next {@code pool} items, ordered by a hash of the seed and the item. */
    static List<Object> vary(List<Object> items, Rotation rotation, int max, long seed) {
        if (rotation.pool() <= 1 || items.size() <= 1) return new ArrayList<>(items.subList(0, Math.min(max, items.size())));
        List<Object> pool = items.subList(0, Math.min(items.size(), Math.max(rotation.pool(), max)));
        List<Integer> rest = new ArrayList<>(IntStream.range(1, pool.size()).boxed()
                .sorted(Comparator.comparingLong((Integer i) -> order(seed, pool.get(i), i))).limit(max - 1).toList());
        if (rotation.keepOrder()) Collections.sort(rest);
        List<Object> out = new ArrayList<>(rest.size() + 1);
        out.add(pool.get(0));
        rest.forEach(i -> out.add(pool.get(i)));
        return out;
    }

    static Ref ref(Object item) {
        if (item instanceof Ref r) return r;
        if (item instanceof EventCard e) return Ref.event(e.id());
        if (item instanceof VenueSummary v) return Ref.venue(v.id());
        if (item instanceof CommunitySummary c) return Ref.community(c.id());
        if (item instanceof Spi.VenueItem v) return Ref.venue(v.shownVenueId());
        return null;
    }

    private static long order(long seed, Object item, int index) {
        Ref ref = ref(item);
        long key = ref == null ? index : ref.id().getMostSignificantBits() ^ Long.rotateLeft(ref.id().getLeastSignificantBits(), 17);
        return mix(seed ^ mix(key));
    }

    /** SplitMix64 finaliser: a cheap, well spread 64-bit hash. */
    static long mix(long value) {
        long z = value + 0x9E3779B97F4A7C15L;
        z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L;
        z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL;
        return z ^ (z >>> 31);
    }
}
