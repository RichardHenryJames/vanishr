package app.irlaround.api.places;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.media.RealPhotos;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.places.GoingStats.Agg;
import app.irlaround.api.places.PlacesDtos.HangoutCard;
import app.irlaround.api.places.PlacesDtos.HangoutGoing;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;

/**
 * Places for a city (or around a point), ranked by popularity, distance or how many people are going on a date.
 * Every query starts from an index: venues_popularity_idx / venues_type_popularity_idx for popularity, the GiST index with
 * ST_DWithin before ST_Distance for distance, venue_visits_date_venue_idx for "going". Nothing loads a whole table.
 */
@Service
public class HangoutsService {
    /** How much each unit of ln(1 + people going on the date) adds to a place's popularity score in the default ranking. */
    static final double GOING_WEIGHT = 0.12;
    static final double DEFAULT_RADIUS_KM = 10;
    static final double MAX_RADIUS_KM = 100;
    private static final int MAX_FILTER_VALUES = 10;
    /** The deepest offset {@link Cursors#decodeOffset} accepts; paging stops there. */
    private static final int MAX_OFFSET = 10_000;

    /** {@code photo}: only places with a real photo of their own, never a stand-in. */
    public record Query(String city, String type, String category, String q, Double lat, Double lng, Double radiusKm, String date, String sort,
                        String cursor, Integer limit, boolean photo) { }

    private record CityInfo(UUID id, String slug, ZoneId zone) { }

    private final Db db;
    private final Clock clock;
    private final PlaceCards cards;
    private final GoingStats stats;

    public HangoutsService(Db db, Clock clock, PlaceCards cards, GoingStats stats) {
        this.db = db;
        this.clock = clock;
        this.cards = cards;
        this.stats = stats;
    }

    public Cursors.Page<HangoutCard> search(Query query, UUID viewer) {
        String sort = query.sort() == null || query.sort().isBlank() ? "popular" : query.sort().toLowerCase(Locale.ROOT);
        if (!Set.of("popular", "distance", "going").contains(sort)) throw ApiException.invalid("sort", "Use popular, distance or going.");
        LatLng near = Geo.optional("lat", query.lat(), query.lng());
        if (sort.equals("distance") && near == null) throw ApiException.invalid("lat", "Distance sorting needs your location.");
        CityInfo city = null;
        if (query.city() != null && !query.city().isBlank()) city = city(query.city().strip());
        else if (near == null) throw ApiException.invalid("city", "Pick a city or share your location.");
        else city = nearestCity(near);
        boolean cityFilter = query.city() != null && !query.city().isBlank();

        LocalDate today = LocalDate.now(clock.withZone(city.zone()));
        LocalDate date = query.date() == null || query.date().isBlank() ? today : GoingService.parseDate("date", query.date());
        if (date.isBefore(today) || date.isAfter(today.plusDays(GoingService.MAX_AHEAD_DAYS))) {
            throw ApiException.invalid("date", "Pick a date from today to " + GoingService.MAX_AHEAD_DAYS + " days ahead.");
        }
        int limit = Cursors.limit(query.limit());
        int offset = Cursors.decodeOffset(query.cursor());

        MapSqlParameterSource params = Db.p("date", date, "limit", limit + 1, "offset", offset);
        List<String> where = new ArrayList<>();
        if (cityFilter) {
            where.add("%1$s.city_id = :city");
            params.addValue("city", city.id());
        }
        where.add("%1$s.status = 'active'");
        List<String> types = values("type", query.type());
        if (!types.isEmpty()) {
            long known = db.count("SELECT count(*) FROM irl.venue_types WHERE id IN (:t)", Db.p("t", types));
            if (known != types.size()) throw ApiException.invalid("type", "Unknown place type.");
            where.add("%1$s.venue_type IN (:types)");
            params.addValue("types", types);
        }
        List<String> categories = values("category", query.category());
        if (!categories.isEmpty()) {
            where.add("%1$s.category_ids && CAST(:cats AS text[])");
            params.addValue("cats", "{" + String.join(",", categories) + "}");
        }
        String text = text(query.q(), params);
        if (text != null) where.add(text);
        if (query.photo()) where.add(cityFilter ? RealPhotos.venueInCity("%1$s") : RealPhotos.venue("%1$s"));
        if (near != null) {
            params.addValue("lat", near.lat()).addValue("lng", near.lng());
            if (sort.equals("distance") || query.radiusKm() != null || !cityFilter) {
                double radius = query.radiusKm() == null ? DEFAULT_RADIUS_KM : query.radiusKm();
                if (radius <= 0 || radius > MAX_RADIUS_KM) throw ApiException.invalid("radiusKm", "Use a radius between 0 and " + (int) MAX_RADIUS_KM + " km.");
                where.add("ST_DWithin(%1$s.location, " + Geo.POINT + ", :radiusM)");
                params.addValue("radiusM", radius * 1000);
            }
        }
        String filter = String.join(" AND ", where);
        List<UUID> ids = switch (sort) {
            case "distance" -> byDistance(filter, params);
            case "going" -> byGoing(filter, params);
            default -> byPopularity(filter, params, offset + limit + 1);
        };
        boolean more = ids.size() > limit;
        List<UUID> page = more ? ids.subList(0, limit) : ids;
        String next = more && offset + limit <= MAX_OFFSET ? Cursors.encodeOffset(offset + limit) : null;
        return new Cursors.Page<>(hydrate(page, near, date, date, viewer), next);
    }

    /** Candidates: the top places by popularity (index order) plus every place somebody is going to that day, then exact scoring. */
    private List<UUID> byPopularity(String filter, MapSqlParameterSource params, int top) {
        params.addValue("top", top);
        return db.list("WITH going AS (SELECT vv.venue_id, count(DISTINCT vv.user_id) AS n FROM irl.venue_visits vv JOIN irl.venues g ON g.id = vv.venue_id "
                        + "JOIN irl.users gu ON gu.id = vv.user_id AND gu.status = 'active' WHERE vv.visit_date = :date AND " + String.format(filter, "g")
                        + " GROUP BY vv.venue_id), "
                        + "top AS (SELECT v.id FROM irl.venues v WHERE " + String.format(filter, "v") + " ORDER BY v.popularity DESC, v.id LIMIT :top), "
                        + "cand AS (SELECT id FROM top UNION SELECT venue_id FROM going) "
                        + "SELECT v.id FROM cand JOIN irl.venues v ON v.id = cand.id LEFT JOIN going g ON g.venue_id = v.id "
                        + "ORDER BY v.popularity + " + GOING_WEIGHT + " * ln(1 + coalesce(g.n, 0)::float8) DESC, v.id LIMIT :limit OFFSET :offset",
                params, (rs, i) -> Db.uuid(rs, "id"));
    }

    private List<UUID> byDistance(String filter, MapSqlParameterSource params) {
        return db.list("SELECT v.id FROM irl.venues v WHERE " + String.format(filter, "v") + " ORDER BY ST_Distance(v.location, " + Geo.POINT + "), v.id "
                + "LIMIT :limit OFFSET :offset", params, (rs, i) -> Db.uuid(rs, "id"));
    }

    private List<UUID> byGoing(String filter, MapSqlParameterSource params) {
        return db.list("SELECT v.id FROM (SELECT vv.venue_id, count(DISTINCT vv.user_id) AS n FROM irl.venue_visits vv JOIN irl.venues g ON g.id = vv.venue_id "
                        + "JOIN irl.users gu ON gu.id = vv.user_id AND gu.status = 'active' WHERE vv.visit_date = :date AND " + String.format(filter, "g")
                        + " GROUP BY vv.venue_id) going JOIN irl.venues v ON v.id = going.venue_id ORDER BY going.n DESC, v.popularity DESC, v.id "
                        + "LIMIT :limit OFFSET :offset", params, (rs, i) -> Db.uuid(rs, "id"));
    }

    /** Builds cards for ids in the given order: place summary plus who is going between the two dates. */
    public List<HangoutCard> hydrate(List<UUID> ids, LatLng near, LocalDate from, LocalDate to, UUID viewer) {
        if (ids.isEmpty()) return List.of();
        Map<UUID, VenueSummary> venues = cards.summaries(ids, near);
        Map<UUID, Agg> aggregates = stats.aggregate(venues.keySet(), from, to, viewer);
        Map<UUID, HangoutGoing> going = stats.cards(venues.keySet(), aggregates, from.equals(to) ? from.toString() : null);
        Map<UUID, LocalDate> mine = stats.viewerDates(venues.keySet(), from, to, viewer);
        List<HangoutCard> out = new ArrayList<>();
        for (UUID id : ids) {
            VenueSummary venue = venues.get(id);
            if (venue != null) out.add(HangoutCard.of(venue, going.get(id), mine.get(id)));
        }
        return out;
    }

    private CityInfo city(String slug) {
        return db.one("SELECT id, slug, timezone FROM irl.cities WHERE slug = :s AND status <> 'hidden'", Db.p("s", slug),
                (rs, i) -> new CityInfo(Db.uuid(rs, "id"), rs.getString("slug"), ZoneId.of(rs.getString("timezone"))))
                .orElseThrow(() -> ApiException.invalid("city", "Unknown city."));
    }

    private CityInfo nearestCity(LatLng near) {
        return db.one("SELECT id, slug, timezone FROM irl.cities WHERE status <> 'hidden' ORDER BY center <-> " + Geo.POINT + " LIMIT 1",
                Db.p("lat", near.lat(), "lng", near.lng()), (rs, i) -> new CityInfo(Db.uuid(rs, "id"), rs.getString("slug"), ZoneId.of(rs.getString("timezone"))))
                .orElseThrow(() -> ApiException.invalid("city", "Pick a city."));
    }

    /** Comma separated ids, at most 10, lower-case letters, digits, hyphens and underscores only. */
    private static List<String> values(String field, String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        List<String> out = new ArrayList<>(new LinkedHashSet<>(Arrays.stream(raw.split(",")).map(s -> s.strip().toLowerCase(Locale.ROOT)).filter(s -> !s.isEmpty()).toList()));
        if (out.size() > MAX_FILTER_VALUES || out.stream().anyMatch(s -> !s.matches("[a-z0-9_-]{1,40}"))) throw ApiException.invalid(field, "Use a short list of ids separated by commas.");
        return out;
    }

    /** Prefix full text match on the search column, or a substring match on the name (trigram index); words only, so the input is safe. */
    private static String text(String q, MapSqlParameterSource params) {
        if (q == null || q.isBlank()) return null;
        String[] words = q.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+");
        List<String> tokens = Arrays.stream(words).filter(w -> !w.isEmpty()).limit(6).toList();
        if (tokens.isEmpty()) return null;
        if (q.length() > 100) throw ApiException.invalid("q", "Use at most 100 characters.");
        params.addValue("tsq", String.join(" & ", tokens.stream().map(t -> t + ":*").toList()));
        params.addValue("like", "%" + String.join(" ", tokens).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        return "(%1$s.search @@ to_tsquery('simple', :tsq) OR %1$s.name ILIKE :like)";
    }
}
