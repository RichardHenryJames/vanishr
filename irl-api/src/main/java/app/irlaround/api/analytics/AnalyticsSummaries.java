package app.irlaround.api.analytics;

import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.AnalyticsSummary;
import app.irlaround.api.model.Dtos.CityUsers;
import app.irlaround.api.model.Dtos.DayStats;
import app.irlaround.api.model.Dtos.OrganizerActivity;
import app.irlaround.api.model.Dtos.Range;
import app.irlaround.api.model.Dtos.Retention;
import app.irlaround.api.model.Dtos.TopEvent;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;

/**
 * GET /v1/admin/analytics. Days are UTC. The last seven days (today included) are read from the raw table so they are always
 * fresh; earlier days come from the nightly rollups, so a 90-day chart never scans raw events. "Active" means a distinct person:
 * the user id when signed in, otherwise the install's anonymous id.
 */
@Service
public class AnalyticsSummaries {
    public static final List<String> MEANINGFUL = List.of("event_save", "event_interested", "event_going", "event_share", "plan_created", "plan_joined",
            "plan_voted", "community_joined", "invite_sent", "going_set", "plan_from_going");
    static final List<String> COUNTED = List.of("event_impression", "event_click", "event_save", "event_interested", "event_going", "event_share");
    static final int DEFAULT_DAYS = 30;
    static final int MAX_DAYS = 366;

    private final Db db;
    private final AnalyticsRollups rollups;

    public AnalyticsSummaries(Db db, AnalyticsRollups rollups) {
        this.db = db;
        this.rollups = rollups;
    }

    /** @param from first day, a date (2026-12-01) or an instant; default 29 days before {@code to}
     *  @param to last day, inclusive; default today, never after today
     *  @param city a city slug, or null for everything */
    public AnalyticsSummary summary(String from, String to, String city) {
        LocalDate today = rollups.today();
        LocalDate toDay = to == null || to.isBlank() ? today : day("to", to);
        if (toDay.isAfter(today)) toDay = today;
        LocalDate fromDay = from == null || from.isBlank() ? toDay.minusDays(DEFAULT_DAYS - 1L) : day("from", from);
        if (fromDay.isAfter(toDay)) throw ApiException.invalid("from", "The start is after the end.");
        if (fromDay.plusDays(MAX_DAYS).isBefore(toDay)) throw ApiException.invalid("from", "Ask for at most " + MAX_DAYS + " days at a time.");
        UUID cityId = null;
        if (city != null && !city.isBlank())
            cityId = db.one("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", city), (rs, i) -> Db.uuid(rs, "id")).orElseThrow(() -> ApiException.invalid("city", "Unknown city."));

        Instant fromInstant = start(fromDay), toExclusive = start(toDay.plusDays(1));
        LocalDate rawStart = rollups.rawStart();
        String cityEvents = cityId == null ? "" : " AND city_id = :city";
        MapSqlParameterSource p = Db.p("f", Date.valueOf(fromDay), "t", Date.valueOf(toDay), "fi", fromInstant, "te", toExclusive, "raw", Date.valueOf(rawStart),
                "names", COUNTED, "nil", AnalyticsRollups.NO_CITY, "active", AnalyticsRollups.ACTIVE,
                "rollupEnd", Date.valueOf(toDay.isBefore(rawStart) ? toDay : rawStart.minusDays(1)));
        if (cityId != null) Db.add(p, "city", cityId);

        // ---- engagement per day: rollups before the raw window, raw inside it
        Map<LocalDate, long[]> days = new HashMap<>();
        for (LocalDate d = fromDay; !d.isAfter(toDay); d = d.plusDays(1)) days.put(d, new long[8]);
        if (fromDay.isBefore(rawStart)) {
            db.list("SELECT day, name, sum(events) AS n FROM irl.analytics_daily WHERE day >= :f AND day <= :rollupEnd AND name IN (:names)" + cityEvents
                    + " GROUP BY day, name", p, (rs, i) -> add(days, rs.getDate("day").toLocalDate(), rs.getString("name"), rs.getLong("n")));
            db.list("SELECT day, users FROM irl.analytics_daily WHERE day >= :f AND day <= :rollupEnd AND name = :active AND platform = 'all' AND city_id = :cityKey",
                    withKey(p, cityId), (rs, i) -> {
                        long[] row = days.get(rs.getDate("day").toLocalDate());
                        if (row != null) row[0] = rs.getLong("users");
                        return 0;
                    });
        }
        if (!toDay.isBefore(rawStart)) {
            MapSqlParameterSource raw = Db.p("rs", start(fromDay.isAfter(rawStart) ? fromDay : rawStart), "te", toExclusive, "names", COUNTED);
            if (cityId != null) Db.add(raw, "city", cityId);
            db.list("SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day, name, count(*) AS n FROM irl.analytics_events WHERE occurred_at >= :rs AND occurred_at < :te "
                    + "AND name IN (:names)" + cityEvents + " GROUP BY 1, 2", raw, (rs, i) -> add(days, rs.getDate("day").toLocalDate(), rs.getString("name"), rs.getLong("n")));
            db.list("SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day, count(DISTINCT coalesce(user_id, anon_id)) AS users FROM irl.analytics_events "
                    + "WHERE occurred_at >= :rs AND occurred_at < :te" + cityEvents + " GROUP BY 1", raw, (rs, i) -> {
                        long[] row = days.get(rs.getDate("day").toLocalDate());
                        if (row != null) row[0] = rs.getLong("users");
                        return 0;
                    });
        }
        // ---- registrations per day and new users by city
        MapSqlParameterSource users = Db.p("fi", fromInstant, "te", toExclusive);
        if (cityId != null) Db.add(users, "city", cityId);
        db.list("SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n FROM irl.users WHERE created_at >= :fi AND created_at < :te"
                + (cityId == null ? "" : " AND city_id = :city") + " GROUP BY 1", users, (rs, i) -> {
                    long[] row = days.get(rs.getDate("day").toLocalDate());
                    if (row != null) row[7] = rs.getLong("n");
                    return 0;
                });
        List<CityUsers> byCity = db.list("SELECT c.slug, count(*) AS n FROM irl.users u JOIN irl.cities c ON c.id = u.city_id WHERE u.created_at >= :fi AND u.created_at < :te"
                + (cityId == null ? "" : " AND u.city_id = :city") + " GROUP BY c.slug ORDER BY count(*) DESC, c.slug", users,
                (rs, i) -> new CityUsers(rs.getString("slug"), rs.getLong("n")));

        long[] totals = new long[8];
        List<DayStats> series = new ArrayList<>();
        for (LocalDate d = fromDay; !d.isAfter(toDay); d = d.plusDays(1)) {
            long[] row = days.get(d);
            for (int i = 1; i < 8; i++) totals[i] += row[i];
            series.add(new DayStats(d.toString(), row[0], row[1], row[3], row[4], row[6], row[7]));
        }

        long registered = db.count("SELECT count(*) FROM irl.users WHERE status = 'active'" + (cityId == null ? "" : " AND city_id = :city"), users);
        long newUsers = totals[7];
        long published = db.count("SELECT count(*) FROM irl.events WHERE published_at >= :fi AND published_at < :te" + (cityId == null ? "" : " AND city_id = :city"), users);
        long meaningful = meaningful(toDay, cityId);

        return new AnalyticsSummary(new Range(fromInstant, toExclusive), registered, newUsers, actors(toDay, toDay, cityId), actors(toDay.minusDays(6), toDay, cityId),
                actors(toDay.minusDays(29), toDay, cityId), meaningful, published, totals[1], totals[2], totals[3], totals[6], totals[4], totals[5], byCity, series,
                retention(fromInstant, toExclusive, cityId), topEvents(fromDay, toDay, rawStart, cityId), organizerActivity(fromInstant, toExclusive, cityId));
    }

    /** Distinct users who did something meaningful in the seven days up to {@code to}. Read from the raw table. */
    long meaningful(LocalDate to, UUID city) {
        MapSqlParameterSource p = Db.p("a", start(to.minusDays(6)), "b", start(to.plusDays(1)), "names", MEANINGFUL);
        if (city != null) Db.add(p, "city", city);
        return db.count("SELECT count(DISTINCT user_id) FROM irl.analytics_events WHERE occurred_at >= :a AND occurred_at < :b AND name IN (:names) AND user_id IS NOT NULL"
                + (city == null ? "" : " AND city_id = :city"), p);
    }

    /** Distinct active people between two days, inclusive. */
    long actors(LocalDate from, LocalDate to, UUID city) {
        LocalDate rawStart = rollups.rawStart();
        MapSqlParameterSource p = Db.p("a", Date.valueOf(from), "b", Date.valueOf(to), "raw", Date.valueOf(rawStart), "ra", start(from.isAfter(rawStart) ? from : rawStart),
                "rb", start(to.plusDays(1)));
        if (city != null) Db.add(p, "city", city);
        String filterDays = city == null ? "" : " AND city_id = :city";
        String sql = "SELECT count(*) FROM (SELECT actor FROM irl.analytics_actor_days WHERE day >= :a AND day <= :b AND day < :raw" + filterDays
                + " UNION SELECT coalesce(user_id, anon_id) FROM irl.analytics_events WHERE occurred_at >= :ra AND occurred_at < :rb AND coalesce(user_id, anon_id) IS NOT NULL"
                + filterDays + ") x";
        return db.count(sql, p);
    }

    /** Weekly registration cohorts: how many came back one, two and four weeks after the week they joined. */
    List<Retention> retention(Instant from, Instant to, UUID city) {
        MapSqlParameterSource p = Db.p("fi", from, "te", to);
        if (city != null) Db.add(p, "city", city);
        StringBuilder sql = new StringBuilder("SELECT c.wk, count(*) AS size");
        for (int week : new int[]{1, 2, 4}) {
            sql.append(", count(*) FILTER (WHERE EXISTS (SELECT 1 FROM irl.analytics_actor_days a WHERE a.actor = c.id AND a.day >= c.wk + ").append(week * 7)
                    .append(" AND a.day < c.wk + ").append(week * 7 + 7).append(") OR EXISTS (SELECT 1 FROM irl.analytics_events e WHERE e.user_id = c.id AND e.occurred_at >= (c.wk + ")
                    .append(week * 7).append(")::timestamp AT TIME ZONE 'UTC' AND e.occurred_at < (c.wk + ").append(week * 7 + 7).append(")::timestamp AT TIME ZONE 'UTC')) AS week").append(week);
        }
        sql.append(" FROM (SELECT id, date_trunc('week', created_at AT TIME ZONE 'UTC')::date AS wk FROM irl.users WHERE created_at >= :fi AND created_at < :te")
                .append(city == null ? "" : " AND city_id = :city").append(") c GROUP BY c.wk ORDER BY c.wk DESC LIMIT 8");
        return db.list(sql.toString(), p, (rs, i) -> new Retention(rs.getDate("wk").toLocalDate().toString(), rs.getLong("size"), rs.getLong("week1"), rs.getLong("week2"), rs.getLong("week4")));
    }

    List<TopEvent> topEvents(LocalDate from, LocalDate to, LocalDate rawStart, UUID city) {
        MapSqlParameterSource p = Db.p("f", Date.valueOf(from), "t", Date.valueOf(to), "raw", Date.valueOf(rawStart),
                "ra", start(from.isAfter(rawStart) ? from : rawStart), "rb", start(to.plusDays(1)), "names", List.of("event_impression", "event_save", "event_interested"),
                "rollupEnd", Date.valueOf(to.isBefore(rawStart) ? to : rawStart.minusDays(1)));
        if (city != null) Db.add(p, "city", city);
        return db.list("SELECT e.id, e.title, "
                + "coalesce(sum(x.n) FILTER (WHERE x.name = 'event_impression'), 0) AS impressions, coalesce(sum(x.n) FILTER (WHERE x.name = 'event_save'), 0) AS saves, "
                + "coalesce(sum(x.n) FILTER (WHERE x.name = 'event_interested'), 0) AS interested FROM ("
                + "SELECT entity_id, name, sum(events) AS n FROM irl.analytics_entity_days WHERE entity_type = 'event' AND day >= :f AND day <= :rollupEnd AND name IN (:names) GROUP BY entity_id, name "
                + "UNION ALL SELECT entity_id, name, count(*) AS n FROM irl.analytics_events WHERE entity_type = 'event' AND occurred_at >= :ra AND occurred_at < :rb AND name IN (:names) "
                + "AND entity_id IS NOT NULL GROUP BY entity_id, name) x JOIN irl.events e ON e.id = x.entity_id" + (city == null ? "" : " AND e.city_id = :city")
                + " GROUP BY e.id, e.title ORDER BY impressions DESC, saves DESC, interested DESC, e.id LIMIT 10", p,
                (rs, i) -> new TopEvent(Db.uuid(rs, "id"), rs.getString("title"), rs.getLong("impressions"), rs.getLong("saves"), rs.getLong("interested")));
    }

    List<OrganizerActivity> organizerActivity(Instant from, Instant to, UUID city) {
        MapSqlParameterSource p = Db.p("fi", from, "te", to);
        if (city != null) Db.add(p, "city", city);
        return db.list("SELECT o.id, o.name, count(*) AS published, coalesce(sum(e.interested_count), 0) AS interested, coalesce(sum(e.save_count), 0) AS saves "
                + "FROM irl.events e JOIN irl.organizers o ON o.id = e.organizer_id WHERE e.published_at >= :fi AND e.published_at < :te" + (city == null ? "" : " AND e.city_id = :city")
                + " GROUP BY o.id, o.name ORDER BY count(*) DESC, sum(e.interested_count) DESC, o.name, o.id LIMIT 10", p,
                (rs, i) -> new OrganizerActivity(Db.uuid(rs, "id"), rs.getString("name"), rs.getLong("published"), rs.getLong("interested"), rs.getLong("saves")));
    }

    private static MapSqlParameterSource withKey(MapSqlParameterSource p, UUID city) {
        MapSqlParameterSource copy = new MapSqlParameterSource(p.getValues());
        copy.addValue("cityKey", city == null ? AnalyticsRollups.NO_CITY : city);
        return copy;
    }

    /** indexes: 0 users, 1 impressions, 2 clicks, 3 saves, 4 interested, 5 going, 6 shares, 7 registrations */
    private static int add(Map<LocalDate, long[]> days, LocalDate day, String name, long count) {
        long[] row = days.get(day);
        if (row == null) return 0;
        switch (name) {
            case "event_impression" -> row[1] += count;
            case "event_click" -> row[2] += count;
            case "event_save" -> row[3] += count;
            case "event_interested" -> row[4] += count;
            case "event_going" -> row[5] += count;
            case "event_share" -> row[6] += count;
            default -> { }
        }
        return 0;
    }

    private static Instant start(LocalDate day) {
        return day.atStartOfDay().toInstant(ZoneOffset.UTC);
    }

    static LocalDate day(String field, String text) {
        try {
            return LocalDate.parse(text.strip());
        } catch (DateTimeParseException e) {
            try {
                return OffsetDateTime.parse(text.strip()).withOffsetSameInstant(ZoneOffset.UTC).toLocalDate();
            } catch (DateTimeParseException ignored) {
                throw ApiException.invalid(field, "Use a date such as 2026-12-31.");
            }
        }
    }
}
