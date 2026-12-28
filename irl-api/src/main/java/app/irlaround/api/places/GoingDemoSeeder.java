package app.irlaround.api.places;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Development data for the "I'm going" feature: the demo people (usernames demo.*) plan outings over the next 14 days in every live city,
 * with overlap on popular places and a mix of visibilities, so the feature can be seen without real users. Every row has a note starting
 * with {@code [demo]}; {@link #reset()} removes them all. Runs after the demo social graph (order 60), is deterministic and idempotent: a
 * restart only adds the days that have come into range and drops the days that have passed.
 */
@Component
public class GoingDemoSeeder implements Spi.DemoSeeder {
    public static final String PREFIX = "[demo]";
    private static final Logger log = LoggerFactory.getLogger(GoingDemoSeeder.class);
    private static final int DAYS = 14;
    private static final int CREW = 4;
    private static final String[] WINDOWS = {"morning", "afternoon", "evening", "evening", "evening", "late_night"};
    private static final String[] NOTES = {"Catching up with friends", "Trying this place for the first time", "Weekend plan", "Anyone want to join?",
            "Long overdue", "Birthday celebration", "Coffee and a good book", "After work"};

    private record Person(UUID id, String username) { }

    private record City(UUID id, String slug, ZoneId zone) { }

    private final Db db;
    private final Clock clock;

    public GoingDemoSeeder(Db db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    @Override
    public int order() {
        return 65;
    }

    @Override
    @Transactional
    public void seed() {
        List<Person> people = db.list("SELECT id, username FROM irl.users WHERE username LIKE 'demo.%' AND role = 'user' AND status = 'active' ORDER BY username",
                Db.p(), (rs, i) -> new Person(Db.uuid(rs, "id"), rs.getString("username")));
        if (people.size() < CREW) {
            log.info("Going demo data skipped: no demo people yet");
            return;
        }
        List<City> cities = db.list("SELECT id, slug, timezone FROM irl.cities WHERE status = 'live' ORDER BY sort_order, slug", Db.p(),
                (rs, i) -> new City(Db.uuid(rs, "id"), rs.getString("slug"), ZoneId.of(rs.getString("timezone"))));
        db.update("DELETE FROM irl.venue_visits WHERE note LIKE :p AND visit_date < current_date - 1", Db.p("p", PREFIX + "%"));

        int inserted = 0;
        Set<String> busy = new HashSet<>(); // a person is in one city per day
        for (int offset = 0; offset < DAYS; offset++) {
            for (int c = 0; c < cities.size(); c++) {
                City city = cities.get(c);
                List<UUID> places = db.column("SELECT id FROM irl.venues WHERE city_id = :c AND status = 'active' ORDER BY popularity DESC, id LIMIT 60",
                        Db.p("c", city.id()), UUID.class);
                if (places.size() < 6) continue;
                LocalDate date = LocalDate.now(clock.withZone(city.zone())).plusDays(offset);
                boolean weekend = date.getDayOfWeek() == DayOfWeek.FRIDAY || date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY;
                Random random = new Random((city.slug() + date).hashCode());
                List<UUID> hot = new ArrayList<>();
                for (int h = 0; h < 3; h++) hot.add(places.get(random.nextInt(Math.min(12, places.size()))));
                for (int k = 0; k < CREW; k++) {
                    Person person = people.get(Math.floorMod(c * 3 + k, people.size()));
                    if (!busy.add(person.id() + "|" + date)) continue;
                    Random mine = new Random((city.slug() + date + person.username()).hashCode());
                    if (mine.nextDouble() > (weekend ? 0.9 : 0.55)) {
                        busy.remove(person.id() + "|" + date);
                        continue;
                    }
                    int entries = mine.nextDouble() < 0.2 ? 2 : 1;
                    for (int e = 0; e < entries; e++) {
                        UUID venue = mine.nextDouble() < 0.7 ? hot.get(mine.nextInt(hot.size())) : places.get(mine.nextInt(places.size()));
                        double v = mine.nextDouble();
                        String visibility = v < 0.40 ? "public" : v < 0.85 ? "followers" : "private";
                        MapSqlParameterSource row = Db.p("v", venue, "u", person.id(), "d", date, "w", WINDOWS[mine.nextInt(WINDOWS.length)],
                                "vis", visibility, "n", PREFIX + " " + NOTES[mine.nextInt(NOTES.length)]);
                        inserted += db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, time_window, visibility, note) "
                                + "VALUES (:v, :u, :d, :w, :vis, :n) ON CONFLICT DO NOTHING", row);
                    }
                }
            }
        }
        log.info("Going demo data ready ({} new entries)", inserted);
    }

    /** Removes every demo going entry. */
    @Transactional
    public int reset() {
        return db.update("DELETE FROM irl.venue_visits WHERE note LIKE :p", Db.p("p", PREFIX + "%"));
    }
}
