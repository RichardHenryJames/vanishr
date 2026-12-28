package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Account deletion, data export, the 90 day purge and the demo data of the "I'm going" feature. */
class PlacesDataLifecycleTest extends PlacesIntegrationTest {
    @Autowired PlacesData data;
    @Autowired GoingPurgeJob purge;
    @Autowired GoingDemoSeeder seeder;
    @Autowired List<Spi.ErasureContributor> erasers;
    @Autowired List<Spi.ExportContributor> exporters;

    long entries(TestUser user) {
        return db.count("SELECT count(*) FROM irl.venue_visits WHERE user_id = :u", Db.p("u", user.id()));
    }

    long notifications(TestUser recipient) {
        return db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type LIKE 'going%'", Db.p("u", recipient.id()));
    }

    @Test
    void accountDeletionRemovesEntriesAndTheNotificationsThatAnnouncedThem() throws Exception {
        assertTrue(erasers.contains(data) && exporters.contains(data), "registered with the account deletion and export machinery");
        UUID venue = newVenue(newCity(IST), "Erase Cafe", "cafe", 0.5);
        TestUser leaving = newUser("leaving");
        TestUser friend = newUser("friend");
        follow(friend, leaving);
        follow(leaving, friend);
        LocalDate date = today(IST).plusDays(2);
        assertEquals(200, going(leaving, venue, date, "followers").status());
        assertEquals(200, going(friend, venue, date.plusDays(1), "followers").status());
        assertEquals(1, notifications(friend));
        assertEquals(1, notifications(leaving));

        data.erase(leaving.id());

        assertEquals(0, entries(leaving));
        assertEquals(0, notifications(friend), "nothing keeps saying where the deleted person planned to be");
        assertEquals(1, entries(friend), "other people's plans stay");
        assertEquals(1, notifications(leaving), "what the person received is the notification module's to delete");
    }

    @Test
    void exportListsOnlyTheOwnersEntries() {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "Export Cafe", "cafe", 0.5);
        TestUser me = newUser("exporter");
        TestUser other = newUser("other");
        LocalDate date = today(IST).plusDays(1);
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, time_window, visibility, note) VALUES (:v, :u, :d, 'evening', 'private', 'mine')",
                Db.p("v", venue, "u", me.id(), "d", date));
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, note) VALUES (:v, :u, :d, 'theirs')", Db.p("v", venue, "u", other.id(), "d", date));

        List<?> going = (List<?>) data.export(me.id()).get("going");
        assertEquals(1, going.size());
        Map<?, ?> row = (Map<?, ?>) going.get(0);
        assertEquals(date.toString(), row.get("date"));
        assertEquals(venue, row.get("venueId"));
        assertEquals("Export Cafe", row.get("venue"));
        assertEquals(citySlug(city), row.get("city"));
        assertEquals("evening", row.get("window"));
        assertEquals("private", row.get("visibility"));
        assertEquals("mine", row.get("note"));
    }

    @Test
    void thePurgeKeepsNinetyDaysOfHistory() {
        UUID venue = newVenue(newCity(IST), "Old Cafe", "cafe", 0.5);
        TestUser me = newUser("history");
        LocalDate now = LocalDate.now();
        for (int ago : new int[]{0, 30, 90, 93, 400}) {
            db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date) VALUES (:v, :u, :d)", Db.p("v", venue, "u", me.id(), "d", now.minusDays(ago)));
        }
        assertTrue(purge.purge() >= 2);
        List<LocalDate> left = db.column("SELECT visit_date FROM irl.venue_visits WHERE user_id = :u ORDER BY visit_date DESC", Db.p("u", me.id()), LocalDate.class);
        assertEquals(List.of(now, now.minusDays(30), now.minusDays(90)), left);
    }

    @Test
    void demoDataOverlapsInEveryLiveCityAndCanBeRemoved() {
        List<UUID> cities = db.column("SELECT id FROM irl.cities WHERE status = 'live'", Db.p(), UUID.class);
        List<UUID> venues = new ArrayList<>();
        for (UUID city : cities) for (int i = 0; i < 8; i++) venues.add(newVenue(city, "Demo Seed Place " + i, "cafe", 0.99 - i * 0.01));
        List<TestUser> demo = new ArrayList<>();
        for (int i = 0; i < 16; i++) {
            TestUser person = newUser("demo.seed" + i);
            db.update("UPDATE irl.users SET city_id = :c WHERE id = :u", Db.p("c", cities.get(i % cities.size()), "u", person.id()));
            demo.add(person);
        }
        TestUser real = newUser("realperson");
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, note) VALUES (:v, :u, :d, :n)",
                Db.p("v", venues.get(0), "u", real.id(), "d", today(IST).plusDays(1), "n", "[demo] typed by a real person"));
        try {
            seeder.seed();
            long seeded = db.count("SELECT count(*) FROM irl.venue_visits WHERE note LIKE '[demo]%' AND user_id <> :r", Db.p("r", real.id()));
            assertTrue(seeded > 100, "enough to see the feature: " + seeded);
            assertEquals(cities.size(), db.count("SELECT count(DISTINCT v.city_id) FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id WHERE vv.note LIKE '[demo]%'", Db.p()));
            assertEquals(3, db.count("SELECT count(DISTINCT visibility) FROM irl.venue_visits WHERE note LIKE '[demo]%'", Db.p()));
            assertTrue(db.count("SELECT count(*) FROM (SELECT venue_id, visit_date FROM irl.venue_visits WHERE note LIKE '[demo]%' GROUP BY 1, 2 HAVING count(*) > 1) t", Db.p()) > 10,
                    "people overlap at the same place and day");
            assertEquals(0, db.count("SELECT count(*) FROM irl.venue_visits WHERE note LIKE '[demo]%' AND (visit_date < :t OR visit_date > :e) AND user_id <> :r",
                    Db.p("t", today(IST), "e", today(IST).plusDays(13), "r", real.id())));
            assertEquals(0, db.count("SELECT count(*) FROM (SELECT vv.user_id, vv.visit_date FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id "
                    + "WHERE vv.note LIKE '[demo]%' GROUP BY 1, 2 HAVING count(DISTINCT v.city_id) > 1) t", Db.p()), "nobody is in two cities on one day");

            Set<String> before = snapshot();
            seeder.seed();
            assertEquals(before, snapshot(), "running again adds nothing");

            assertEquals(seeded, seeder.reset());
            assertEquals(1, entries(real), "a real person's entry is never removed, whatever the note says");
            assertEquals(0, db.count("SELECT count(*) FROM irl.venue_visits vv JOIN irl.users u ON u.id = vv.user_id WHERE u.username LIKE 'demo.%'", Db.p()));
        } finally {
            db.update("DELETE FROM irl.venues WHERE id IN (:ids)", Db.p("ids", venues));
            db.update("DELETE FROM irl.users WHERE id IN (:ids)", Db.p("ids", demo.stream().map(TestUser::id).toList()));
        }
    }

    Set<String> snapshot() {
        return new HashSet<>(db.column("SELECT venue_id::text || user_id::text || visit_date::text FROM irl.venue_visits WHERE note LIKE '[demo]%'", Db.p(), String.class));
    }
}
