package app.irlaround.api.search;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.catalog.CatalogService;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.Cities;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.EventCardsService;
import app.irlaround.api.events.PriceLabels;
import app.irlaround.api.events.Windows;
import app.irlaround.api.feed.FeedData;
import app.irlaround.api.feed.Ranker;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.MapPin;
import app.irlaround.api.model.Dtos.MapResponse;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** GET /v1/events (every EventQuery filter, four sort orders) and GET /v1/events/map. */
@Component
public class EventQueryService {
    private static final String POPULARITY = "(e.save_count + 2 * e.interested_count + 3 * e.going_count + 2 * e.share_count)";
    public static final int MAP_LIMIT = 300;
    private static final Set<String> SORTS = Set.of("relevance", "date", "popular", "distance");

    /** The query string of GET /v1/events (types.ts EventQuery). */
    public record Query(String city, String q, String category, String when, Instant from, Instant to, Boolean free, BigDecimal priceMax, String sort, Double lat,
                        Double lng, Integer radiusKm, UUID venueId, UUID organizerId, UUID communityId, String cursor, Integer limit) { }

    private record Filter(String where, MapSqlParameterSource params, Cities.Info city, ZoneId zone, QueryText text, LatLng near, Integer radiusKm) { }

    private final Db db;
    private final Cities cities;
    private final EventCardsService cards;
    private final FeedData feed;
    private final Images images;
    private final Clock clock;
    private final CatalogService catalog;

    public EventQueryService(Db db, Cities cities, EventCardsService cards, FeedData feed, Images images, Clock clock, CatalogService catalog) {
        this.db = db;
        this.cities = cities;
        this.cards = cards;
        this.feed = feed;
        this.images = images;
        this.clock = clock;
        this.catalog = catalog;
    }

    // ------------------------------------------------------------------ filters

    /** @param zoneHint where the request looks when it names no city (its coordinates, or the centre of the map) */
    private Filter filter(Caller caller, String city, String q, String category, String when, Instant from, Instant to, Boolean free, BigDecimal priceMax, Double lat,
                          Double lng, Integer radiusKm, UUID venueId, UUID organizerId, UUID communityId, boolean forceDistance, LatLng zoneHint) {
        MapSqlParameterSource p = EventAccess.bind(Db.p(), caller);
        Instant now = clock.instant();
        List<String> where = new ArrayList<>();
        where.add(EventAccess.listed("e", caller));
        where.add("e.starts_at IS NOT NULL");
        where.add("coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now");
        Db.add(p, "now", now);
        Cities.Info info = null;
        if (city != null && !city.isBlank()) {
            info = cities.requireBrowsable(city);
            where.add("e.city_id = :city");
            p.addValue("city", info.id());
        }
        LatLng near = Geo.optional("lat", lat, lng);
        ZoneId zone = info != null ? info.zone() : cities.zoneFor(venueId, near != null ? near : zoneHint);
        Windows.Window window = Windows.of(when, now, zone);
        if (window != null) {
            where.add("e.starts_at >= :wFrom AND e.starts_at < :wTo");
            Db.add(p, "wFrom", window.start());
            Db.add(p, "wTo", window.end());
        }
        if (from != null) {
            where.add("e.starts_at >= :from");
            Db.add(p, "from", from);
        }
        if (to != null) {
            where.add("e.starts_at < :to");
            Db.add(p, "to", to);
        }
        if (from != null && to != null && !to.isAfter(from)) throw ApiException.invalid("to", "The end of the range must be after its start.");
        if (category != null && !category.isBlank()) {
            where.add("(e.primary_category_id = :cat OR e.id IN (SELECT ec.event_id FROM irl.event_categories ec WHERE ec.category_id = :cat))");
            p.addValue("cat", category.strip());
        }
        if (Boolean.TRUE.equals(free)) where.add("e.is_free");
        if (priceMax != null) {
            if (priceMax.signum() < 0) throw ApiException.invalid("priceMax", "Enter a valid price.");
            where.add("(e.is_free OR coalesce(e.price_min, e.price_max) <= :priceMax)");
            p.addValue("priceMax", priceMax);
        }
        QueryText text = QueryText.parse(q);
        if (!text.isEmpty()) {
            where.add(text.matches("e.search", "e.title"));
            p.addValue("tsq", text.tsQuery()).addValue("phrase", text.phrase());
        }
        if (venueId != null) {
            where.add("e.venue_id = :venue");
            p.addValue("venue", venueId);
        }
        if (organizerId != null) {
            where.add("e.organizer_id = :organizer");
            p.addValue("organizer", organizerId);
        }
        if (communityId != null) {
            String member = caller.signedIn() ? "OR EXISTS (SELECT 1 FROM irl.community_members cm WHERE cm.community_id = c.id AND cm.user_id = :viewer AND cm.status = 'active') "
                    + (caller.staff() ? "OR TRUE " : "") : "";
            where.add("e.id IN (SELECT ce.event_id FROM irl.community_events ce JOIN irl.communities c ON c.id = ce.community_id WHERE ce.community_id = :community "
                    + "AND c.status = 'active' AND (c.visibility = 'public' " + member + "))");
            p.addValue("community", communityId);
        }
        Integer radius = null;
        if (near != null) {
            p.addValue("nlat", near.lat()).addValue("nlng", near.lng());
            if (radiusKm != null || forceDistance) {
                radius = radiusKm != null ? Math.max(1, Math.min(200, radiusKm)) : info != null ? info.radiusKm() : 50;
                where.add("ST_DWithin(e.location, ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography, :radiusM)");
                p.addValue("radiusM", radius * 1000.0);
            }
        } else if (radiusKm != null) {
            throw ApiException.invalid("lat", "A radius needs lat and lng.");
        }
        return new Filter(String.join(" AND ", where), p, info, zone, text, near, radius);
    }

    // ------------------------------------------------------------------ list

    @Transactional(readOnly = true)
    public Cursors.Page<EventCard> list(Caller caller, Query query) {
        QueryText.useTypoThreshold(db);
        int limit = Cursors.limit(query.limit());
        String lang = Viewer.lang();
        String sort = query.sort();
        if (sort != null && !SORTS.contains(sort)) throw ApiException.invalid("sort", "Use relevance, date, popular or distance.");
        boolean hasText = !QueryText.parse(query.q()).isEmpty();
        boolean cityGiven = query.city() != null && !query.city().isBlank();
        if (sort == null) sort = cityGiven || hasText ? "relevance" : "date";
        if (sort.equals("distance") && (query.lat() == null || query.lng() == null)) throw ApiException.invalid("lat", "Distance sorting needs lat and lng.");
        Filter f = filter(caller, query.city(), query.q(), query.category(), query.when(), query.from(), query.to(), query.free(), query.priceMax(), query.lat(), query.lng(),
                query.radiusKm(), query.venueId(), query.organizerId(), query.communityId(), sort.equals("distance"), null);
        MapSqlParameterSource p = f.params();
        p.addValue("limit", limit + 1);
        List<UUID> ids;
        String next = null;
        Map<UUID, List<String>> reasons = new HashMap<>();
        switch (sort) {
            case "date" -> {
                Cursors.TimeKey key = Cursors.decodeTimeId(query.cursor());
                String after = "";
                if (key != null) {
                    Db.add(p, "kt", key.time());
                    p.addValue("kid", UUID.fromString(key.id()));
                    after = " AND (e.starts_at, e.id) > (:kt, :kid)";
                }
                record Row(UUID id, Instant at) { }
                List<Row> rows = db.list("SELECT e.id, e.starts_at FROM irl.events e WHERE " + f.where() + after + " ORDER BY e.starts_at, e.id LIMIT :limit", p,
                        (rs, i) -> new Row(Db.uuid(rs, "id"), Db.instant(rs, "starts_at")));
                boolean more = rows.size() > limit;
                List<Row> shown = more ? rows.subList(0, limit) : rows;
                ids = shown.stream().map(Row::id).toList();
                if (more) next = Cursors.encodeTime(shown.get(shown.size() - 1).at(), shown.get(shown.size() - 1).id());
            }
            case "popular" -> {
                Keyset.Key key = Keyset.decode(query.cursor());
                String after = "";
                if (key != null) {
                    after = " AND (" + POPULARITY + " < :kv OR (" + POPULARITY + " = :kv AND e.id > :kid))";
                    p.addValue("kv", (int) key.value()).addValue("kid", key.id());
                }
                record Row(UUID id, int score) { }
                List<Row> rows = db.list("SELECT e.id, " + POPULARITY + " AS score FROM irl.events e WHERE " + f.where() + after + " ORDER BY score DESC, e.id LIMIT :limit", p,
                        (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getInt("score")));
                boolean more = rows.size() > limit;
                List<Row> shown = more ? rows.subList(0, limit) : rows;
                ids = shown.stream().map(Row::id).toList();
                if (more) next = Keyset.encode(shown.get(shown.size() - 1).score(), shown.get(shown.size() - 1).id());
            }
            case "distance" -> {
                int offset = Cursors.decodeOffset(query.cursor());
                p.addValue("offset", offset);
                List<UUID> rows = db.column("SELECT e.id FROM irl.events e WHERE " + f.where()
                        + " ORDER BY ST_Distance(e.location, ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography), e.id LIMIT :limit OFFSET :offset", p, UUID.class);
                boolean more = rows.size() > limit;
                ids = more ? rows.subList(0, limit) : rows;
                if (more) next = Cursors.encodeOffset(offset + limit);
            }
            default -> {
                int offset = Cursors.decodeOffset(query.cursor());
                if (!f.text().isEmpty()) {
                    p.addValue("offset", offset);
                    List<UUID> rows = db.column("SELECT e.id FROM irl.events e WHERE " + f.where() + " ORDER BY " + QueryText.score("e.search", "e.title")
                            + " DESC, e.starts_at, e.id LIMIT :limit OFFSET :offset", p, UUID.class);
                    boolean more = rows.size() > limit;
                    ids = more ? rows.subList(0, limit) : rows;
                    if (more) next = Cursors.encodeOffset(offset + limit);
                } else {
                    List<Ranker.Candidate> candidates = feed.candidates(f.where(), p, FeedData.MAX_CANDIDATES);
                    candidates = FeedData.withFriends(candidates, feed.friendCounts(candidates.stream().map(Ranker.Candidate::id).toList(), caller.id(), cards));
                    Ranker.Profile profile = feed.profile(caller.id(), f.near() == null ? null : f.near().lat(), f.near() == null ? null : f.near().lng(), lang);
                    List<Ranker.Scored> ranked = Ranker.rank(candidates, profile, clock.instant(), f.zone(), lang);
                    int end = Math.min(ranked.size(), offset + limit);
                    List<Ranker.Scored> page = offset >= ranked.size() ? List.of() : ranked.subList(offset, end);
                    ids = page.stream().map(s -> s.candidate().id()).toList();
                    page.forEach(s -> reasons.put(s.candidate().id(), s.reasons()));
                    if (end < ranked.size()) next = Cursors.encodeOffset(end);
                }
            }
        }
        List<EventCard> loaded = cards.load(ids, caller, f.near(), lang);
        if (reasons.isEmpty()) return new Cursors.Page<>(loaded, next);
        List<EventCard> withReasons = loaded.stream().map(c -> withReasons(c, reasons.getOrDefault(c.id(), List.of()))).toList();
        return new Cursors.Page<>(withReasons, next);
    }

    public static EventCard withReasons(EventCard c, List<String> reasons) {
        return new EventCard(c.id(), c.slug(), c.citySlug(), c.title(), c.category(), c.startsAt(), c.endsAt(), c.timezone(), c.venue(), c.locationName(), c.location(),
                c.distanceKm(), c.price(), c.cover(), c.organizer(), c.interestedCount(), c.goingCount(), c.saveCount(), c.friendsGoing(), c.confidence(), c.status(),
                reasons, c.me());
    }

    // ------------------------------------------------------------------ map

    @Transactional(readOnly = true)
    public MapResponse map(Caller caller, String city, String bboxText, String category, String when, Instant from, Instant to, Boolean free, BigDecimal priceMax, String q) {
        QueryText.useTypoThreshold(db);
        Bbox bbox = Bbox.parse(bboxText);
        if (bbox == null) throw ApiException.invalid("bbox", "Send the map area as bbox=west,south,east,north.");
        LatLng middle = new LatLng((bbox.south() + bbox.north()) / 2, (bbox.west() + bbox.east()) / 2);
        Filter f = filter(caller, city, q, category, when, from, to, free, priceMax, null, null, null, null, null, null, false, middle);
        String where = f.where() + " AND " + Bbox.sql("e.location");
        bbox.bind(f.params());
        record Pin(MapPin pin, Ranker.Candidate candidate, long total) { }
        String lang = Viewer.lang();
        boolean standIns = catalog.standInPhotos();
        List<Pin> rows = db.list("SELECT e.id, e.slug, c.slug AS city_slug, e.title, cat.id AS cat_id, cat.color, " + Geo.columns("e.location", "loc")
                        + ", e.starts_at, e.price_min, e.price_max, e.currency, e.is_free, e.save_count, e.interested_count, e.going_count, e.share_count, "
                        + "coalesce(e.published_at, e.created_at) AS published, ARRAY(SELECT ec.category_id FROM irl.event_categories ec WHERE ec.event_id = e.id) AS extra, "
                        + Images.columns("cm", "cover") + ", count(*) OVER () AS total FROM irl.events e JOIN irl.cities c ON c.id = e.city_id "
                        + "JOIN irl.categories cat ON cat.id = e.primary_category_id LEFT JOIN irl.media_assets cm ON cm.id = irl.event_cover(e.cover_media_id, e.venue_id, e.id, e.primary_category_id) AND cm.status = 'ready' "
                        + "WHERE " + where + " ORDER BY " + POPULARITY + " DESC, e.starts_at, e.id LIMIT 1000", f.params(),
                (rs, i) -> {
                    var cover = images.read(rs, "cover");
                    var price = PriceLabels.of(rs.getBoolean("is_free"), rs.getBigDecimal("price_min"), rs.getBigDecimal("price_max"), rs.getString("currency").strip(), lang);
                    LatLng loc = Geo.read(rs, "loc");
                    UUID id = Db.uuid(rs, "id");
                    // a bare URL can't say it is a stand-in photo, so none is sent while those are switched off
                    var pin = new MapPin(id, rs.getString("slug"), rs.getString("city_slug"), rs.getString("title"), rs.getString("cat_id"), rs.getString("color"), loc,
                            Db.instant(rs, "starts_at"), price.label(), price.isFree(),
                            cover == null || cover.representative() && !standIns ? null : cover.urls().get("sm"));
                    var candidate = new Ranker.Candidate(id, rs.getString("cat_id"), Db.strings(rs, "extra"), Db.instant(rs, "starts_at"), loc.lat(), loc.lng(),
                            rs.getInt("save_count"), rs.getInt("interested_count"), rs.getInt("going_count"), rs.getInt("share_count"), Db.instant(rs, "published"), 0);
                    return new Pin(pin, candidate, rs.getLong("total"));
                });
        long total = rows.isEmpty() ? 0 : rows.get(0).total();
        Ranker.Profile profile = feed.profile(caller.id(), null, null, lang);
        Map<UUID, Double> score = new HashMap<>();
        for (Ranker.Scored s : Ranker.rank(rows.stream().map(Pin::candidate).toList(), profile, clock.instant(), f.zone(), lang)) score.put(s.candidate().id(), s.score());
        List<MapPin> pins = rows.stream().sorted((a, b) -> Double.compare(score.get(b.pin().id()), score.get(a.pin().id()))).limit(MAP_LIMIT).map(Pin::pin).toList();
        return new MapResponse(pins, total, total > pins.size());
    }
}
