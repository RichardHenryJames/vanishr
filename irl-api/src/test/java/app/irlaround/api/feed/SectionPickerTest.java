package app.irlaround.api.feed;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.spi.Spi.HomeSectionProvider.Positioned;
import app.irlaround.api.spi.Spi.HomeSectionProvider.Rotation;
import org.junit.jupiter.api.Test;

class SectionPickerTest {
    private static final Predicate<Object> NO_PHOTOS = item -> false;
    private static final Function<SectionPicker.Ref, SectionPicker.Ref> NOWHERE = ref -> null;

    record Own(UUID shownVenueId) implements Spi.VenueItem { }

    private static List<SectionPicker.Ref> venues(int count) {
        List<SectionPicker.Ref> out = new ArrayList<>();
        for (int i = 0; i < count; i++) out.add(SectionPicker.Ref.venue(new UUID(7, i)));
        return out;
    }

    private static Positioned section(int position, String id, String layout, Rotation rotation, List<?> items) {
        return new Positioned(position, new HomeSection(id, "hangouts", layout, id, null, null, items), rotation);
    }

    private static Predicate<Object> photographed(List<SectionPicker.Ref> real) {
        Set<SectionPicker.Ref> set = Set.copyOf(real);
        return item -> set.contains(SectionPicker.ref(item));
    }

    @Test
    void repeatsAreSkippedInFeedOrderAndLaterSectionsFillUp() {
        List<SectionPicker.Ref> all = venues(20);
        Positioned later = section(300, "later", "carousel", Rotation.NONE, all);
        Positioned hero = section(100, "hero", "hero", Rotation.NONE, all.subList(0, 8));
        List<List<Object>> chosen = SectionPicker.pick(List.of(later, hero), 1, NO_PHOTOS, NOWHERE);
        assertEquals(all.subList(0, 5), chosen.get(1));
        assertEquals(all.subList(5, 17), chosen.get(0));
    }

    @Test
    void anUndatedIdeaAndItsPlaceAreNotBothShown() {
        List<SectionPicker.Ref> places = venues(3);
        SectionPicker.Ref here = SectionPicker.Ref.event(new UUID(9, 0)), there = SectionPicker.Ref.event(new UUID(9, 1));
        Function<SectionPicker.Ref, SectionPicker.Ref> ideas = Map.of(here, places.get(0), there, places.get(1))::get;
        Positioned moment = section(220, "moment", "carousel", Rotation.NONE, places.subList(1, 2));
        Positioned suggestions = section(250, "ideas", "carousel", Rotation.NONE, List.of(here, there));
        Positioned popular = section(650, "popular", "carousel", Rotation.NONE, places);
        List<List<Object>> chosen = SectionPicker.pick(List.of(moment, suggestions, popular), 1, NO_PHOTOS, ideas);
        assertEquals(List.of(here), chosen.get(1), "the second idea's place is already listed");
        assertEquals(places.subList(2, 3), chosen.get(2), "the first idea already shows its place");
    }

    @Test
    void realPhotosComeFirstAndStandInsOnlyFillWhatTheyLeave() {
        List<SectionPicker.Ref> all = venues(20);
        List<SectionPicker.Ref> real = List.of(all.get(4), all.get(9), all.get(15));
        List<Object> picked = SectionPicker.pick(List.of(section(100, "s", "carousel", Rotation.PLACES, all)), 1, photographed(real), NOWHERE).get(0);
        assertEquals(12, picked.size());
        assertEquals(all.get(4), picked.get(0), "the strongest real one stays first");
        assertEquals(Set.copyOf(real), Set.copyOf(picked.subList(0, 3)));
        assertEquals(all.get(0), picked.get(3), "then the strongest stand-in");
    }

    @Test
    void theRotationVariesAmongRealPhotosRepeatablyBySeed() {
        List<SectionPicker.Ref> all = venues(60);
        List<SectionPicker.Ref> real = all.stream().filter(r -> r.id().getLeastSignificantBits() % 2 == 0).toList();
        Positioned s = section(100, "s", "carousel", Rotation.PLACES, all);
        List<Object> first = SectionPicker.pick(List.of(s), 1, photographed(real), NOWHERE).get(0);
        assertEquals(first, SectionPicker.pick(List.of(s), 1, photographed(real), NOWHERE).get(0));
        assertNotEquals(first, SectionPicker.pick(List.of(s), 2, photographed(real), NOWHERE).get(0));
        assertEquals(Set.of(), first.stream().filter(item -> !real.contains(item)).collect(Collectors.toSet()));
    }

    @Test
    void theViewersOwnListKeepsItsOrderAndItsPlacesAreNotRepeated() {
        UUID a = new UUID(7, 0), b = new UUID(7, 1);
        Positioned own = new Positioned(100, new HomeSection("your-plans-out", "going", "carousel", "Plans", null, null, List.of(new Own(a), new Own(b))), Rotation.NONE);
        Positioned popular = section(200, "popular", "carousel", Rotation.NONE, venues(4));
        List<List<Object>> chosen = SectionPicker.pick(List.of(own, popular), 1, photographed(List.of(SectionPicker.Ref.venue(b))), NOWHERE);
        assertEquals(List.of(new Own(a), new Own(b)), chosen.get(0), "not reordered by photo");
        assertEquals(venues(4).subList(2, 4), chosen.get(1));
    }
}
