package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.LatLng;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.mockito.Mockito;
import org.mockito.invocation.Invocation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * The hot paths with 25,000 places. Every SELECT a request really runs is captured and explained, so the plans cannot drift from the
 * code: none may scan all venues or all going entries, and each request must stay fast. Plans are written to target/places-perf.txt.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PlacesPerformanceTest extends PlacesIntegrationTest {
    private static final int CITIES = 8;
    private static final int VENUES_PER_CITY = 3125;
    private static final int USERS = 2000;
    private static final double LAT = 5.0;
    private static final double LNG = 60.0;
    private static final Pattern FULL_SCAN = Pattern.compile("Seq Scan on (venues|venue_visits)\\b");
    private static final Pattern EXECUTION = Pattern.compile("Execution Time: ([0-9.]+) ms");

    @MockitoSpyBean Db spy;
    @Autowired PlacesHomeSections home;

    private final List<UUID> cities = new ArrayList<>();
    private final StringBuilder report = new StringBuilder();
    private TestUser viewer;
    private UUID busyVenue;

    @BeforeAll
    void seed() {
        for (int c = 0; c < CITIES; c++) {
            UUID city = newCity(IST);
            db.update("UPDATE irl.cities SET center = ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography WHERE id = :c",
                    Db.p("c", city, "lat", LAT, "lng", LNG + 2 * c));
            db.update("INSERT INTO irl.venues (id, city_id, slug, name, locality, location, category_ids, kind, status, confidence, source, attribution, venue_type, popularity, osm_ref) "
                    + "SELECT gen_random_uuid(), :c, 'perf-' || g, "
                    + "(ARRAY['Blue','Green','Old','Royal','Little','Urban','Sunny','Silver'])[1 + g % 8] || ' ' "
                    + "|| (ARRAY['Tokai','Table','Corner','House','Courtyard','Bistro','Point','Grove','Yard','Hall','Mill'])[1 + (g / 8) % 11] || ' ' || g, "
                    + "'Ward ' || (g % 60), "
                    + "ST_SetSRID(ST_MakePoint(:lng + (((g * 6151) % 1000) / 1000.0 - 0.5) * 0.6, :lat + (((g * 7907) % 997) / 997.0 - 0.5) * 0.6), 4326)::geography, "
                    + "ARRAY['food-cafes'], 'venue', 'active', 'confirmed', 'osm', '© OpenStreetMap contributors', "
                    + "(ARRAY['restaurant','restaurant','restaurant','restaurant','restaurant','cafe','cafe','cafe','park','fast_food','sports_venue','heritage',"
                    + "'cinema','lake','mall','bar','market','theatre','bookstore','pub','museum','brewery','nightclub','garden'])[1 + (g * 13) % 24], "
                    + "((g * 7919) % 10007) / 10007.0, 'node/' || (:base + g) FROM generate_series(1, :n) g",
                    Db.p("c", city, "lat", LAT, "lng", LNG + 2 * c, "n", VENUES_PER_CITY, "base", 8_000_000_000L + c * 100_000L));
            cities.add(city);
        }
        db.update("INSERT INTO irl.users (id, email, email_verified_at, username, display_name, role, referral_code, adult_confirmed_at, onboarding_done_at, city_id) "
                + "SELECT gen_random_uuid(), 'perfq' || g || '@test.invalid', now(), 'perfq' || g, 'Perf ' || g, 'user', 'PERFQ' || g, now(), now(), :c "
                + "FROM generate_series(1, :n) g", Db.p("c", cities.get(0), "n", USERS));
        db.update("INSERT INTO irl.user_profiles (user_id, visibility, going_visibility) SELECT id, 'public', 'followers' FROM irl.users WHERE username LIKE 'perfq%' "
                + "ON CONFLICT DO NOTHING", Db.p());

        // 30,000 upcoming entries over 30 days (60% of them on 200 popular places per city) and 10,000 past ones
        String visits = "INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility) "
                + "SELECT v.id, u.id, CAST(:today AS date) + CAST(:sign * (:first + g % :days) AS int), (ARRAY['public','followers','followers','private'])[1 + (g / 7) % 4] "
                + "FROM generate_series(1, :n) g "
                + "JOIN irl.venues v ON v.city_id = (CAST(:cities AS uuid[]))[1 + g % :cityCount] "
                + "AND v.slug = 'perf-' || (CASE WHEN g % 5 < 3 THEN 1 + (g / 8) % 200 ELSE 1 + (g * 7919::bigint) % :perCity END) "
                + "JOIN irl.users u ON u.username = 'perfq' || (1 + (g * 7) % :users) ON CONFLICT DO NOTHING";
        String cityArray = "{" + String.join(",", cities.stream().map(UUID::toString).toList()) + "}";
        LocalDate today = today(IST);
        db.update(visits, Db.p("today", today, "sign", 1, "first", 0, "days", 30, "n", 30_000, "cities", cityArray, "cityCount", CITIES,
                "perCity", VENUES_PER_CITY, "users", USERS));
        db.update(visits, Db.p("today", today, "sign", -1, "first", 1, "days", 90, "n", 10_000, "cities", cityArray, "cityCount", CITIES,
                "perCity", VENUES_PER_CITY, "users", USERS));

        // the viewer follows 300 people and is followed by 500, the most one going entry notifies
        viewer = newUser("perfviewer");
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) SELECT :v, id, 'accepted' FROM irl.users WHERE username LIKE 'perfq%' ORDER BY username LIMIT 300",
                Db.p("v", viewer.id()));
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) SELECT id, :v, 'accepted' FROM irl.users WHERE username LIKE 'perfq%' ORDER BY username DESC LIMIT 500",
                Db.p("v", viewer.id()));
        db.update("INSERT INTO irl.notifications (user_id, type, title, created_at) SELECT u.id, 'system', 'x', now() - (g || ' hours')::interval "
                + "FROM irl.users u, generate_series(1, 20) g WHERE u.username LIKE 'perfq%'", Db.p());
        busyVenue = db.value("SELECT venue_id FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id WHERE v.city_id = :c AND vv.visit_date >= CAST(:d AS date) "
                + "GROUP BY venue_id ORDER BY count(*) DESC, venue_id LIMIT 1", Db.p("c", cities.get(0), "d", today), UUID.class);
        for (int offset = 0; offset < 5; offset++) {
            db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date) VALUES (:v, :u, :d) ON CONFLICT DO NOTHING",
                    Db.p("v", busyVenue, "u", viewer.id(), "d", today.plusDays(offset)));
        }
        for (String table : List.of("venues", "venue_visits", "users", "user_profiles", "follows", "notifications")) {
            db.update("ANALYZE irl." + table, Db.p());
        }
    }

    @AfterAll
    void remove() throws IOException {
        Files.createDirectories(Path.of("target"));
        Files.writeString(Path.of("target", "places-perf.txt"), report.toString());
        db.update("DELETE FROM irl.venues WHERE city_id IN (:c)", Db.p("c", cities));
        db.update("DELETE FROM irl.users WHERE username LIKE 'perfq%' OR id = :v", Db.p("v", viewer.id()));
        db.update("DELETE FROM irl.cities WHERE id IN (:c)", Db.p("c", cities));
    }

    @Test
    void hotPathsUseIndexesAndStayFast() throws Exception {
        assertEquals((long) CITIES * VENUES_PER_CITY, db.count("SELECT count(*) FROM irl.venues WHERE city_id IN (:c)", Db.p("c", cities)));
        String city = citySlug(cities.get(0));
        String base = "/v1/hangouts?city=" + city;
        String near = "&lat=" + (LAT + 0.01) + "&lng=" + (LNG + 0.01);

        Map<String, Call> calls = new LinkedHashMap<>();
        calls.put("hangouts popular, anonymous", request(base, null));
        calls.put("hangouts popular, signed in", request(base, viewer));
        calls.put("hangouts popular, page at offset 1000", request(base + "&cursor=" + app.irlaround.api.common.Cursors.encodeOffset(1000), viewer));
        calls.put("hangouts popular, type=cafe", request(base + "&type=cafe", viewer));
        calls.put("hangouts popular, category=food-cafes", request(base + "&category=food-cafes", viewer));
        calls.put("hangouts popular, q=tokai", request(base + "&q=tokai", viewer));
        calls.put("hangouts going", request(base + "&sort=going", viewer));
        calls.put("hangouts distance", request(base + "&sort=distance" + near, viewer));
        calls.put("venue going", request("/v1/venues/" + busyVenue + "/going", viewer));
        calls.put("venue going, anonymous", request("/v1/venues/" + busyVenue + "/going", null));
        calls.put("me going", request("/v1/me/going", viewer));
        calls.put("home sections, signed in with location", () -> assertFalse(
                home.sections(cities.get(0), city, viewer.id(), new LatLng(LAT + 0.01, LNG + 0.01)).isEmpty()));
        calls.put("put going (500 followers)", () -> assertEquals(200,
                put("/v1/venues/" + busyVenue + "/going", viewer, body(today(IST).plusDays(10), "followers")).status()));

        List<String> problems = new ArrayList<>();
        for (Map.Entry<String, Call> entry : calls.entrySet()) {
            String label = entry.getKey();
            boolean write = label.startsWith("put");
            Mockito.clearInvocations(spy);
            long started = System.nanoTime();
            entry.getValue().run();
            long once = (System.nanoTime() - started) / 1_000_000;
            List<Invocation> selects = Mockito.mockingDetails(spy).getInvocations().stream().filter(PlacesPerformanceTest::isSelect).toList();
            assertFalse(selects.isEmpty(), label);
            Map<String, Invocation> distinct = new LinkedHashMap<>();
            selects.forEach(i -> distinct.putIfAbsent(i.getArgument(0), i));

            report.append("\n=== ").append(label).append(" ===\n");
            for (Invocation invocation : distinct.values()) {
                String sql = invocation.getArgument(0);
                List<String> plan = db.column("EXPLAIN (ANALYZE, BUFFERS) " + sql, (MapSqlParameterSource) invocation.getArgument(1), String.class);
                String text = String.join("\n", plan);
                report.append("\n-- ").append(sql).append('\n').append(text).append('\n');
                // a deep page ranks the whole city (an eighth of this table), where a sequential scan is the right plan; time still counts
                if (FULL_SCAN.matcher(text).find() && !label.contains("offset")) problems.add(label + ": full scan in " + sql);
                Matcher time = EXECUTION.matcher(text);
                if (!time.find() || Double.parseDouble(time.group(1)) > 100) problems.add(label + ": slow query " + sql);
            }

            if (write) {
                String line = label + ": one call " + once + " ms, " + selects.size() + " selects";
                report.append(line).append('\n');
                System.out.println("PERF " + line);
                continue;
            }
            long[] millis = new long[9];
            for (int i = -3; i < millis.length; i++) {
                rateLimits.reset();
                long start = System.nanoTime();
                entry.getValue().run();
                if (i >= 0) millis[i] = (System.nanoTime() - start) / 1_000_000;
            }
            Arrays.sort(millis);
            long median = millis[millis.length / 2];
            String line = label + ": median " + median + " ms, max " + millis[millis.length - 1] + " ms, " + selects.size() + " selects";
            report.append(line).append('\n');
            System.out.println("PERF " + line);
            if (median >= 100) problems.add(line);
        }
        assertTrue(problems.isEmpty(), String.join("\n", problems));
    }

    private interface Call {
        void run() throws Exception;
    }

    private Call request(String path, TestUser user) {
        return () -> {
            Result result = get(path, user);
            assertEquals(200, result.status(), path + " " + result.body());
        };
    }

    private static boolean isSelect(Invocation invocation) {
        Object[] arguments = invocation.getArguments();
        if (arguments.length < 2 || !(arguments[0] instanceof String sql) || !(arguments[1] instanceof MapSqlParameterSource)) return false;
        String method = invocation.getMethod().getName();
        return !method.equals("update") && (sql.startsWith("SELECT") || sql.startsWith("WITH")) && !sql.contains("pg_advisory");
    }
}
