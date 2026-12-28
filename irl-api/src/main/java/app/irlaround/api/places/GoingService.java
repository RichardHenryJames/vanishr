package app.irlaround.api.places;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Growth;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.places.PlacesDtos.GoingDay;
import app.irlaround.api.places.PlacesDtos.GoingEntry;
import app.irlaround.api.places.PlacesDtos.GoingInput;
import app.irlaround.api.places.PlacesDtos.GoingPlan;
import app.irlaround.api.places.PlacesDtos.VenueGoing;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "I'm going to this place on this date". Everything that reveals where a person plans to be lives here, so the privacy rules are
 * in one place: see {@link GoingSql} for who may see an entry, and docs/irl/PLACES.md for the model written for non-engineers.
 */
@Service
public class GoingService {
    public static final int MAX_AHEAD_DAYS = 60;
    public static final int MAX_PER_DAY = 10;
    public static final int MAX_FUTURE_DAYS = 30;
    public static final int DEFAULT_VIEW_DAYS = 14;
    public static final int MAX_VIEW_DAYS = 30;
    public static final int WRITES_PER_HOUR = 60;
    public static final int PAST_KEPT_DAYS = 90;
    static final int FRIENDS_PER_DAY = 6;
    static final int PEOPLE_PER_DAY = 12;
    static final int OVERLAP_SAMPLE = 5;
    private static final Set<String> WINDOWS = Set.of("morning", "afternoon", "evening", "late_night");
    private static final Set<String> VISIBILITIES = Set.of("public", "followers", "private");

    /** The place a going entry points at, with the time zone that defines its dates. */
    public record VenueRef(UUID id, String slug, String name, String citySlug, UUID cityId, ZoneId zone) { }

    private record Row(UUID venueId, LocalDate date, String window, String visibility, String note) { }

    private final Db db;
    private final Users users;
    private final Growth growth;
    private final RateLimits limits;
    private final Clock clock;
    private final PlaceCards cards;
    private final GoingNotifier notifier;

    public GoingService(Db db, Users users, Growth growth, RateLimits limits, Clock clock, PlaceCards cards, GoingNotifier notifier) {
        this.db = db;
        this.users = users;
        this.growth = growth;
        this.limits = limits;
        this.clock = clock;
        this.cards = cards;
        this.notifier = notifier;
    }

    /** Active places only; a hidden, pending or unknown place is a 404. */
    public VenueRef venue(UUID id) {
        return db.one("SELECT v.id, v.slug, v.name, c.slug AS city_slug, c.id AS city_id, c.timezone FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id "
                        + "WHERE v.id = :id AND v.status = 'active'", Db.p("id", id),
                (rs, i) -> new VenueRef(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), rs.getString("city_slug"), Db.uuid(rs, "city_id"),
                        ZoneId.of(rs.getString("timezone")))).orElseThrow(ApiException::notFound);
    }

    public LocalDate today(VenueRef venue) {
        return LocalDate.now(clock.withZone(venue.zone()));
    }

    static LocalDate parseDate(String field, String value) {
        if (value == null || value.isBlank()) throw ApiException.invalid(field, "Pick a date.");
        try {
            return LocalDate.parse(value.strip());
        } catch (DateTimeParseException e) {
            throw ApiException.invalid(field, "Use a date like 2026-12-31.");
        }
    }

    // ------------------------------------------------------------------ writes

    @Transactional
    public VenueGoing set(UUID user, UUID venueId, GoingInput input) {
        if (input == null) throw ApiException.badRequest("Send the date you are going.");
        VenueRef venue = venue(venueId);
        LocalDate today = today(venue);
        Text.Checks checks = Text.checks();
        LocalDate date = null;
        try {
            date = parseDate("date", input.date());
            checks.require(!date.isBefore(today) && !date.isAfter(today.plusDays(MAX_AHEAD_DAYS)), "date",
                    "Pick a date from today to " + MAX_AHEAD_DAYS + " days ahead.");
        } catch (ApiException e) {
            checks.require(false, "date", e.getMessage());
        }
        String window = input.window() == null || input.window().isBlank() ? null : input.window().strip();
        checks.require(window == null || WINDOWS.contains(window), "window", "Pick morning, afternoon, evening or late night.");
        String requested = input.visibility() == null || input.visibility().isBlank() ? null : input.visibility().strip();
        checks.require(requested == null || VISIBILITIES.contains(requested), "visibility", "Pick public, followers or private.");
        String note = Text.clean(input.note());
        checks.length(note, 0, 140, "note");
        checks.verify();

        limits.require("going-write:" + user, WRITES_PER_HOUR, 3600);
        db.count("SELECT count(*) FROM (SELECT pg_advisory_xact_lock(hashtextextended(:k, 0))) lock", Db.p("k", "going:" + user)); // serialises one person's writes so the limits hold
        MapSqlParameterSource key = Db.p("v", venueId, "u", user, "d", date);
        String previous = db.one("SELECT visibility FROM irl.venue_visits WHERE venue_id = :v AND user_id = :u AND visit_date = :d", key,
                (rs, i) -> rs.getString("visibility")).orElse(null);
        if (previous == null) {
            if (db.count("SELECT count(*) FROM irl.venue_visits WHERE user_id = :u AND visit_date = :d", key) >= MAX_PER_DAY) {
                throw ApiException.conflict("You can plan up to " + MAX_PER_DAY + " places on one day.");
            }
            boolean dayAlreadyPlanned = db.exists("SELECT 1 FROM irl.venue_visits WHERE user_id = :u AND visit_date = :d", key);
            if (!dayAlreadyPlanned && db.count("SELECT count(DISTINCT visit_date) FROM irl.venue_visits WHERE user_id = :u AND visit_date >= :t",
                    Db.p("u", user, "t", today)) >= MAX_FUTURE_DAYS) {
                throw ApiException.conflict("You can plan places on up to " + MAX_FUTURE_DAYS + " different days.");
            }
        }
        String visibility = requested != null ? requested : db.one("SELECT going_visibility FROM irl.user_profiles WHERE user_id = :u", Db.p("u", user),
                (rs, i) -> rs.getString("going_visibility")).orElse("followers");

        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, time_window, visibility, note) VALUES (:v, :u, :d, :w, :vis, :n) "
                        + "ON CONFLICT (venue_id, user_id, visit_date) DO UPDATE SET time_window = EXCLUDED.time_window, visibility = EXCLUDED.visibility, "
                        + "note = EXCLUDED.note, updated_at = now()",
                Db.p("v", venueId, "u", user, "d", date, "w", window, "vis", visibility, "n", note));
        growth.firstAction(user, "going");
        if (!"private".equals(visibility) && (previous == null || "private".equals(previous))) notifier.entryShared(user, venue, date, today);
        return view(venue, windowStart(today, date), DEFAULT_VIEW_DAYS, user);
    }

    @Transactional
    public VenueGoing clear(UUID user, UUID venueId, String dateValue) {
        VenueRef venue = venue(venueId);
        LocalDate date = parseDate("date", dateValue);
        limits.require("going-write:" + user, WRITES_PER_HOUR, 3600);
        db.update("DELETE FROM irl.venue_visits WHERE venue_id = :v AND user_id = :u AND visit_date = :d", Db.p("v", venueId, "u", user, "d", date));
        return view(venue, windowStart(today(venue), date), DEFAULT_VIEW_DAYS, user);
    }

    /** The window shown after a write always contains the changed date: it starts today unless the date is further out than the window. */
    private static LocalDate windowStart(LocalDate today, LocalDate changed) {
        return changed.isAfter(today.plusDays(DEFAULT_VIEW_DAYS - 1)) ? changed : today;
    }

    // ------------------------------------------------------------------ reads

    public VenueGoing view(UUID venueId, String from, Integer days, UUID viewer) {
        VenueRef venue = venue(venueId);
        LocalDate today = today(venue);
        LocalDate start = from == null || from.isBlank() ? today : parseDate("from", from);
        if (start.isBefore(today)) start = today;
        if (start.isAfter(today.plusDays(MAX_AHEAD_DAYS))) throw ApiException.invalid("from", "Pick a date within " + MAX_AHEAD_DAYS + " days.");
        int span = days == null ? DEFAULT_VIEW_DAYS : Math.max(1, Math.min(MAX_VIEW_DAYS, days));
        return view(venue, start, span, viewer);
    }

    VenueGoing view(VenueRef venue, LocalDate from, int days, UUID viewer) {
        LocalDate to = from.plusDays(days - 1L);
        MapSqlParameterSource params = Db.p("v", venue.id(), "from", from, "to", to);
        Map<LocalDate, Integer> counts = new HashMap<>();
        db.list("SELECT vv.visit_date, count(*) AS n FROM irl.venue_visits vv JOIN irl.users ou ON ou.id = vv.user_id AND ou.status = 'active' "
                        + "WHERE vv.venue_id = :v AND vv.visit_date BETWEEN :from AND :to GROUP BY vv.visit_date", params,
                (rs, i) -> Map.entry(rs.getObject("visit_date", LocalDate.class), rs.getInt("n"))).forEach(e -> counts.put(e.getKey(), e.getValue()));

        Map<LocalDate, GoingEntry> mine = new HashMap<>();
        Map<LocalDate, List<UUID>> friends = new HashMap<>(), others = new HashMap<>();
        if (viewer != null) {
            params.addValue("viewer", viewer);
            db.list("SELECT visit_date, time_window, visibility, note FROM irl.venue_visits WHERE venue_id = :v AND user_id = :viewer AND visit_date BETWEEN :from AND :to",
                    params, (rs, i) -> new GoingEntry(rs.getObject("visit_date", LocalDate.class).toString(), rs.getString("time_window"),
                            rs.getString("visibility"), rs.getString("note"))).forEach(e -> mine.put(LocalDate.parse(e.date()), e));
        }
        boolean signedIn = viewer != null;
        String followed = signedIn ? "(f.follower_id IS NOT NULL)" : "FALSE";
        db.list("SELECT visit_date, user_id, is_friend FROM (SELECT vv.visit_date, vv.user_id, " + followed + " AS is_friend, row_number() OVER (PARTITION BY vv.visit_date, "
                        + followed + " ORDER BY " + (signedIn ? "CASE WHEN f.follower_id IS NOT NULL THEN f.created_at ELSE vv.created_at END" : "vv.created_at")
                        + " DESC, vv.user_id) AS rn FROM irl.venue_visits vv" + GoingSql.OWNER_JOINS
                        + (signedIn ? " LEFT JOIN irl.follows f ON f.follower_id = :viewer AND f.followee_id = vv.user_id AND f.status = 'accepted'" : "")
                        + " WHERE vv.venue_id = :v AND vv.visit_date BETWEEN :from AND :to" + (signedIn ? " AND vv.user_id <> :viewer" : "")
                        + " AND " + GoingSql.visibleTo(viewer) + ") t WHERE (is_friend AND rn <= " + (FRIENDS_PER_DAY + PEOPLE_PER_DAY) + ") OR (NOT is_friend AND rn <= "
                        + PEOPLE_PER_DAY + ") ORDER BY visit_date, is_friend DESC, rn", params,
                (rs, i) -> new Object[]{rs.getObject("visit_date", LocalDate.class), Db.uuid(rs, "user_id"), rs.getBoolean("is_friend")})
                .forEach(row -> (((Boolean) row[2]) ? friends : others).computeIfAbsent((LocalDate) row[0], k -> new ArrayList<>()).add((UUID) row[1]));

        Map<UUID, UserSummary> people = users.summaries(java.util.stream.Stream.concat(friends.values().stream().flatMap(List::stream),
                others.values().stream().flatMap(List::stream)).toList());
        List<GoingDay> out = new ArrayList<>();
        for (LocalDate day = from; !day.isAfter(to); day = day.plusDays(1)) {
            List<UUID> followed7 = friends.getOrDefault(day, List.of());
            List<UUID> shownFriends = followed7.subList(0, Math.min(FRIENDS_PER_DAY, followed7.size()));
            List<UUID> rest = new ArrayList<>(followed7.subList(shownFriends.size(), followed7.size()));
            rest.addAll(others.getOrDefault(day, List.of()));
            List<UUID> shownPeople = rest.subList(0, Math.min(PEOPLE_PER_DAY, rest.size()));
            out.add(new GoingDay(day.toString(), counts.getOrDefault(day, 0), summaries(shownFriends, people), summaries(shownPeople, people), mine.get(day)));
        }
        return new VenueGoing(venue.id(), venue.zone().getId(), out);
    }

    private static List<UserSummary> summaries(List<UUID> ids, Map<UUID, UserSummary> people) {
        return ids.stream().map(people::get).filter(Objects::nonNull).toList();
    }

    /** The caller's own plans, soonest first for upcoming and most recent first for the last 90 days. */
    public Cursors.Page<GoingPlan> mine(UUID user, String when, String cursor, Integer limitValue) {
        boolean past;
        if (when == null || when.equals("upcoming")) past = false;
        else if (when.equals("past")) past = true;
        else throw ApiException.invalid("when", "Use upcoming or past.");
        int limit = Cursors.limit(limitValue);
        MapSqlParameterSource params = Db.p("u", user, "n", limit + 1, "kept", PAST_KEPT_DAYS, "now", clock.instant());
        String keyset = "";
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        if (key != null) {
            params.addValue("cd", key.time().atZone(ZoneOffset.UTC).toLocalDate()).addValue("cv", UUID.fromString(key.id()));
            keyset = past ? " AND (vv.visit_date, vv.venue_id) < (:cd, :cv)" : " AND (vv.visit_date, vv.venue_id) > (:cd, :cv)";
        }
        String local = "(CAST(:now AS timestamptz) AT TIME ZONE c.timezone)::date";
        String range = past ? "vv.visit_date < " + local + " AND vv.visit_date >= " + local + " - :kept" : "vv.visit_date >= " + local;
        List<Row> rows = db.list("SELECT vv.venue_id, vv.visit_date, vv.time_window, vv.visibility, vv.note FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id "
                        + "AND v.status = 'active' JOIN irl.cities c ON c.id = v.city_id WHERE vv.user_id = :u AND " + range + keyset
                        + " ORDER BY vv.visit_date " + (past ? "DESC, vv.venue_id DESC" : ", vv.venue_id") + " LIMIT :n", params,
                (rs, i) -> new Row(Db.uuid(rs, "venue_id"), rs.getObject("visit_date", LocalDate.class), rs.getString("time_window"), rs.getString("visibility"),
                        rs.getString("note")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.date().atStartOfDay(ZoneOffset.UTC).toInstant(), r.venueId()), shown -> plans(shown, user));
    }

    private List<GoingPlan> plans(List<Row> rows, UUID viewer) {
        Map<UUID, VenueSummary> venues = cards.summaries(rows.stream().map(Row::venueId).toList(), null);
        Map<String, Friends> overlap = overlaps(rows.stream().map(r -> new VenueDate(r.venueId(), r.date())).toList(), viewer);
        List<GoingPlan> out = new ArrayList<>();
        for (Row row : rows) {
            VenueSummary venue = venues.get(row.venueId());
            if (venue == null) continue;
            out.add(new GoingPlan(venue, new GoingEntry(row.date().toString(), row.window(), row.visibility(), row.note()),
                    overlap.getOrDefault(VenueDate.key(row.venueId(), row.date()), new Friends(0, List.of()))));
        }
        return out;
    }

    public record VenueDate(UUID venueId, LocalDate date) {
        static String key(UUID venueId, LocalDate date) {
            return venueId + "|" + date;
        }
    }

    /** For each (place, date): the people the viewer follows who are going there that day and may be shown to the viewer. */
    public Map<String, Friends> overlaps(Collection<VenueDate> pairs, UUID viewer) {
        Map<String, Friends> out = new LinkedHashMap<>();
        if (pairs.isEmpty() || viewer == null) return out;
        List<VenueDate> list = new ArrayList<>(pairs);
        String venues = "{" + String.join(",", list.stream().map(p -> p.venueId().toString()).toList()) + "}";
        String dates = "{" + String.join(",", list.stream().map(p -> p.date().toString()).toList()) + "}";
        Map<String, List<UUID>> ids = new HashMap<>();
        Map<String, Integer> totals = new HashMap<>();
        db.list("SELECT venue_id, visit_date, user_id, total FROM (SELECT vv.venue_id, vv.visit_date, vv.user_id, count(*) OVER (PARTITION BY vv.venue_id, vv.visit_date) AS total, "
                        + "row_number() OVER (PARTITION BY vv.venue_id, vv.visit_date ORDER BY f.created_at DESC, vv.user_id) AS rn "
                        + "FROM unnest(CAST(:venues AS uuid[]), CAST(:dates AS date[])) AS t(venue_id, d) JOIN irl.venue_visits vv ON vv.venue_id = t.venue_id AND vv.visit_date = t.d"
                        + GoingSql.OWNER_JOINS + " JOIN irl.follows f ON f.follower_id = :viewer AND f.followee_id = vv.user_id AND f.status = 'accepted' "
                        + "WHERE vv.user_id <> :viewer AND " + GoingSql.visibleTo(viewer) + ") ranked WHERE rn <= " + OVERLAP_SAMPLE,
                Db.p("venues", venues, "dates", dates, "viewer", viewer),
                (rs, i) -> new Object[]{VenueDate.key(Db.uuid(rs, "venue_id"), rs.getObject("visit_date", LocalDate.class)), Db.uuid(rs, "user_id"), rs.getInt("total")})
                .forEach(row -> {
                    ids.computeIfAbsent((String) row[0], k -> new ArrayList<>()).add((UUID) row[1]);
                    totals.put((String) row[0], (Integer) row[2]);
                });
        Map<UUID, UserSummary> people = users.summaries(ids.values().stream().flatMap(List::stream).toList());
        ids.forEach((key, who) -> out.put(key, new Friends(totals.get(key), summaries(who, people))));
        return out;
    }
}
