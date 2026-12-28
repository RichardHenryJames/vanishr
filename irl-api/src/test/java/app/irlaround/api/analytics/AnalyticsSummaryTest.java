package app.irlaround.api.analytics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AnalyticsSummaryTest extends AdminTestSupport {
    @Autowired AnalyticsRollups rollups;

    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    private static Instant noon(LocalDate day) {
        return day.atTime(12, 0).toInstant(ZoneOffset.UTC);
    }

    /** A city of its own, so the numbers below do not depend on what other tests left in the shared database. */
    private String newCity() {
        String slug = "t" + unique("c").replace("-", "").substring(0, 9);
        db.update("INSERT INTO irl.cities (slug, name, country_code, timezone, currency, center, status) VALUES (:s, :n, 'IN', 'Asia/Kolkata', 'INR', "
                + "ST_SetSRID(ST_MakePoint(77.6, 12.97), 4326)::geography, 'hidden')", Db.p("s", slug, "n", "Test city " + slug));
        return slug;
    }

    private void raw(LocalDate day, String name, UUID user, UUID anon, String city, UUID event) {
        db.update("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, user_id, city_id, entity_type, entity_id, platform, props) VALUES "
                        + "(:at, :name, :anon, :user, :city, :et, :ei, 'android', '{}'::jsonb)",
                Db.p("at", noon(day), "name", name, "anon", anon, "user", user, "city", cityId(city), "et", event == null ? null : "event", "ei", event));
    }

    private TestUser userIn(String city, LocalDate created) {
        TestUser user = newUser("cohort");
        db.update("UPDATE irl.users SET city_id = :c, created_at = :t WHERE id = :u", Db.p("c", cityId(city), "t", noon(created), "u", user.id()));
        return user;
    }

    private JsonNode day(JsonNode summary, LocalDate day) {
        for (JsonNode d : summary.path("daily")) if (d.path("day").asText().equals(day.toString())) return d;
        throw new AssertionError("No row for " + day);
    }

    @Test
    void theSummaryMatchesTheFixturesAcrossRawAndRolledUpDays() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        String city = newCity();
        // far enough back that weeks 1 to 4 of this cohort end before the activity ten days ago, whatever the weekday is today
        LocalDate cohortDay = today.minusDays(52);
        TestUser u1 = userIn(city, cohortDay), u2 = userIn(city, cohortDay), u3 = userIn(city, today.minusDays(3)), u4 = userIn(city, today.minusDays(1)), u5 = userIn(city, today);
        UUID organizer = newOrganizer(owner.id(), "verified");
        UUID e1 = newEvent(owner.id(), "published", unique("Top event"), city), e2 = newEvent(owner.id(), "published", unique("Second event"), city);
        UUID oldEvent = newEvent(owner.id(), "published", unique("Old event"), city);
        db.update("UPDATE irl.events SET organizer_id = :o, interested_count = 3, save_count = 5 WHERE id = :e", Db.p("o", organizer, "e", e1));
        db.update("UPDATE irl.events SET organizer_id = :o, interested_count = 1, save_count = 2 WHERE id = :e", Db.p("o", organizer, "e", e2));
        db.update("UPDATE irl.events SET published_at = now() - interval '100 days' WHERE id = :e", Db.p("e", oldEvent));
        UUID a1 = UUID.randomUUID(), a2 = UUID.randomUUID(), a3 = UUID.randomUUID();

        // today
        for (UUID event : new UUID[]{e1, e1, e2}) raw(today, "event_impression", null, a1, city, event);
        raw(today, "app_open", null, a1, city, null);
        raw(today, "event_save", u1.id(), null, city, e1);
        raw(today, "event_save", null, a1, city, e1);      // anonymous: counts as a save, not as a meaningful user
        raw(today, "plan_created", u3.id(), null, city, null);
        // yesterday
        raw(today.minusDays(1), "event_interested", u1.id(), null, city, e1);
        raw(today.minusDays(1), "event_going", u2.id(), null, city, e1);
        raw(today.minusDays(1), "event_impression", null, a2, city, e2);
        raw(today.minusDays(1), "event_click", null, a2, city, e2);
        // three days ago
        raw(today.minusDays(3), "event_share", u3.id(), null, city, e2);
        raw(today.minusDays(3), "event_save", u3.id(), null, city, e2);
        // ten days ago: outside the raw window, must come from the rollups
        raw(today.minusDays(10), "event_impression", u1.id(), null, city, e1);
        raw(today.minusDays(10), "event_impression", u1.id(), null, city, e1);
        raw(today.minusDays(10), "event_save", u1.id(), null, city, e1);
        raw(today.minusDays(10), "event_impression", null, a3, city, e2);
        // the cohort of week 40 days back: u1 returns in week 1 and 2, u2 in week 2 and 4
        LocalDate week = db.value("SELECT date_trunc('week', created_at AT TIME ZONE 'UTC')::date FROM irl.users WHERE id = :u", Db.p("u", u1.id()), java.sql.Date.class).toLocalDate();
        raw(week.plusDays(8), "app_open", u1.id(), null, city, null);
        raw(week.plusDays(15), "app_open", u1.id(), null, city, null);
        raw(week.plusDays(15), "app_open", u2.id(), null, city, null);
        raw(week.plusDays(30), "app_open", u2.id(), null, city, null);

        // the nightly job rolls old days up and then deletes their raw rows
        for (LocalDate d = today.minusDays(59); d.isBefore(rollups.rawStart()); d = d.plusDays(1)) rollups.rollupDay(d);
        db.update("DELETE FROM irl.analytics_events WHERE city_id = :c AND occurred_at < :s", Db.p("c", cityId(city), "s", noon(rollups.rawStart()).minusSeconds(12 * 3600)));

        Result result = get("/v1/admin/analytics?from=" + today.minusDays(55) + "&city=" + city, mod);
        assertThat(result.status()).isEqualTo(200);
        JsonNode s = result.json();
        assertThat(s.path("range").path("from").asText()).startsWith(today.minusDays(55).toString());
        assertThat(s.path("range").path("to").asText()).startsWith(today.plusDays(1).toString());
        assertThat(s.path("registeredUsers").asLong()).isEqualTo(5);
        assertThat(s.path("newUsers").asLong()).isEqualTo(5);
        assertThat(s.path("dau").asLong()).isEqualTo(3);             // u1, u3, a1 today
        assertThat(s.path("wau").asLong()).isEqualTo(5);             // + u2, a2
        assertThat(s.path("mau").asLong()).isEqualTo(6);             // + a3 from the rolled up day
        assertThat(s.path("weeklyMeaningfulUsers").asLong()).isEqualTo(3); // u1, u2, u3; the anonymous save and old days do not count
        assertThat(s.path("eventsPublished").asLong()).isEqualTo(2);
        assertThat(s.path("impressions").asLong()).isEqualTo(7);
        assertThat(s.path("clicks").asLong()).isEqualTo(1);
        assertThat(s.path("saves").asLong()).isEqualTo(4);
        assertThat(s.path("shares").asLong()).isEqualTo(1);
        assertThat(s.path("interested").asLong()).isEqualTo(1);
        assertThat(s.path("going").asLong()).isEqualTo(1);
        assertThat(s.path("newUsersByCity")).hasSize(1);
        assertThat(s.path("newUsersByCity").get(0).path("citySlug").asText()).isEqualTo(city);
        assertThat(s.path("newUsersByCity").get(0).path("users").asLong()).isEqualTo(5);

        assertThat(s.path("daily")).hasSize(56);
        JsonNode d0 = day(s, today);
        assertThat(d0.path("users").asLong()).isEqualTo(3);
        assertThat(d0.path("impressions").asLong()).isEqualTo(3);
        assertThat(d0.path("saves").asLong()).isEqualTo(2);
        assertThat(d0.path("registrations").asLong()).isEqualTo(1);
        JsonNode d1 = day(s, today.minusDays(1));
        assertThat(d1.path("users").asLong()).isEqualTo(3);
        assertThat(d1.path("impressions").asLong()).isEqualTo(1);
        assertThat(d1.path("interested").asLong()).isEqualTo(1);
        assertThat(d1.path("registrations").asLong()).isEqualTo(1);
        JsonNode d3 = day(s, today.minusDays(3));
        assertThat(d3.path("users").asLong()).isEqualTo(1);
        assertThat(d3.path("saves").asLong()).isEqualTo(1);
        assertThat(d3.path("shares").asLong()).isEqualTo(1);
        JsonNode d10 = day(s, today.minusDays(10));
        assertThat(d10.path("users").asLong()).isEqualTo(2);
        assertThat(d10.path("impressions").asLong()).isEqualTo(3);
        assertThat(d10.path("saves").asLong()).isEqualTo(1);
        assertThat(day(s, cohortDay).path("registrations").asLong()).isEqualTo(2);
        assertThat(day(s, today.minusDays(5)).path("impressions").asLong()).isZero();

        JsonNode cohort = null;
        for (JsonNode c : s.path("retention")) if (c.path("cohortWeek").asText().equals(week.toString())) cohort = c;
        assertThat(cohort).isNotNull();
        assertThat(cohort.path("size").asLong()).isEqualTo(2);
        assertThat(cohort.path("week1").asLong()).isEqualTo(1);
        assertThat(cohort.path("week2").asLong()).isEqualTo(2);
        assertThat(cohort.path("week4").asLong()).isEqualTo(1);

        assertThat(s.path("topEvents")).hasSize(2);
        JsonNode first = s.path("topEvents").get(0), second = s.path("topEvents").get(1);
        assertThat(first.path("eventId").asText()).isEqualTo(e1.toString());
        assertThat(first.path("impressions").asLong()).isEqualTo(4);
        assertThat(first.path("saves").asLong()).isEqualTo(3);
        assertThat(first.path("interested").asLong()).isEqualTo(1);
        assertThat(second.path("eventId").asText()).isEqualTo(e2.toString());
        assertThat(second.path("impressions").asLong()).isEqualTo(3);
        assertThat(second.path("saves").asLong()).isEqualTo(1);

        assertThat(s.path("organizerActivity")).hasSize(1);
        JsonNode activity = s.path("organizerActivity").get(0);
        assertThat(activity.path("organizerId").asText()).isEqualTo(organizer.toString());
        assertThat(activity.path("eventsPublished").asLong()).isEqualTo(2);
        assertThat(activity.path("interested").asLong()).isEqualTo(4);
        assertThat(activity.path("saves").asLong()).isEqualTo(7);
    }

    @Test
    void aShorterRangeOnlyCountsItsOwnDays() throws Exception {
        TestUser mod = moderator();
        String city = newCity();
        UUID anon = UUID.randomUUID();
        UUID event = newEvent(mod.id(), "published", unique("Range event"), city);
        raw(today, "event_impression", null, anon, city, event);
        raw(today.minusDays(2), "event_impression", null, anon, city, event);
        raw(today.minusDays(4), "event_impression", null, anon, city, event);
        JsonNode s = get("/v1/admin/analytics?from=" + today.minusDays(2) + "&to=" + today.minusDays(1) + "&city=" + city, mod).json();
        assertThat(s.path("impressions").asLong()).isEqualTo(1);
        assertThat(s.path("daily")).hasSize(2);
        assertThat(s.path("dau").asLong()).isZero(); // as of the last day of the range
        assertThat(s.path("wau").asLong()).isEqualTo(1);
        JsonNode defaults = get("/v1/admin/analytics?city=" + city, mod).json();
        assertThat(defaults.path("daily")).hasSize(30);
        assertThat(defaults.path("impressions").asLong()).isEqualTo(3);
        assertThat(defaults.path("range").path("to").asText()).startsWith(today.plusDays(1).toString());
    }

    @Test
    void badRangesAndCitiesAreRefused() throws Exception {
        TestUser mod = moderator();
        assertThat(get("/v1/admin/analytics?from=" + today + "&to=" + today.minusDays(1), mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/analytics?from=" + today.minusDays(400), mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/analytics?from=yesterday", mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/analytics?city=atlantis", mod).status()).isEqualTo(400);
        // the future is clamped to today
        JsonNode s = get("/v1/admin/analytics?to=" + today.plusDays(30), mod).json();
        assertThat(s.path("range").path("to").asText()).startsWith(today.plusDays(1).toString());
        assertThat(get("/v1/admin/analytics?from=" + today.minusDays(1) + "T10:00:00Z&to=" + today + "T01:00:00Z", mod).json().path("daily")).hasSize(2);
    }

    // ------------------------------------------------------------------ rollups

    @Test
    void rollingADayUpTwiceGivesTheSameRowsAndPicksUpLateEvents() {
        String city = newCity();
        LocalDate day = today.minusDays(12);
        UUID a = UUID.randomUUID(), b = UUID.randomUUID(), user = newUser("u").id(), event = UUID.randomUUID();
        raw(day, "event_impression", null, a, city, event);
        raw(day, "event_impression", null, b, city, event);
        raw(day, "event_save", user, a, city, event);
        Map<String, Long> first = rollups.rollupDay(day);
        assertThat(first.get("entities")).isGreaterThanOrEqualTo(2);
        String snapshot = snapshot(day, city);
        Map<String, Long> second = rollups.rollupDay(day);
        assertThat(second).isEqualTo(first);
        assertThat(snapshot(day, city)).isEqualTo(snapshot);
        assertThat(db.value("SELECT events FROM irl.analytics_daily WHERE day = :d AND name = 'event_impression' AND city_id = :c AND platform = 'android'",
                Db.p("d", java.sql.Date.valueOf(day), "c", cityId(city)), Long.class)).isEqualTo(2);
        assertThat(db.value("SELECT users FROM irl.analytics_daily WHERE day = :d AND name = '_active' AND city_id = :c AND platform = 'all'",
                Db.p("d", java.sql.Date.valueOf(day), "c", cityId(city)), Long.class)).isEqualTo(3);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_daily WHERE day = :d AND name = '_active' AND city_id = :nil AND platform = 'all'",
                Db.p("d", java.sql.Date.valueOf(day), "nil", AnalyticsRollups.NO_CITY))).isEqualTo(1);
        assertThat(db.value("SELECT events FROM irl.analytics_entity_days WHERE day = :d AND entity_id = :e AND name = 'event_impression'",
                Db.p("d", java.sql.Date.valueOf(day), "e", event), Long.class)).isEqualTo(2);
        // a late event changes the numbers on the next run, without double counting the old ones
        raw(day, "event_impression", null, UUID.randomUUID(), city, event);
        rollups.rollupDay(day);
        assertThat(db.value("SELECT events FROM irl.analytics_daily WHERE day = :d AND name = 'event_impression' AND city_id = :c AND platform = 'android'",
                Db.p("d", java.sql.Date.valueOf(day), "c", cityId(city)), Long.class)).isEqualTo(3);
        assertThat(db.value("SELECT events FROM irl.analytics_entity_days WHERE day = :d AND entity_id = :e AND name = 'event_impression'",
                Db.p("d", java.sql.Date.valueOf(day), "e", event), Long.class)).isEqualTo(3);
    }

    @Test
    void daysOutsideTheRetentionWindowAreLeftAloneAndTheFutureIsRefused() {
        LocalDate ancient = today.minusDays(200);
        db.update("INSERT INTO irl.analytics_daily (day, name, city_id, platform, events, users) VALUES (:d, 'app_open', :nil, 'web', 42, 7)",
                Db.p("d", java.sql.Date.valueOf(ancient), "nil", AnalyticsRollups.NO_CITY));
        assertThat(rollups.rollupDay(ancient)).containsEntry("skipped", 1L);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_daily WHERE day = :d AND events = 42", Db.p("d", java.sql.Date.valueOf(ancient)))).isEqualTo(1);
        assertThatThrownBy(() -> rollups.rollupDay(today.plusDays(1))).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theNightlyEntryPointCatchesUpDaysThatWereNeverRolledUp() {
        String city = newCity();
        LocalDate missed = today.minusDays(20);
        db.update("DELETE FROM irl.analytics_daily WHERE day = :d", Db.p("d", java.sql.Date.valueOf(missed)));
        raw(missed, "app_open", null, UUID.randomUUID(), city, null);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_daily WHERE day = :d AND city_id = :c", Db.p("d", java.sql.Date.valueOf(missed), "c", cityId(city)))).isZero();
        Map<String, Long> done = rollups.rollupRecent();
        assertThat(done.get("days")).isGreaterThanOrEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_daily WHERE day = :d AND city_id = :c AND name = 'app_open'", Db.p("d", java.sql.Date.valueOf(missed), "c", cityId(city))))
                .isEqualTo(1);
        // days that are already marked are not rebuilt; the last three are, because events can arrive late
        Map<String, Long> again = rollups.rollupRecent();
        assertThat(again.get("days")).isLessThanOrEqualTo(3);
    }

    private String snapshot(LocalDate day, String city) {
        return db.column("SELECT name || '/' || platform || '/' || events || '/' || users FROM irl.analytics_daily WHERE day = :d AND city_id = :c ORDER BY 1",
                Db.p("d", java.sql.Date.valueOf(day), "c", cityId(city)), String.class).toString();
    }
}
