package app.vanishr.android;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.time.LocalDate;
import org.junit.Test;

public class NearbyTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 26);

    @Test public void aPersonIsAnAdultOnTheirEighteenthBirthdayAndNotBefore() {
        assertEquals(Nearby.Age.ADULT, Nearby.age(26, 12, 2008, TODAY));
        assertEquals(Nearby.Age.UNDER, Nearby.age(27, 12, 2008, TODAY));
        assertEquals(Nearby.Age.ADULT, Nearby.age(29, 2, 2000, TODAY));
        assertEquals(Nearby.Age.UNDER, Nearby.age(1, 1, 2015, TODAY));
    }

    @Test public void impossibleOrFutureDatesAreNotAnAge() {
        assertEquals(Nearby.Age.INVALID, Nearby.age(31, 2, 1990, TODAY));
        assertEquals(Nearby.Age.INVALID, Nearby.age(0, 5, 1990, TODAY));
        assertEquals(Nearby.Age.INVALID, Nearby.age(5, 13, 1990, TODAY));
        assertEquals(Nearby.Age.INVALID, Nearby.age(1, 1, 1850, TODAY));
        assertEquals(Nearby.Age.INVALID, Nearby.age(1, 1, 2030, TODAY));
    }

    @Test public void aPositionBecomesOnlyTheCellItFallsIn() {
        Nearby.Cell delhi = Nearby.cell(28.6139, 77.2090);
        assertEquals(5144, delhi.x());
        assertEquals(2372, delhi.y());
        // Two points about a kilometre apart share a cell, so the cell says nothing finer than its own size.
        assertEquals(delhi, Nearby.cell(28.6200, 77.2150));
        assertEquals(new Nearby.Cell(0, 0), Nearby.cell(-90, -180));
        assertTrue(Nearby.cell(90, 180).x() >= 7199 && Nearby.cell(90, 180).y() >= 3599);
    }

    @Test public void interestsAreBitsThatToggleAndStayWithinTheFixedList() {
        long chosen = 0;
        chosen = Nearby.toggle(chosen, 0);
        chosen = Nearby.toggle(chosen, 7);
        assertTrue(Nearby.has(chosen, 0));
        assertTrue(Nearby.has(chosen, 7));
        assertFalse(Nearby.has(chosen, 1));
        assertEquals(2, Long.bitCount(chosen));
        assertFalse(Nearby.has(Nearby.toggle(chosen, 7), 7));
        assertEquals(Nearby.INTERESTS, 24);
        assertEquals(30, Nearby.CITIES.length);
    }
}
