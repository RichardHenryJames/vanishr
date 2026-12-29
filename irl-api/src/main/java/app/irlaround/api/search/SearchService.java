package app.irlaround.api.search;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.EventCardsService;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.Location;
import app.irlaround.api.model.Dtos.OrganizerSummary;
import app.irlaround.api.model.Dtos.SearchResults;
import app.irlaround.api.model.Dtos.Suggestion;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import app.irlaround.api.venues.VenueCardsService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Unified search and typeahead. Matching is a weighted tsvector (words, prefix on the last word) OR trigram similarity (>= 0.3, typo tolerant);
 * both work for Hindi and English. User text only ever reaches SQL as bound parameters built from {@link QueryText}.
 */
@Component
public class SearchService {
    public static final Set<String> TYPES = Set.of("events", "venues", "communities", "users", "organizers", "locations");
    private static final int DEFAULT_PER_TYPE = 5;
    private static final int MAX_PER_TYPE = 20;
    private static final int HISTORY_MAX = 20;

    private final Db db;
    private final Clock clock;
    private final EventCardsService eventCards;
    private final VenueCardsService venueCards;
    private final Users users;
    private final Images images;
    private final app.irlaround.api.events.Cities cities;
    private final ObjectProvider<Spi.CommunityCards> communityCards;

    public SearchService(Db db, Clock clock, EventCardsService eventCards, VenueCardsService venueCards, Users users, Images images,
                         app.irlaround.api.events.Cities cities, ObjectProvider<Spi.CommunityCards> communityCards) {
        this.db = db;
        this.clock = clock;
        this.eventCards = eventCards;
        this.venueCards = venueCards;
        this.users = users;
        this.images = images;
        this.cities = cities;
        this.communityCards = communityCards;
    }

    // ------------------------------------------------------------------ search

    @Transactional
    public SearchResults search(Caller caller, String rawQuery, String city, String types, Double lat, Double lng, Integer limit, String lang) {
        QueryText text = QueryText.parse(rawQuery);
        LatLng near = Geo.optional("lat", lat, lng);
        Set<String> wanted = parseTypes(types);
        int n = limit == null ? DEFAULT_PER_TYPE : Math.max(1, Math.min(MAX_PER_TYPE, limit));
        UUID cityId = city == null || city.isBlank() ? null : cities.requireBrowsable(city).id();
        String shown = text.phrase();
        if (text.isEmpty()) return new SearchResults(shown, List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        QueryText.useTypoThreshold(db);
        MapSqlParameterSource p = EventAccess.bind(Db.p("tsq", text.tsQuery(), "phrase", text.phrase(), "like", "%" + text.phrase() + "%", "n", n, "city", cityId), caller);
        List<EventCard> events = wanted.contains("events") ? events(caller, p, text, cityId, near, lang) : List.of();
        List<VenueSummary> venues = wanted.contains("venues") ? venues(caller, p, text, cityId, near) : List.of();
        List<CommunitySummary> communities = wanted.contains("communities") ? communities(caller, p, text) : List.of();
        List<UserSummary> people = wanted.contains("users") ? people(caller, p, text) : List.of();
        List<OrganizerSummary> organizers = wanted.contains("organizers") ? organizers(p, text) : List.of();
        List<Location> locations = wanted.contains("locations") ? locations(p, text, cityId, n) : List.of();
        if (caller.signedIn() && text.phrase().length() >= 2) remember(caller.id(), text.phrase());
        return new SearchResults(shown, events, venues, communities, people, organizers, locations);
    }

    private static Set<String> parseTypes(String types) {
        if (types == null || types.isBlank()) return TYPES;
        Set<String> out = new LinkedHashSet<>();
        for (String part : types.split(",")) {
            String type = part.strip().toLowerCase(Locale.ROOT);
            if (type.isEmpty()) continue;
            if (!TYPES.contains(type)) throw ApiException.invalid("types", "Use events, venues, communities, users, organizers or locations.");
            out.add(type);
        }
        return out.isEmpty() ? TYPES : out;
    }

    private List<EventCard> events(Caller caller, MapSqlParameterSource p, QueryText text, UUID cityId, LatLng near, String lang) {
        MapSqlParameterSource q = copy(p);
        Db.add(q, "now", clock.instant());
        List<UUID> ids = db.column("SELECT e.id FROM irl.events e WHERE " + EventAccess.listed("e", caller) + " AND (e.starts_at IS NULL OR coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now) "
                + (cityId == null ? "" : "AND e.city_id = :city ") + "AND " + text.matches("e.search", "e.title") + " ORDER BY " + QueryText.score("e.search", "e.title")
                + " DESC, e.starts_at NULLS LAST, e.id LIMIT :n", q, UUID.class);
        return eventCards.load(ids, caller, near, lang);
    }

    private List<VenueSummary> venues(Caller caller, MapSqlParameterSource p, QueryText text, UUID cityId, LatLng near) {
        // candidates are bounded by popularity first so a very common word never scores thousands of rows
        List<UUID> ids = db.column("SELECT m.id FROM (SELECT v.id, v.search, v.name, v.popularity FROM irl.venues v WHERE v.status = 'active' "
                + (cityId == null ? "" : "AND v.city_id = :city ") + "AND " + text.matches("v.search", "v.name") + " ORDER BY v.popularity DESC, v.id LIMIT 200) m "
                + "ORDER BY " + QueryText.score("m.search", "m.name") + " DESC, m.popularity DESC, m.id LIMIT :n", p, UUID.class);
        return venueCards.load(ids, near, caller);
    }

    private List<CommunitySummary> communities(Caller caller, MapSqlParameterSource p, QueryText text) {
        Spi.CommunityCards provider = communityCards.getIfAvailable();
        if (provider == null) return List.of();
        List<UUID> ids = db.column("SELECT c.id FROM irl.communities c WHERE c.status = 'active' AND c.visibility = 'public' AND "
                + text.matches("c.search", "c.name") + " AND (c.owner_id IS NULL OR " + Users.notBlocked("c.owner_id", caller.id()) + ") "
                + (p.hasValue("city") && p.getValue("city") != null ? "AND c.city_id = :city " : "") + "ORDER BY " + QueryText.score("c.search", "c.name")
                + " DESC, c.member_count DESC, c.id LIMIT :n", p, UUID.class);
        return ids.isEmpty() ? List.of() : provider.load(ids, caller.id());
    }

    private List<UserSummary> people(Caller caller, MapSqlParameterSource p, QueryText text) {
        if (text.phrase().length() < 2) return List.of();
        String name = "(u.username::text || ' ' || u.display_name)";
        List<UUID> ids = db.column("SELECT u.id FROM irl.users u LEFT JOIN irl.user_profiles up ON up.user_id = u.id WHERE u.status = 'active' AND coalesce(up.visibility, 'public') = 'public' "
                + "AND (" + name + " ILIKE :like OR " + name + " % :phrase) AND " + Users.notBlocked("u.id", caller.id())
                + (caller.signedIn() ? " AND u.id <> :viewer" : "") + " ORDER BY similarity(" + name + ", :phrase) DESC, u.id LIMIT :n", p, UUID.class);
        return users.inOrder(ids);
    }

    private List<OrganizerSummary> organizers(MapSqlParameterSource p, QueryText text) {
        return db.list("SELECT o.id, o.slug, o.name, (o.verification_status = 'verified') AS verified, " + Images.columns("lm", "logo") + " FROM irl.organizers o "
                        + "LEFT JOIN irl.media_assets lm ON lm.id = o.logo_media_id AND lm.status = 'ready' WHERE o.status = 'active' AND (" + text.similarTo("o.name") + " OR o.name ILIKE :like) "
                        + "ORDER BY (o.verification_status = 'verified') DESC, similarity(o.name, :phrase) DESC, o.id LIMIT :n", p,
                (rs, i) -> new OrganizerSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), images.read(rs, "logo"), rs.getBoolean("verified")));
    }

    private List<Location> locations(MapSqlParameterSource p, QueryText text, UUID cityId, int n) {
        if (text.phrase().length() < 3) return List.of();
        List<Location> out = new ArrayList<>(db.list("SELECT v.locality, c.slug, avg(ST_Y(v.location::geometry)) AS lat, avg(ST_X(v.location::geometry)) AS lng, count(*) AS n "
                        + "FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE v.status = 'active' AND v.locality IS NOT NULL AND (v.locality ILIKE :like OR " + text.similarTo("v.locality") + ") "
                        + (cityId == null ? "" : "AND v.city_id = :city ") + "GROUP BY v.locality, c.slug ORDER BY count(*) DESC, v.locality LIMIT :n", p,
                (rs, i) -> new Location(rs.getString("locality"), rs.getString("slug"), new LatLng(Geo.round(rs.getDouble("lat")), Geo.round(rs.getDouble("lng"))), rs.getLong("n"))));
        if (out.size() < n) {
            db.list("SELECT c.name, c.slug, ST_Y(c.center::geometry) AS lat, ST_X(c.center::geometry) AS lng, (SELECT count(*) FROM irl.venues v WHERE v.city_id = c.id AND v.status = 'active') AS n "
                            + "FROM irl.cities c WHERE c.status <> 'hidden' AND (c.name ILIKE :like OR c.name_local ILIKE :like) "
                            + (cityId == null ? "" : "AND c.id = :city ") + "ORDER BY c.sort_order LIMIT 3", p,
                    (rs, i) -> new Location(rs.getString("name"), rs.getString("slug"), new LatLng(Geo.round(rs.getDouble("lat")), Geo.round(rs.getDouble("lng"))), rs.getLong("n")))
                    .forEach(l -> { if (out.size() < n) out.add(l); });
        }
        return out;
    }

    private static MapSqlParameterSource copy(MapSqlParameterSource p) {
        MapSqlParameterSource q = new MapSqlParameterSource();
        for (String name : p.getParameterNames()) q.addValue(name, p.getValue(name));
        return q;
    }

    // ------------------------------------------------------------------ suggest

    @Transactional(readOnly = true)
    public List<Suggestion> suggest(Caller caller, String rawQuery, String city, String lang) {
        QueryText text = QueryText.parse(rawQuery);
        if (text.isEmpty()) return List.of();
        QueryText.useTypoThreshold(db);
        UUID cityId = city == null || city.isBlank() ? null : cities.requireBrowsable(city).id();
        MapSqlParameterSource p = EventAccess.bind(Db.p("tsq", text.tsQuery(), "phrase", text.phrase(), "like", "%" + text.phrase() + "%", "prefix", text.phrase() + "%", "city", cityId,
                "now", java.time.OffsetDateTime.ofInstant(clock.instant(), java.time.ZoneOffset.UTC)), caller);
        boolean hi = "hi".equals(lang);
        String cityScope = cityId == null ? "" : "AND %s.city_id = :city ";
        List<Suggestion> out = new ArrayList<>();
        if (caller.signedIn()) {
            db.column("SELECT query FROM irl.search_history WHERE user_id = :viewer AND lower(query) LIKE :prefix ORDER BY created_at DESC LIMIT 2", p, String.class)
                    .forEach(q -> out.add(new Suggestion("query", q, null, "/search?q=" + encode(q))));
        }
        db.list("SELECT id, name_en, name_hi FROM irl.categories WHERE lower(name_en) LIKE :prefix OR name_hi LIKE :prefix OR id LIKE :prefix ORDER BY sort_order LIMIT 2", p,
                (rs, i) -> new Suggestion("category", rs.getString(hi ? "name_hi" : "name_en"), null, (city == null || city.isBlank() ? "" : "/" + city.toLowerCase(Locale.ROOT)) + "/events?category=" + rs.getString("id")))
                .forEach(out::add);
        if (text.phrase().length() >= 2) {
            db.list("SELECT v.locality, c.slug, count(*) AS n FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE v.status = 'active' AND v.locality ILIKE :prefix "
                            + String.format(cityScope, "v") + "GROUP BY v.locality, c.slug ORDER BY count(*) DESC LIMIT 2", p,
                    (rs, i) -> new Suggestion("location", rs.getString("locality"), rs.getLong("n") + (hi ? " जगहें" : " places"),
                            "/" + rs.getString("slug") + "/venues?q=" + encode(rs.getString("locality")))).forEach(out::add);
        }
        db.list("SELECT v.name, v.slug, c.slug AS city_slug, v.locality FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE v.status = 'active' " + String.format(cityScope, "v")
                        + "AND " + text.matches("v.search", "v.name") + " ORDER BY " + QueryText.score("v.search", "v.name") + " DESC, v.popularity DESC, v.id LIMIT 3", p,
                (rs, i) -> new Suggestion("venue", rs.getString("name"), rs.getString("locality"), "/" + rs.getString("city_slug") + "/venues/" + rs.getString("slug"))).forEach(out::add);
        db.list("SELECT e.title, e.slug, c.slug AS city_slug, c.name AS city_name FROM irl.events e JOIN irl.cities c ON c.id = e.city_id WHERE " + EventAccess.listed("e", caller)
                        + " AND (e.starts_at IS NULL OR coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now) " + String.format(cityScope, "e") + "AND "
                        + text.matches("e.search", "e.title") + " ORDER BY " + QueryText.score("e.search", "e.title") + " DESC, e.starts_at NULLS LAST, e.id LIMIT 3", p,
                (rs, i) -> new Suggestion("event", rs.getString("title"), rs.getString("city_name"), "/" + rs.getString("city_slug") + "/events/" + rs.getString("slug"))).forEach(out::add);
        db.list("SELECT m.name, m.slug, c.slug AS city_slug, c.name AS city_name FROM irl.communities m JOIN irl.cities c ON c.id = m.city_id WHERE m.status = 'active' AND m.visibility = 'public' "
                        + String.format(cityScope, "m") + "AND " + text.matches("m.search", "m.name") + " ORDER BY " + QueryText.score("m.search", "m.name") + " DESC, m.member_count DESC, m.id LIMIT 2", p,
                (rs, i) -> new Suggestion("community", rs.getString("name"), rs.getString("city_name"), "/" + rs.getString("city_slug") + "/communities/" + rs.getString("slug"))).forEach(out::add);
        Map<String, Suggestion> unique = new LinkedHashMap<>();
        for (Suggestion s : out) unique.putIfAbsent(s.type() + "|" + s.label().toLowerCase(Locale.ROOT), s);
        return unique.values().stream().limit(8).toList();
    }

    private static String encode(String value) {
        return java.net.URLEncoder.encode(value, java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20");
    }

    // ------------------------------------------------------------------ history

    /** Remembers the (normalised) query, newest first, at most 20 per user; a repeated query just moves to the top. */
    @Transactional
    public void remember(UUID user, String phrase) {
        db.update("INSERT INTO irl.search_history (user_id, query) VALUES (:u, :q) ON CONFLICT (user_id, lower(query)) DO UPDATE SET created_at = now()", Db.p("u", user, "q", phrase));
        db.update("DELETE FROM irl.search_history WHERE user_id = :u AND id NOT IN (SELECT id FROM irl.search_history WHERE user_id = :u ORDER BY created_at DESC, id DESC LIMIT "
                + HISTORY_MAX + ")", Db.p("u", user));
    }

    public List<String> history(UUID user) {
        return db.column("SELECT query FROM irl.search_history WHERE user_id = :u ORDER BY created_at DESC, id DESC LIMIT " + HISTORY_MAX, Db.p("u", user), String.class);
    }

    public void clearHistory(UUID user) {
        db.update("DELETE FROM irl.search_history WHERE user_id = :u", Db.p("u", user));
    }

    public void removeFromHistory(UUID user, String query) {
        QueryText text = QueryText.parse(query);
        String key = text.isEmpty() ? (query == null ? "" : query.strip()) : text.phrase();
        db.update("DELETE FROM irl.search_history WHERE user_id = :u AND lower(query) = lower(:q)", Db.p("u", user, "q", key));
    }
}
