package app.irlaround.api.feed;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** Database side of the ranking: what a viewer is interested in, and the (bounded) event candidates to score. */
@Component
public class FeedData {
    /** Hard cap on candidates scored in Java. */
    public static final int MAX_CANDIDATES = 300;

    private static final String CANDIDATE_SQL = "SELECT e.id, e.primary_category_id, ARRAY(SELECT ec.category_id FROM irl.event_categories ec WHERE ec.event_id = e.id) AS extra, "
            + "e.starts_at, ST_Y(e.location::geometry) AS lat, ST_X(e.location::geometry) AS lng, e.save_count, e.interested_count, e.going_count, e.share_count, "
            + "coalesce(e.published_at, e.created_at) AS published FROM irl.events e WHERE ";

    private final Db db;

    public FeedData(Db db) {
        this.db = db;
    }

    /** Interests (as category to label) and recently touched categories of a signed-in viewer; an anonymous profile otherwise. */
    public Ranker.Profile profile(UUID viewer, Double lat, Double lng, String lang) {
        if (viewer == null) return Ranker.Profile.anonymous(lat, lng);
        Map<String, String> labels = new LinkedHashMap<>();
        db.list("SELECT i.category_id, i.name_en, i.name_hi FROM irl.user_interests ui JOIN irl.interests i ON i.id = ui.interest_id WHERE ui.user_id = :u "
                        + "AND i.category_id IS NOT NULL ORDER BY ui.created_at, i.id", Db.p("u", viewer),
                (rs, n) -> new String[]{rs.getString("category_id"), rs.getString("hi".equals(lang) ? "name_hi" : "name_en")})
                .forEach(row -> labels.putIfAbsent(row[0], row[1]));
        Set<String> recent = new HashSet<>(db.column("SELECT e.primary_category_id FROM irl.event_saves s JOIN irl.events e ON e.id = s.event_id WHERE s.user_id = :u "
                + "AND s.created_at > now() - interval '60 days' UNION SELECT e.primary_category_id FROM irl.event_attendees a JOIN irl.events e ON e.id = a.event_id "
                + "WHERE a.user_id = :u AND a.updated_at > now() - interval '60 days'", Db.p("u", viewer), String.class));
        return new Ranker.Profile(true, labels, recent, lat, lng);
    }

    /** The user's interests in order (id and localised name), for the "by interest" sections. */
    public List<String[]> interests(UUID viewer, String lang, int limit) {
        if (viewer == null) return List.of();
        return db.list("SELECT i.id, i.category_id, i.name_en, i.name_hi FROM irl.user_interests ui JOIN irl.interests i ON i.id = ui.interest_id "
                        + "WHERE ui.user_id = :u AND i.category_id IS NOT NULL ORDER BY ui.created_at, i.id LIMIT :n", Db.p("u", viewer, "n", limit),
                (rs, n) -> new String[]{rs.getString("id"), rs.getString("category_id"), rs.getString("hi".equals(lang) ? "name_hi" : "name_en")});
    }

    /**
     * At most {@link #MAX_CANDIDATES} events matching {@code where} (an index-friendly condition on alias {@code e}), soonest first.
     */
    public List<Ranker.Candidate> candidates(String where, MapSqlParameterSource params, int limit) {
        return db.list(CANDIDATE_SQL + where + " ORDER BY e.starts_at NULLS LAST, e.id LIMIT " + Math.min(limit, MAX_CANDIDATES), params,
                (rs, i) -> new Ranker.Candidate(Db.uuid(rs, "id"), rs.getString("primary_category_id"), Db.strings(rs, "extra"), Db.instant(rs, "starts_at"),
                        Db.nullableDouble(rs, "lat"), Db.nullableDouble(rs, "lng"), rs.getInt("save_count"), rs.getInt("interested_count"),
                        rs.getInt("going_count"), rs.getInt("share_count"), Db.instant(rs, "published"), 0));
    }

    /** Copies the candidates with the number of followed people interested in each (event id to count). */
    public static List<Ranker.Candidate> withFriends(List<Ranker.Candidate> rows, Map<UUID, Integer> friends) {
        if (friends == null || friends.isEmpty()) return rows;
        List<Ranker.Candidate> out = new ArrayList<>(rows.size());
        for (Ranker.Candidate c : rows)
            out.add(new Ranker.Candidate(c.id(), c.categoryId(), c.extraCategoryIds(), c.startsAt(), c.lat(), c.lng(), c.saves(), c.interested(), c.going(),
                    c.shares(), c.publishedAt(), friends.getOrDefault(c.id(), 0)));
        return out;
    }

    /** Number of followed people going or interested, per event id (only events with at least one). */
    public Map<UUID, Integer> friendCounts(List<UUID> eventIds, UUID viewer, app.irlaround.api.events.EventCardsService cards) {
        Map<UUID, Integer> out = new HashMap<>();
        if (viewer == null || eventIds.isEmpty()) return out;
        cards.friends(eventIds, viewer).forEach((event, friends) -> out.put(event, friends.count()));
        return out;
    }
}
