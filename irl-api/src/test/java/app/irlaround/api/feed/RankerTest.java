package app.irlaround.api.feed;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** One test per ranking term, the weights, the reasons (English and Hindi) and the tie-breaking. */
class RankerTest {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    /** Wednesday 30 Dec 2026, 10:00 IST. */
    private static final Instant NOW = ZonedDateTime.of(2026, 12, 30, 10, 0, 0, 0, IST).toInstant();

    private static Ranker.Candidate candidate(String category, Instant starts, Double lat, Double lng, int saves, int interested, int going, int shares, Instant published, int friends) {
        return new Ranker.Candidate(UUID.randomUUID(), category, List.of(), starts, lat, lng, saves, interested, going, shares, published, friends);
    }

    private static Ranker.Candidate at(Instant starts) {
        return candidate("music-concerts", starts, null, null, 0, 0, 0, 0, null, 0);
    }

    private static Ranker.Profile signedIn(Map<String, String> interests, Set<String> recent, Double lat, Double lng) {
        return new Ranker.Profile(true, interests, recent, lat, lng);
    }

    // ------------------------------------------------------------------ interest

    @Test
    void interestIsOneForAnInterestCategoryAndPointFourForRecentActivity() {
        Ranker.Profile profile = signedIn(Map.of("comedy", "Stand-up"), Set.of("nightlife"), null, null);
        assertEquals(1.0, Ranker.interest(candidate("comedy", NOW, null, null, 0, 0, 0, 0, null, 0), profile));
        assertEquals(0.4, Ranker.interest(candidate("nightlife", NOW, null, null, 0, 0, 0, 0, null, 0), profile));
        assertEquals(0.0, Ranker.interest(candidate("workshops", NOW, null, null, 0, 0, 0, 0, null, 0), profile));
    }

    @Test
    void anExtraCategoryCountsForInterest() {
        Ranker.Candidate c = new Ranker.Candidate(UUID.randomUUID(), "workshops", List.of("comedy"), NOW, null, null, 0, 0, 0, 0, null, 0);
        assertEquals(1.0, Ranker.interest(c, signedIn(Map.of("comedy", "Stand-up"), Set.of(), null, null)));
    }

    @Test
    void anonymousViewersHaveNoInterestTerm() {
        assertEquals(0.0, Ranker.interest(candidate("comedy", NOW, null, null, 0, 0, 0, 0, null, 0), Ranker.Profile.anonymous(null, null)));
    }

    // ------------------------------------------------------------------ proximity

    @Test
    void proximityDecaysWithDistanceAndIsHalfWithoutCoordinates() {
        assertEquals(0.5, Ranker.proximity(null));
        assertEquals(1.0, Ranker.proximity(0d), 1e-9);
        assertEquals(Math.exp(-1), Ranker.proximity(15d), 1e-9);
        assertTrue(Ranker.proximity(2d) > Ranker.proximity(10d));
    }

    // ------------------------------------------------------------------ timing

    @Test
    void timingIsOneTodayPointEightFiveWithin48HoursPointSevenOnTheWeekendThenDecays() {
        assertEquals(1.0, Ranker.timing(NOW.plus(Duration.ofHours(8)), NOW, IST));            // today 18:00
        assertEquals(0.85, Ranker.timing(NOW.plus(Duration.ofHours(30)), NOW, IST));          // Thursday 16:00, within 48 h
        // Friday 2 Jan 2027 17:00 IST is 55 h away but inside the weekend window
        assertEquals(0.7, Ranker.timing(ZonedDateTime.of(2027, 1, 1, 18, 0, 0, 0, IST).toInstant(), NOW, IST));
        Instant ten = NOW.plus(Duration.ofDays(10));
        assertEquals(Math.exp(-10d / 14d), Ranker.timing(ten, NOW, IST), 1e-3);
        assertTrue(Ranker.timing(NOW.plus(Duration.ofDays(5)), NOW, IST) > Ranker.timing(NOW.plus(Duration.ofDays(20)), NOW, IST));
    }

    @Test
    void timingUsesTheCityTimeZoneAroundMidnight() {
        // 23:30 IST on 30 Dec is 18:00 UTC; an event at 00:30 IST (31 Dec) is tomorrow in IST, so only 0.85 even though it is 1 hour away
        Instant lateNow = ZonedDateTime.of(2026, 12, 30, 23, 30, 0, 0, IST).toInstant();
        Instant after = ZonedDateTime.of(2026, 12, 31, 0, 30, 0, 0, IST).toInstant();
        assertEquals(0.85, Ranker.timing(after, lateNow, IST));
        Instant earlyNow = ZonedDateTime.of(2026, 12, 31, 0, 15, 0, 0, IST).toInstant();
        assertEquals(1.0, Ranker.timing(after, earlyNow, IST));
        // the same two instants seen from UTC are on the same calendar day, which is why the zone matters
        assertEquals(1.0, Ranker.timing(after, lateNow, ZoneId.of("UTC")));
    }

    @Test
    void anEventThatStartedEarlierTodayStillCountsAsToday() {
        assertEquals(1.0, Ranker.timing(NOW.minus(Duration.ofHours(3)), NOW, IST));
        assertEquals(0.7, Ranker.timing(NOW.minus(Duration.ofDays(2)), NOW, IST));
    }

    @Test
    void undatedSuggestionsGetAFlatTimingScore() {
        assertEquals(0.3, Ranker.timing(null, NOW, IST));
    }

    // ------------------------------------------------------------------ popularity and freshness

    @Test
    void popularityIsTheLogOfWeightedEngagementCappedAtOne() {
        assertEquals(0.0, Ranker.popularity(0, 0, 0, 0));
        double expected = Math.log(1 + 3 + 2 * 4 + 3 * 5 + 2 * 1) / Math.log(201);
        assertEquals(expected, Ranker.popularity(3, 4, 5, 1), 1e-9);
        assertEquals(1.0, Ranker.popularity(1000, 1000, 1000, 1000));
        assertTrue(Ranker.popularity(0, 0, 10, 0) > Ranker.popularity(10, 0, 0, 0));
    }

    @Test
    void freshnessIsOneForThreeDaysThenFallsLinearlyToZeroAtThirty() {
        assertEquals(1.0, Ranker.freshness(NOW.minus(Duration.ofDays(1)), NOW));
        assertEquals(1.0, Ranker.freshness(NOW.minus(Duration.ofHours(71)), NOW));
        assertEquals(0.5, Ranker.freshness(NOW.minus(Duration.ofSeconds((long) (16.5 * 86400))), NOW), 1e-6);
        assertEquals(0.0, Ranker.freshness(NOW.minus(Duration.ofDays(30)), NOW), 1e-9);
        assertEquals(0.0, Ranker.freshness(NOW.minus(Duration.ofDays(90)), NOW));
        assertEquals(0.0, Ranker.freshness(null, NOW));
    }

    // ------------------------------------------------------------------ weights

    @Test
    void signedInWeightsAreAppliedToEveryTerm() {
        Ranker.Profile profile = signedIn(Map.of("comedy", "Stand-up"), Set.of(), 12.97, 77.59);
        Ranker.Candidate c = candidate("comedy", NOW.plus(Duration.ofHours(4)), 12.97, 77.59, 10, 10, 10, 0, NOW.minus(Duration.ofDays(1)), 0);
        Ranker.Scored s = Ranker.score(c, profile, NOW, IST, "en");
        double expected = 0.30 * 1.0 + 0.25 * 1.0 + 0.20 * 1.0 + 0.15 * Ranker.popularity(10, 10, 10, 0) + 0.10 * 1.0;
        assertEquals(expected, s.score(), 1e-9);
        assertEquals(1.0, s.interest());
        assertEquals(1.0, s.proximity(), 1e-9);
    }

    @Test
    void anonymousWeightsDropInterestAndShiftToProximityTimingAndPopularity() {
        Ranker.Candidate c = candidate("comedy", NOW.plus(Duration.ofHours(4)), 12.97, 77.59, 10, 10, 10, 0, NOW.minus(Duration.ofDays(1)), 0);
        Ranker.Scored s = Ranker.score(c, Ranker.Profile.anonymous(12.97, 77.59), NOW, IST, "en");
        double expected = 0.35 * 1.0 + 0.30 * 1.0 + 0.25 * Ranker.popularity(10, 10, 10, 0) + 0.10 * 1.0;
        assertEquals(expected, s.score(), 1e-9);
        assertEquals(0.0, s.interest());
    }

    @Test
    void withoutCoordinatesProximityContributesAHalf() {
        Ranker.Scored s = Ranker.score(at(NOW.plus(Duration.ofDays(40))), Ranker.Profile.anonymous(null, null), NOW, IST, "en");
        assertEquals(0.5, s.proximity());
        assertEquals(0.35 * 0.5 + 0.30 * s.timing(), s.score(), 1e-9);
    }

    // ------------------------------------------------------------------ ranking order

    @Test
    void rankSortsByScoreThenEarlierStartThenId() {
        Ranker.Profile profile = Ranker.Profile.anonymous(null, null);
        Ranker.Candidate today = at(NOW.plus(Duration.ofHours(5)));
        Ranker.Candidate later = at(NOW.plus(Duration.ofDays(20)));
        List<Ranker.Scored> ranked = Ranker.rank(List.of(later, today), profile, NOW, IST, "en");
        assertEquals(today.id(), ranked.get(0).candidate().id());
        Instant same = NOW.plus(Duration.ofDays(9));
        Ranker.Candidate a = at(same), b = at(same);
        List<Ranker.Scored> ties = Ranker.rank(List.of(a, b), profile, NOW, IST, "en");
        UUID first = a.id().compareTo(b.id()) < 0 ? a.id() : b.id();
        assertEquals(first, ties.get(0).candidate().id());
    }

    @Test
    void anInterestMatchOutranksAnEqualEventForASignedInViewer() {
        Ranker.Profile profile = signedIn(Map.of("comedy", "Stand-up"), Set.of(), null, null);
        Ranker.Candidate comedy = candidate("comedy", NOW.plus(Duration.ofDays(6)), null, null, 0, 0, 0, 0, null, 0);
        Ranker.Candidate other = candidate("workshops", NOW.plus(Duration.ofDays(6)), null, null, 0, 0, 0, 0, null, 0);
        assertEquals(comedy.id(), Ranker.rank(List.of(other, comedy), profile, NOW, IST, "en").get(0).candidate().id());
    }

    // ------------------------------------------------------------------ reasons

    @Test
    void reasonsNameTheTopTwoContributorsInEnglish() {
        Ranker.Profile profile = signedIn(Map.of("comedy", "Stand-up"), Set.of(), 12.9716, 77.5946);
        Ranker.Candidate c = candidate("comedy", NOW.plus(Duration.ofHours(4)), 12.99, 77.59, 0, 0, 12, 0, NOW.minus(Duration.ofDays(20)), 0);
        List<String> reasons = Ranker.score(c, profile, NOW, IST, "en").reasons();
        assertEquals(2, reasons.size());
        assertEquals("Matches your interest in Stand-up", reasons.get(0));
        assertTrue(reasons.get(1).endsWith("km away") || reasons.get(1).equals("Happening today"), reasons.toString());
    }

    @Test
    void everyReasonKindExistsInEnglishAndHindi() {
        Ranker.Profile en = signedIn(Map.of("comedy", "Stand-up"), Set.of(), 12.9716, 77.5946);
        Ranker.Candidate c = candidate("comedy", NOW.plus(Duration.ofHours(2)), 12.9716, 77.5946, 4, 3, 12, 0, NOW.minus(Duration.ofHours(5)), 3);
        List<String> english = Ranker.score(c, en, NOW, IST, "en").reasons();
        List<String> hindi = Ranker.score(c, new Ranker.Profile(true, Map.of("comedy", "स्टैंड-अप"), Set.of(), 12.9716, 77.5946), NOW, IST, "hi").reasons();
        assertEquals("3 people you follow are interested", english.get(0));
        assertEquals("आपके फ़ॉलो किए 3 लोगों की दिलचस्पी है", hindi.get(0));
        assertEquals(2, english.size());
        assertEquals(2, hindi.size());
        assertTrue(hindi.get(1).contains("स्टैंड-अप") || hindi.get(1).contains("किमी") || hindi.get(1).contains("आज") || hindi.get(1).contains("लोग"), hindi.toString());
    }

    @Test
    void hindiAndEnglishTextForEachTerm() {
        Ranker.Profile profile = signedIn(Map.of("comedy", "Stand-up"), Set.of(), 12.9716, 77.5946);
        // interest only matters most: make it the single strongest contributor, then read each language
        Ranker.Candidate interest = candidate("comedy", NOW.plus(Duration.ofDays(40)), null, null, 0, 0, 0, 0, null, 0);
        assertEquals(List.of("Matches your interest in Stand-up"), Ranker.score(interest, signedIn(Map.of("comedy", "Stand-up"), Set.of(), null, null), NOW, IST, "en").reasons());
        assertEquals(List.of("आपकी पसंद: स्टैंड-अप"), Ranker.score(interest, signedIn(Map.of("comedy", "स्टैंड-अप"), Set.of(), null, null), NOW, IST, "hi").reasons());
        Ranker.Candidate today = candidate("workshops", NOW.plus(Duration.ofHours(3)), null, null, 0, 0, 0, 0, null, 0);
        assertTrue(Ranker.score(today, profile, NOW, IST, "en").reasons().contains("Happening today"));
        assertTrue(Ranker.score(today, profile, NOW, IST, "hi").reasons().contains("आज ही है"));
        Ranker.Candidate tomorrow = candidate("workshops", NOW.plus(Duration.ofHours(24)), null, null, 0, 0, 0, 0, null, 0);
        assertTrue(Ranker.score(tomorrow, profile, NOW, IST, "en").reasons().contains("Happening tomorrow"));
        assertTrue(Ranker.score(tomorrow, profile, NOW, IST, "hi").reasons().contains("कल है"));
        Ranker.Candidate weekend = candidate("workshops", ZonedDateTime.of(2027, 1, 2, 11, 0, 0, 0, IST).toInstant(), null, null, 0, 0, 0, 0, null, 0);
        assertTrue(Ranker.score(weekend, Ranker.Profile.anonymous(null, null), NOW, IST, "en").reasons().contains("This weekend"));
        assertTrue(Ranker.score(weekend, Ranker.Profile.anonymous(null, null), NOW, IST, "hi").reasons().contains("इस वीकेंड"));
        Ranker.Candidate crowd = candidate("workshops", NOW.plus(Duration.ofDays(30)), null, null, 0, 0, 1, 0, null, 0);
        assertTrue(Ranker.score(crowd, Ranker.Profile.anonymous(null, null), NOW, IST, "en").reasons().contains("1 person is going"));
        Ranker.Candidate crowd2 = candidate("workshops", NOW.plus(Duration.ofDays(30)), null, null, 0, 7, 0, 0, null, 0);
        assertTrue(Ranker.score(crowd2, Ranker.Profile.anonymous(null, null), NOW, IST, "en").reasons().contains("7 people are interested"));
        assertTrue(Ranker.score(crowd2, Ranker.Profile.anonymous(null, null), NOW, IST, "hi").reasons().contains("7 लोगों की दिलचस्पी है"));
        Ranker.Candidate fresh = candidate("workshops", NOW.plus(Duration.ofDays(30)), null, null, 0, 0, 0, 0, NOW.minus(Duration.ofHours(4)), 0);
        assertTrue(Ranker.score(fresh, Ranker.Profile.anonymous(null, null), NOW, IST, "en").reasons().contains("Just added"));
        assertTrue(Ranker.score(fresh, Ranker.Profile.anonymous(null, null), NOW, IST, "hi").reasons().contains("अभी जुड़ा है"));
    }

    @Test
    void distanceReasonOnlyAppearsWhenTheViewerSentCoordinates() {
        Ranker.Candidate c = candidate("workshops", NOW.plus(Duration.ofDays(30)), 12.99, 77.59, 0, 0, 0, 0, null, 0);
        assertFalse(Ranker.score(c, Ranker.Profile.anonymous(null, null), NOW, IST, "en").reasons().stream().anyMatch(r -> r.contains("km")));
        assertTrue(Ranker.score(c, Ranker.Profile.anonymous(12.9716, 77.5946), NOW, IST, "en").reasons().stream().anyMatch(r -> r.endsWith("km away")));
        assertTrue(Ranker.score(c, Ranker.Profile.anonymous(12.9716, 77.5946), NOW, IST, "hi").reasons().stream().anyMatch(r -> r.endsWith("किमी दूर")));
    }

    @Test
    void friendsReasonIsOnlyForSignedInViewers() {
        Ranker.Candidate c = candidate("workshops", NOW.plus(Duration.ofDays(30)), null, null, 0, 0, 0, 0, null, 2);
        assertTrue(Ranker.score(c, Ranker.Profile.anonymous(null, null), NOW, IST, "en").reasons().stream().noneMatch(r -> r.contains("follow")));
        assertEquals("2 people you follow are interested", Ranker.score(c, signedIn(Map.of(), Set.of(), null, null), NOW, IST, "en").reasons().get(0));
    }
}
