package app.irlaround.api.events;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.model.Dtos.Price;
import org.junit.jupiter.api.Test;

class EventsUnitTest {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private static Instant ist(int y, int m, int d, int h, int min) {
        return ZonedDateTime.of(y, m, d, h, min, 0, 0, IST).toInstant();
    }

    // ------------------------------------------------------------------ windows (city time zone)

    @Test
    void todayAndTomorrowFollowTheCityMidnightNotUtc() {
        Instant late = ist(2026, 12, 30, 23, 30);   // 18:00 UTC
        Instant early = ist(2026, 12, 31, 0, 30);   // 19:00 UTC, the same UTC date as `late`
        assertTrue(Windows.today(late, IST).contains(ist(2026, 12, 30, 23, 59)));
        assertFalse(Windows.today(late, IST).contains(early));
        assertTrue(Windows.tomorrow(late, IST).contains(early));
        assertTrue(Windows.today(early, IST).contains(early));
        assertFalse(Windows.today(early, IST).contains(ist(2026, 12, 30, 23, 59)));
        assertTrue(Windows.today(late, ZoneId.of("UTC")).contains(early), "from UTC both instants are on the same day, which is why the city zone matters");
    }

    @Test
    void weekKeepsWhatIsAlreadyUnderWayToday() {
        Windows.Window week = Windows.week(ist(2026, 12, 30, 23, 59), IST);
        assertTrue(week.contains(ist(2026, 12, 30, 23, 30)));
        assertFalse(week.contains(ist(2026, 12, 29, 23, 30)));
    }

    @Test
    void weekendIsFridayFivePmToSundayEndAndTheComingOneOnWeekdays() {
        // Wednesday 30 Dec 2026: the coming weekend starts Friday 1 Jan 17:00 and ends Monday 4 Jan 00:00
        Instant wednesday = ist(2026, 12, 30, 10, 0);
        Windows.Window weekend = Windows.weekend(wednesday, IST);
        assertEquals(ist(2027, 1, 1, 17, 0), weekend.start());
        assertEquals(ist(2027, 1, 4, 0, 0), weekend.end());
        assertFalse(weekend.contains(ist(2027, 1, 1, 16, 59)));
        assertTrue(weekend.contains(ist(2027, 1, 1, 17, 0)));
        assertTrue(weekend.contains(ist(2027, 1, 3, 23, 59)));
        assertFalse(weekend.contains(ist(2027, 1, 4, 0, 0)));
        // on Saturday and Sunday it is the weekend that is under way
        assertEquals(ist(2027, 1, 1, 17, 0), Windows.weekend(ist(2027, 1, 2, 12, 0), IST).start());
        assertEquals(ist(2027, 1, 1, 17, 0), Windows.weekend(ist(2027, 1, 3, 12, 0), IST).start());
        // on Monday the next one
        assertEquals(ist(2027, 1, 8, 17, 0), Windows.weekend(ist(2027, 1, 4, 9, 0), IST).start());
        // Friday morning and Friday evening both point at this Friday
        assertEquals(ist(2027, 1, 1, 17, 0), Windows.weekend(ist(2027, 1, 1, 9, 0), IST).start());
    }

    @Test
    void whenRejectsUnknownValuesAndAcceptsNone() {
        assertEquals(null, Windows.of(null, Instant.now(), IST));
        assertEquals(null, Windows.of(" ", Instant.now(), IST));
        assertThrows(ApiException.class, () -> Windows.of("yesterday", Instant.now(), IST));
        Windows.Window week = Windows.of("week", ist(2026, 12, 30, 10, 0), IST);
        assertEquals(ist(2027, 1, 6, 10, 0), week.end());
    }

    @Test
    void windowsRespectDaylightSavingZones() {
        ZoneId ny = ZoneId.of("America/New_York");
        Instant beforeShift = ZonedDateTime.of(2027, 3, 13, 20, 0, 0, 0, ny).toInstant();
        Windows.Window tomorrow = Windows.tomorrow(beforeShift, ny);   // 14 March is only 23 hours long
        assertEquals(23, java.time.Duration.between(tomorrow.start(), tomorrow.end()).toHours());
    }

    // ------------------------------------------------------------------ price labels

    private static Price price(boolean free, String min, String max, String currency, String lang) {
        return PriceLabels.of(free, min == null ? null : new BigDecimal(min), max == null ? null : new BigDecimal(max), currency, lang);
    }

    @Test
    void priceLabelsInEnglish() {
        assertEquals("Free", price(true, null, null, "INR", "en").label());
        assertTrue(price(true, null, null, "INR", "en").isFree());
        assertEquals("₹499", price(false, "499", null, "INR", "en").label().replace(" onwards", ""));
        assertEquals("₹499 onwards", price(false, "499", null, "INR", "en").label());
        assertEquals("₹499 – ₹1,499", price(false, "499", "1499", "INR", "en").label());
        assertEquals("₹499", price(false, "499", "499", "INR", "en").label());
        assertEquals("Up to ₹800", price(false, null, "800", "INR", "en").label());
        assertEquals("₹12,34,567", price(false, "1234567", "1234567", "INR", "en").label());
        assertEquals("$25", price(false, "25", "25", "USD", "en").label());
        assertEquals("Price not listed", price(false, null, null, "INR", "en").label());
        assertEquals("Free", price(false, "0", "0", "INR", "en").label());
        assertEquals("₹499.50", price(false, "499.5", "499.5", "INR", "en").label());
    }

    @Test
    void priceLabelsInHindi() {
        assertEquals("मुफ़्त", price(true, null, null, "INR", "hi").label());
        assertEquals("₹499 से शुरू", price(false, "499", null, "INR", "hi").label());
        assertEquals("₹499 – ₹1,499", price(false, "499", "1499", "INR", "hi").label());
        assertEquals("₹800 तक", price(false, null, "800", "INR", "hi").label());
    }

    // ------------------------------------------------------------------ keys

    @Test
    void dedupeKeyIgnoresCaseAndPunctuationButNotDateOrPlace() {
        UUID venue = UUID.randomUUID();
        Instant start = ist(2027, 1, 10, 19, 0);
        String a = EventKeys.dedupeKey("Indie Night!", start, IST, venue, null, null);
        assertEquals(a, EventKeys.dedupeKey("  indie   NIGHT ", start, IST, venue, null, null));
        assertEquals(a, EventKeys.dedupeKey("Indie Night", ist(2027, 1, 10, 22, 0), IST, venue, null, null), "same local date");
        assertNotEquals(a, EventKeys.dedupeKey("Indie Night", ist(2027, 1, 11, 19, 0), IST, venue, null, null));
        assertNotEquals(a, EventKeys.dedupeKey("Indie Night", start, IST, UUID.randomUUID(), null, null));
        assertEquals(EventKeys.dedupeKey("Open Mic", start, IST, null, 12.97161, 77.59451), EventKeys.dedupeKey("Open Mic", start, IST, null, 12.97199, 77.59499),
                "locations are rounded to three decimals");
        assertNotEquals(EventKeys.dedupeKey("Open Mic", start, IST, null, 12.9716, 77.5946), EventKeys.dedupeKey("Open Mic", start, IST, null, 12.9816, 77.5946));
        // 23:30 and 00:30 IST are different local dates even though they share a UTC date
        assertNotEquals(EventKeys.dedupeKey("Late Show", ist(2027, 1, 10, 23, 30), IST, venue, null, null), EventKeys.dedupeKey("Late Show", ist(2027, 1, 11, 0, 30), IST, venue, null, null));
    }

    @Test
    void dedupeKeyKeepsLettersOfOtherScripts() {
        Instant start = ist(2027, 1, 10, 19, 0);
        assertEquals(EventKeys.dedupeKey("कविता महफ़िल", start, IST, null, 1.0, 1.0), EventKeys.dedupeKey("कविता  महफ़िल!", start, IST, null, 1.0, 1.0));
        assertNotEquals(EventKeys.dedupeKey("कविता महफ़िल", start, IST, null, 1.0, 1.0), EventKeys.dedupeKey("योग सत्र", start, IST, null, 1.0, 1.0));
    }

    @Test
    void slugsAreKebabCaseWithFourRandomCharacters() {
        assertEquals("indie-night-live", EventKeys.slugBase("Indie Night, Live!"));
        assertEquals("event", EventKeys.slugBase("कविता महफ़िल"));
        assertTrue(EventKeys.slugCandidate("Indie Night").matches("indie-night-[a-z0-9]{4}"));
        assertTrue(EventKeys.slugBase("x".repeat(200)).length() <= 60);
        assertTrue(EventKeys.slugCandidate("Café Crème — évènement").startsWith("cafe-creme-evenement-"));
    }
}
