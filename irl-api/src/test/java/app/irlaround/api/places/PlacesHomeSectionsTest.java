package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.places.PlacesDtos.GoingPlan;
import app.irlaround.api.places.PlacesDtos.HangoutCard;
import app.irlaround.api.spi.Spi;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** The places sections of the home feed: which appear for whom, their order, contents, wording and privacy. */
class PlacesHomeSectionsTest extends PlacesIntegrationTest {
    /** Wednesday 30 December 2026, 10:00 in India: the coming weekend is Friday 1 to Sunday 3 January. */
    static final Instant WEDNESDAY = Instant.parse("2026-12-30T04:30:00Z");
    static final LocalDate TODAY = LocalDate.parse("2026-12-30");

    @Autowired PlacesHomeSections home;

    Map<String, Spi.HomeSectionProvider.Positioned> sections(UUID city, TestUser viewer, LatLng near) {
        Map<String, Spi.HomeSectionProvider.Positioned> out = new LinkedHashMap<>();
        home.sections(city, citySlug(city), viewer == null ? null : viewer.id(), near).stream()
                .sorted((a, b) -> Integer.compare(a.position(), b.position())).forEach(p -> out.put(p.section().id(), p));
        return out;
    }

    static List<String> names(HomeSection section) {
        return section.items().stream().map(i -> i instanceof HangoutCard c ? c.venue().name() : ((GoingPlan) i).venue().name()).toList();
    }

    static HangoutCard card(HomeSection section, String name) {
        return section.items().stream().map(HangoutCard.class::cast).filter(c -> c.venue().name().equals(name)).findFirst().orElseThrow();
    }

    void visit(TestUser user, UUID venue, LocalDate date, String visibility) {
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility) VALUES (:v, :u, :d, :vis)",
                Db.p("v", venue, "u", user.id(), "d", date, "vis", visibility));
    }

    @Test
    void aCityWithoutPlacesHasNoSections() {
        UUID city = newCity(IST);
        assertEquals(Map.of(), sections(city, null, null));
        assertEquals(Map.of(), sections(city, newUser("lonely"), new LatLng(12.97, 77.59)));
        assertEquals(List.of(), home.sections(UUID.randomUUID(), "nowhere", null, null));
    }

    @Test
    void anonymousVisitorsGetPopularAndTypeSectionsOnly() {
        clock.set(WEDNESDAY);
        UUID city = newCity(IST);
        for (int i = 0; i < 15; i++) newVenue(city, "Cafe " + (char) ('A' + i), "cafe", 0.9 - i * 0.01);
        for (int i = 0; i < 5; i++) newVenue(city, "Restaurant " + i, "restaurant", 0.5 - i * 0.01);
        newVenue(city, "City Lake", "lake", 0.4);
        UUID closed = newVenue(city, "Closed Bar", "bar", 0.99);
        db.update("UPDATE irl.venues SET status = 'hidden' WHERE id = :v", Db.p("v", closed));

        var out = sections(city, null, null);
        assertEquals(List.of("moment-morning", "popular-hangouts", "cafes-near-you", "restaurants-near-you", "parks-and-outdoors"), List.copyOf(out.keySet()));
        assertEquals(650, out.get("popular-hangouts").position());
        assertEquals(750, out.get("cafes-near-you").position());

        HomeSection cafes = out.get("cafes-near-you").section();
        assertEquals("hangouts", cafes.kind());
        assertEquals("Cafes to try", cafes.title(), "no location, so it does not claim to be near");
        assertEquals("/hangouts?city=" + citySlug(city) + "&type=cafe", cafes.seeAll());
        assertEquals(12, cafes.items().size());
        assertEquals("Cafe A", names(cafes).get(0));
        assertNull(card(cafes, "Cafe A").going().date(), "a week of days, not one date");
        assertEquals(0, card(cafes, "Cafe A").going().count());
        assertNull(card(cafes, "Cafe A").venue().distanceKm());

        List<String> popular = names(out.get("popular-hangouts").section());
        assertEquals(3, popular.stream().filter(n -> n.startsWith("Cafe")).count(), "at most three of a type");
        assertEquals(3, popular.stream().filter(n -> n.startsWith("Restaurant")).count());
        assertTrue(popular.contains("City Lake"));
        assertFalse(popular.contains("Closed Bar"));
    }

    @Test
    void weekendSectionCountsFridayToSundayOnly() {
        clock.set(WEDNESDAY);
        UUID city = newCity(IST);
        UUID busy = newVenue(city, "Busy Pub", "pub", 0.2);
        UUID quiet = newVenue(city, "Quiet Pub", "pub", 0.9);
        UUID thursday = newVenue(city, "Thursday Pub", "pub", 0.95);
        for (int i = 0; i < 3; i++) visit(newUser("w"), busy, TODAY.plusDays(2 + i % 3), "private");
        visit(newUser("w"), quiet, TODAY.plusDays(4), "public");
        for (int i = 0; i < 5; i++) visit(newUser("w"), thursday, TODAY.plusDays(1), "public");

        HomeSection weekend = sections(city, null, null).get("going-this-weekend").section();
        assertEquals(List.of("Busy Pub", "Quiet Pub"), names(weekend));
        assertEquals(3, card(weekend, "Busy Pub").going().count());
        assertEquals(350, sections(city, null, null).get("going-this-weekend").position());
        assertEquals(5, card(sections(city, null, null).get("popular-hangouts").section(), "Thursday Pub").going().count(), "other sections count the week ahead");

        clock.set(Instant.parse("2027-01-02T20:00:00Z")); // already Sunday 3 January in India
        HomeSection sunday = sections(city, null, null).get("going-this-weekend").section();
        assertEquals(List.of("Quiet Pub", "Busy Pub"), names(sunday), "one person each on Sunday, so popularity decides");
        assertEquals(1, card(sunday, "Busy Pub").going().count(), "Friday and Saturday are over");
    }

    @Test
    void signedInViewersSeeFriendsAndTheirPlansWithinPrivacyRules() {
        clock.set(WEDNESDAY);
        UUID city = newCity(IST);
        UUID park = newVenue(city, "Plan Park", "park", 0.5);
        UUID cafe = newVenue(city, "Pal Cafe", "cafe", 0.6);
        UUID hidden = newVenue(city, "Secret Cafe", "cafe", 0.7);
        TestUser me = newUser("me");
        TestUser pal = newUser("pal");
        TestUser secretive = newUser("secretive");
        TestUser blocked = newUser("blocked");
        for (TestUser f : List.of(pal, secretive, blocked)) friends(me, f);
        block(blocked, me);
        visit(me, park, TODAY.plusDays(1), "followers");
        visit(me, park, TODAY.minusDays(1), "followers");
        visit(pal, park, TODAY.plusDays(1), "followers");
        visit(pal, cafe, TODAY.plusDays(3), "public");
        visit(secretive, hidden, TODAY.plusDays(2), "private");
        visit(blocked, hidden, TODAY.plusDays(2), "public");

        var out = sections(city, me, null);
        assertEquals(List.of("friends-going-out", "moment-morning", "going-this-weekend", "your-plans-out", "popular-hangouts", "cafes-near-you", "parks-and-outdoors"), List.copyOf(out.keySet()));
        assertEquals(List.of(150, 220, 350, 450, 650, 750, 752), out.values().stream().map(Spi.HomeSectionProvider.Positioned::position).toList());

        HomeSection friends = out.get("friends-going-out").section();
        assertEquals(List.of("Plan Park", "Pal Cafe"), names(friends), "private and blocked entries never make a place a friends pick");
        assertEquals(1, card(friends, "Plan Park").going().friends().count());
        assertEquals(pal.id(), card(friends, "Plan Park").going().friends().sample().get(0).id());
        assertEquals(2, card(friends, "Plan Park").going().count(), "me and pal; yesterday is not counted");
        assertTrue(card(friends, "Plan Park").viewerGoing());
        assertEquals(TODAY.plusDays(1).toString(), card(friends, "Plan Park").viewerDate(), "my next day there, not yesterday");
        assertFalse(card(friends, "Pal Cafe").viewerGoing());
        HangoutCard secret = card(out.get("popular-hangouts").section(), "Secret Cafe");
        assertEquals(2, secret.going().count(), "everyone is counted");
        assertEquals(0, secret.going().friends().count(), "nobody is named");

        HomeSection plans = out.get("your-plans-out").section();
        assertEquals("going", plans.kind());
        assertEquals("/me/going", plans.seeAll());
        assertEquals(1, plans.items().size(), "past plans are not listed");
        GoingPlan plan = (GoingPlan) plans.items().get(0);
        assertEquals(TODAY.plusDays(1).toString(), plan.entry().date());
        assertEquals(1, plan.overlap().count());
        assertEquals(pal.id(), plan.overlap().sample().get(0).id());

        var anonymous = sections(city, null, null);
        assertFalse(anonymous.containsKey("friends-going-out"));
        assertFalse(anonymous.containsKey("your-plans-out"));
        assertEquals(0, card(anonymous.get("going-this-weekend").section(), "Pal Cafe").going().friends().count());
    }

    @Test
    void nearbySectionsOrderByDistanceAndFallBackToPopularity() {
        UUID city = newCity(IST);
        newVenue(city, "Far Popular", "cafe", 0.99, 13.02, 77.59);
        newVenue(city, "Third", "cafe", 0.3, 12.990, 77.5946);
        newVenue(city, "First", "cafe", 0.1, 12.9720, 77.5946);
        newVenue(city, "Second", "cafe", 0.2, 12.980, 77.5946);
        newVenue(city, "Out Of Range", "cafe", 0.98, 13.20, 77.59);

        HomeSection near = sections(city, null, new LatLng(12.9716, 77.5946)).get("cafes-near-you").section();
        assertEquals("Cafes near you", near.title());
        assertEquals(List.of("First", "Second", "Third", "Far Popular"), names(near));
        assertNotNull(card(near, "First").venue().distanceKm());

        HomeSection far = sections(city, null, new LatLng(19.07, 72.87)).get("cafes-near-you").section();
        assertEquals("Cafes to try", far.title(), "too few places close by: city favourites, honestly labelled");
        assertEquals("Far Popular", names(far).get(0));
    }

    @Test
    void momentSectionsFollowTheCitysClockAndWrapPastMidnight() {
        UUID city = newCity(IST);
        newVenue(city, "Night Owl", "bar", 0.5);
        newVenue(city, "Dawn Cafe", "cafe", 0.5);
        clock.set(Instant.parse("2026-12-30T19:00:00Z")); // 00:30 in India
        var night = sections(city, null, null);
        assertTrue(night.containsKey("moment-night"), night.keySet().toString());
        assertEquals(List.of("Night Owl"), names(night.get("moment-night").section()));
        assertEquals("Out tonight", night.get("moment-night").section().title());
        assertEquals("/hangouts?city=" + citySlug(city) + "&type=bar,pub,brewery,restaurant", night.get("moment-night").section().seeAll());
        assertFalse(night.containsKey("moment-morning"));
        clock.set(Instant.parse("2026-12-30T21:00:00Z")); // 02:30: between night and morning
        assertTrue(sections(city, null, null).keySet().stream().noneMatch(id -> id.startsWith("moment-")));
        clock.set(Instant.parse("2026-12-30T23:30:00Z")); // 05:00
        assertEquals(List.of("Dawn Cafe"), names(sections(city, null, null).get("moment-morning").section()));
    }

    @Test
    void titlesFollowTheRequestLanguage() {
        UUID city = newCity(IST);
        for (int i = 0; i < 4; i++) newVenue(city, "Hindi Cafe " + i, "cafe", 0.5, 12.9716 + i * 0.001, 77.5946);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Accept-Language", "hi-IN,hi;q=0.9");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        try {
            var out = sections(city, null, new LatLng(12.9716, 77.5946));
            assertEquals("आपके पास के कैफ़े", out.get("cafes-near-you").section().title());
            assertEquals("मशहूर ठिकाने", out.get("popular-hangouts").section().title());
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
        assertEquals("Popular hangouts", sections(city, null, null).get("popular-hangouts").section().title());
    }
}
