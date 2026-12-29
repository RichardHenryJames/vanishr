package app.irlaround.api.places;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.places.PlacesDtos.HangoutGoing;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** Batch "who is going" numbers for place cards: totals (every visibility) and the people the viewer follows. */
@Component
public class GoingStats {
    public static final int FRIEND_SAMPLE = 3;

    /** {@code friendIds} holds at most {@link #FRIEND_SAMPLE} ids; {@code friends} is the full number of followed people going. */
    public record Agg(int count, int friends, List<UUID> friendIds) {
        static final Agg NONE = new Agg(0, 0, List.of());
    }

    private final Db db;
    private final Users users;

    public GoingStats(Db db, Users users) {
        this.db = db;
        this.users = users;
    }

    /** People going to each venue between the two dates (inclusive). Venues nobody is going to are absent from the map. */
    public Map<UUID, Agg> aggregate(Collection<UUID> venueIds, LocalDate from, LocalDate to, UUID viewer) {
        List<UUID> ids = venueIds.stream().filter(Objects::nonNull).distinct().toList();
        Map<UUID, Agg> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        Map<UUID, Integer> totals = new HashMap<>();
        db.list("SELECT vv.venue_id, count(DISTINCT vv.user_id) AS n FROM irl.venue_visits vv JOIN irl.users gu ON gu.id = vv.user_id AND gu.status = 'active' "
                        + "WHERE vv.venue_id IN (:ids) AND vv.visit_date BETWEEN :from AND :to GROUP BY vv.venue_id",
                Db.p("ids", ids, "from", from, "to", to), (rs, i) -> Map.entry(Db.uuid(rs, "venue_id"), rs.getInt("n")))
                .forEach(e -> totals.put(e.getKey(), e.getValue()));
        Map<UUID, List<UUID>> friendIds = new HashMap<>();
        Map<UUID, Integer> friendTotals = new HashMap<>();
        if (viewer != null && !totals.isEmpty()) {
            MapSqlParameterSource params = Db.p("ids", new ArrayList<>(totals.keySet()), "from", from, "to", to, "viewer", viewer, "sample", FRIEND_SAMPLE);
            db.list("SELECT venue_id, user_id, rn, total FROM (SELECT t.venue_id, t.user_id, count(*) OVER (PARTITION BY t.venue_id) AS total, "
                            + "row_number() OVER (PARTITION BY t.venue_id ORDER BY f.created_at DESC, t.user_id) AS rn FROM ("
                            + "SELECT DISTINCT vv.venue_id, vv.user_id FROM irl.venue_visits vv" + GoingSql.OWNER_JOINS
                            + " WHERE vv.venue_id IN (:ids) AND vv.visit_date BETWEEN :from AND :to AND vv.user_id <> :viewer AND " + GoingSql.visibleTo(viewer)
                            + ") t JOIN irl.follows f ON f.follower_id = :viewer AND f.followee_id = t.user_id AND f.status = 'accepted') ranked WHERE rn <= :sample",
                    params, (rs, i) -> new Object[]{Db.uuid(rs, "venue_id"), Db.uuid(rs, "user_id"), rs.getInt("total")}).forEach(row -> {
                friendIds.computeIfAbsent((UUID) row[0], k -> new ArrayList<>()).add((UUID) row[1]);
                friendTotals.put((UUID) row[0], (Integer) row[2]);
            });
        }
        totals.forEach((venue, n) -> out.put(venue, new Agg(n, friendTotals.getOrDefault(venue, 0), friendIds.getOrDefault(venue, List.of()))));
        return out;
    }

    /** The first date in the range that each venue is on the viewer's own "I'm going" list; other venues are absent. */
    public Map<UUID, LocalDate> viewerDates(Collection<UUID> venueIds, LocalDate from, LocalDate to, UUID viewer) {
        List<UUID> ids = venueIds.stream().filter(Objects::nonNull).distinct().toList();
        Map<UUID, LocalDate> out = new HashMap<>();
        if (viewer == null || ids.isEmpty()) return out;
        db.list("SELECT venue_id, min(visit_date) AS first_date FROM irl.venue_visits WHERE user_id = :viewer AND venue_id IN (:ids) "
                        + "AND visit_date BETWEEN :from AND :to GROUP BY venue_id", Db.p("viewer", viewer, "ids", ids, "from", from, "to", to),
                (rs, i) -> Map.entry(Db.uuid(rs, "venue_id"), rs.getObject("first_date", LocalDate.class)))
                .forEach(e -> out.put(e.getKey(), e.getValue()));
        return out;
    }

    /** Turns aggregates into the card shape, resolving every sampled person in one query. */
    public Map<UUID, HangoutGoing> cards(Collection<UUID> venueIds, Map<UUID, Agg> aggregates, String date) {
        Map<UUID, UserSummary> people = users.summaries(aggregates.values().stream().flatMap(a -> a.friendIds().stream()).toList());
        Map<UUID, HangoutGoing> out = new HashMap<>();
        for (UUID venue : venueIds) {
            Agg agg = aggregates.getOrDefault(venue, Agg.NONE);
            List<UserSummary> sample = agg.friendIds().stream().map(people::get).filter(Objects::nonNull).toList();
            out.put(venue, new HangoutGoing(date, agg.count(), new Friends(agg.friends(), sample)));
        }
        return out;
    }
}
