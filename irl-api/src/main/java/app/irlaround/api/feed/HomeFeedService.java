package app.irlaround.api.feed;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.Cities;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.EventCardsService;
import app.irlaround.api.events.Windows;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.CollectionRef;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.HomeFeed;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.search.EventQueryService;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.venues.VenueCardsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * GET /v1/cities/{slug}/home. Candidates are bounded (at most 300 events, one indexed query), scored by {@link Ranker} in Java, cut into the
 * documented sections (omitted when empty, at most 12 items, hero 5), then merged with the sections other modules provide through
 * {@link Spi.HomeSectionProvider}. Anonymous viewers get a full feed from places, venues and suggestions even when the city has no events.
 */
@Component
public class HomeFeedService {
    private static final Logger log = LoggerFactory.getLogger(HomeFeedService.class);
    static final int MAX_ITEMS = 12;
    static final int MAX_HERO = 5;
    private static final int HORIZON_DAYS = 60;

    private final Db db;
    private final Cities cities;
    private final FeedData data;
    private final EventCardsService cards;
    private final VenueCardsService venueCards;
    private final Images images;
    private final Clock clock;
    private final ObjectProvider<Spi.CommunityCards> communityCards;
    private final ObjectProvider<Spi.PlanCards> planCards;
    private final ObjectProvider<Spi.HomeSectionProvider> providers;

    public HomeFeedService(Db db, Cities cities, FeedData data, EventCardsService cards, VenueCardsService venueCards, Images images, Clock clock,
                           ObjectProvider<Spi.CommunityCards> communityCards, ObjectProvider<Spi.PlanCards> planCards,
                           ObjectProvider<Spi.HomeSectionProvider> providers) {
        this.db = db;
        this.cities = cities;
        this.data = data;
        this.cards = cards;
        this.venueCards = venueCards;
        this.images = images;
        this.clock = clock;
        this.communityCards = communityCards;
        this.planCards = planCards;
        this.providers = providers;
    }

    /** A section whose events are still ids; they are loaded together in one round of queries. */
    private record Pending(int position, String id, String layout, String title, String subtitle, String seeAll, List<UUID> ids) { }

    public HomeFeed home(String citySlug, Caller caller, Double lat, Double lng, Integer radiusKm, String lang) {
        Cities.Info city = cities.requireBrowsable(citySlug);
        LatLng near = Geo.optional("lat", lat, lng);
        boolean hi = "hi".equals(lang);
        Instant now = clock.instant();
        ZoneId zone = city.zone();
        MapSqlParameterSource p = EventAccess.bind(Db.p("city", city.id(), "horizon", java.time.OffsetDateTime.ofInstant(now.plus(Duration.ofDays(HORIZON_DAYS)), java.time.ZoneOffset.UTC)), caller);
        Db.add(p, "now", now);
        String upcoming = "e.city_id = :city AND " + EventAccess.listed("e", caller) + " AND e.starts_at IS NOT NULL AND e.starts_at < :horizon "
                + "AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now";
        List<Ranker.Candidate> candidates = data.candidates(upcoming, p, FeedData.MAX_CANDIDATES);
        candidates = FeedData.withFriends(candidates, data.friendCounts(candidates.stream().map(Ranker.Candidate::id).toList(), caller.id(), cards));
        Ranker.Profile profile = data.profile(caller.id(), near == null ? null : near.lat(), near == null ? null : near.lng(), lang);
        List<Ranker.Scored> ranked = Ranker.rank(candidates, profile, now, zone, lang);
        Map<UUID, List<String>> reasons = new HashMap<>();
        ranked.forEach(s -> reasons.put(s.candidate().id(), s.reasons()));
        boolean sparse = candidates.size() < 3;
        String slug = city.slug();

        List<Pending> events = new ArrayList<>();
        // 1 featured
        List<UUID> featured = featuredIds(city, caller, now);
        if (featured.isEmpty()) featured = ranked.stream().filter(s -> s.candidate().startsAt() != null).limit(1).map(s -> s.candidate().id()).toList();
        events.add(new Pending(100, "featured", "hero", t(hi, "Featured", "ख़ास चुनिंदा"), null, "/" + slug + "/events", limit(featured, MAX_HERO)));
        // 3 today
        Windows.Window today = Windows.today(now, zone);
        List<UUID> todayIds = ranked.stream().filter(s -> today.contains(s.candidate().startsAt()))
                .sorted(Comparator.comparing((Ranker.Scored s) -> s.candidate().startsAt()).thenComparing(Comparator.comparingDouble(Ranker.Scored::score).reversed()))
                .map(s -> s.candidate().id()).toList();
        events.add(new Pending(300, "happening-today", "carousel", t(hi, "Happening today", "आज क्या हो रहा है"), null, "/" + slug + "/events?when=today", limit(todayIds, MAX_ITEMS)));
        // 4 friends
        if (caller.signedIn()) {
            List<UUID> friends = ranked.stream().filter(s -> s.candidate().friends() > 0)
                    .sorted(Comparator.comparingInt((Ranker.Scored s) -> s.candidate().friends()).reversed().thenComparing(Comparator.comparingDouble(Ranker.Scored::score).reversed()))
                    .map(s -> s.candidate().id()).toList();
            events.add(new Pending(400, "friends-interested", "carousel", t(hi, "People you follow are into these", "आपके फ़ॉलो किए लोगों की पसंद"), null, null, limit(friends, MAX_ITEMS)));
        }
        // 5 weekend
        Windows.Window weekend = Windows.weekend(now, zone);
        List<UUID> weekendIds = ranked.stream().filter(s -> weekend.contains(s.candidate().startsAt())).map(s -> s.candidate().id()).toList();
        events.add(new Pending(500, "this-weekend", "carousel", t(hi, "This weekend", "इस वीकेंड"), null, "/" + slug + "/events?when=weekend", limit(weekendIds, MAX_ITEMS)));
        // 6 popular near you
        int radius = radiusKm == null ? 25 : Math.max(1, Math.min(200, radiusKm));
        Predicate<Ranker.Scored> within = s -> near == null || (s.candidate().lat() != null && s.candidate().lng() != null
                && Geo.haversineKm(near.lat(), near.lng(), s.candidate().lat(), s.candidate().lng()) <= radius);
        List<UUID> popular = ranked.stream().filter(within).filter(s -> s.popularity() > 0)
                .sorted(Comparator.comparingDouble(Ranker.Scored::popularity).reversed().thenComparing(Comparator.comparingDouble(Ranker.Scored::score).reversed()))
                .map(s -> s.candidate().id()).toList();
        events.add(new Pending(600, "popular-near-you", "carousel", near != null ? t(hi, "Popular near you", "आपके पास मशहूर") : t(hi, "Popular in " + city.name(), city.name() + " में मशहूर"),
                null, "/" + slug + "/events?sort=popular", limit(popular, MAX_ITEMS)));
        // 7 trending
        events.add(new Pending(700, "trending", "carousel", t(hi, "Trending now", "अभी ट्रेंड में"), null, "/" + slug + "/events?sort=popular", limit(trending(candidates, now), MAX_ITEMS)));
        // 8 by interest
        int position = 800;
        for (String[] interest : data.interests(caller.id(), lang, 2)) {
            List<UUID> ids = ranked.stream().filter(s -> s.candidate().categoryId().equals(interest[1])
                            || (s.candidate().extraCategoryIds() != null && s.candidate().extraCategoryIds().contains(interest[1])))
                    .map(s -> s.candidate().id()).toList();
            events.add(new Pending(position++, "interest-" + interest[0], "carousel", interest[2],
                    t(hi, "Because you like " + interest[2], "क्योंकि आपको " + interest[2] + " पसंद है"), "/" + slug + "/events?category=" + interest[1], limit(ids, MAX_ITEMS)));
        }
        // suggestions fill a sparse city
        if (sparse) {
            events.add(new Pending(250, "curated-suggestions", "carousel", t(hi, "Curated suggestions", "चुनिंदा सुझाव"),
                    t(hi, "Ideas for when nothing is scheduled yet", "अभी कोई इवेंट तय नहीं, तब के लिए आइडिया"), null, suggestionIds(city, caller)));
        }

        List<UUID> allIds = events.stream().flatMap(e -> e.ids().stream()).distinct().toList();
        Map<UUID, EventCard> loaded = new HashMap<>();
        cards.load(allIds, caller, near, lang).forEach(c -> loaded.put(c.id(), c));

        List<Spi.HomeSectionProvider.Positioned> sections = new ArrayList<>();
        for (Pending e : events) {
            List<EventCard> items = e.ids().stream().map(loaded::get).filter(java.util.Objects::nonNull)
                    .map(c -> reasons.containsKey(c.id()) ? EventQueryService.withReasons(c, reasons.get(c.id())) : c).toList();
            if (!items.isEmpty()) sections.add(new Spi.HomeSectionProvider.Positioned(e.position(), new HomeSection(e.id(), "events", e.layout(), e.title(), e.subtitle(), e.seeAll(), items)));
        }
        add(sections, 200, categories(hi));
        add(sections, 900, collections(city, hi));
        add(sections, 1000, communities(city, caller, profile, hi));
        add(sections, 1100, plans(city, caller, hi));
        add(sections, 1200, venues(city, caller, near, radius, upcoming, p, hi));
        sections.addAll(provided(city, caller, near));
        List<HomeSection> ordered = sections.stream().sorted(Comparator.comparingInt(Spi.HomeSectionProvider.Positioned::position))
                .map(Spi.HomeSectionProvider.Positioned::section).filter(s -> s.items() != null && !s.items().isEmpty()).toList();
        return new HomeFeed(city.dto(), now, ordered, sparse);
    }

    private static void add(List<Spi.HomeSectionProvider.Positioned> sections, int position, HomeSection section) {
        if (section != null && section.items() != null && !section.items().isEmpty()) sections.add(new Spi.HomeSectionProvider.Positioned(position, section));
    }

    private static String t(boolean hi, String en, String hindi) {
        return hi ? hindi : en;
    }

    private static List<UUID> limit(List<UUID> ids, int max) {
        return ids.size() <= max ? ids : ids.subList(0, max);
    }

    // ------------------------------------------------------------------ event sections

    private List<UUID> featuredIds(Cities.Info city, Caller caller, Instant now) {
        MapSqlParameterSource p = EventAccess.bind(Db.p("city", city.id()), caller);
        Db.add(p, "now", now);
        return db.column("SELECT fs.event_id FROM irl.featured_slots fs JOIN irl.events e ON e.id = fs.event_id WHERE fs.city_id = :city AND fs.starts_at <= :now AND fs.ends_at > :now AND "
                + EventAccess.listed("e", caller) + " AND e.starts_at IS NOT NULL AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now "
                + "ORDER BY fs.position, fs.created_at, fs.id LIMIT " + MAX_HERO, p, UUID.class);
    }

    /** Events with the most saves, interested marks and shares in the last 72 hours (among the candidates). */
    private List<UUID> trending(List<Ranker.Candidate> candidates, Instant now) {
        if (candidates.isEmpty()) return List.of();
        List<UUID> ids = candidates.stream().map(Ranker.Candidate::id).toList();
        Map<UUID, Integer> counts = new HashMap<>();
        MapSqlParameterSource p = Db.p("ids", ids);
        Db.add(p, "since", now.minus(Duration.ofHours(72)));
        db.list("SELECT event_id, count(*) AS n FROM (SELECT event_id FROM irl.event_saves WHERE event_id IN (:ids) AND created_at >= :since "
                        + "UNION ALL SELECT event_id FROM irl.event_attendees WHERE event_id IN (:ids) AND status = 'interested' AND updated_at >= :since "
                        + "UNION ALL SELECT event_id FROM irl.event_shares WHERE event_id IN (:ids) AND created_at >= :since) x GROUP BY event_id", p,
                (rs, i) -> Map.entry(Db.uuid(rs, "event_id"), rs.getInt("n"))).forEach(e -> counts.put(e.getKey(), e.getValue()));
        return counts.entrySet().stream().sorted(Map.Entry.<UUID, Integer>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .map(Map.Entry::getKey).toList();
    }

    private List<UUID> suggestionIds(Cities.Info city, Caller caller) {
        return db.column("SELECT e.id FROM irl.events e WHERE e.city_id = :city AND e.confidence = 'suggestion' AND " + EventAccess.listed("e", caller)
                        + " ORDER BY (e.save_count + e.interested_count + e.going_count) DESC, e.created_at DESC, e.id LIMIT " + MAX_ITEMS,
                EventAccess.bind(Db.p("city", city.id()), caller), UUID.class);
    }

    // ------------------------------------------------------------------ other sections

    private HomeSection categories(boolean hi) {
        List<CategoryChip> chips = db.list("SELECT id, name_en, name_hi, color, icon FROM irl.categories ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new CategoryChip(rs.getString("id"), rs.getString(hi ? "name_hi" : "name_en"), rs.getString("color"), rs.getString("icon")));
        return new HomeSection("categories", "categories", "chips", t(hi, "Browse by category", "अपनी पसंद चुनिए"), null, null, chips);
    }

    private HomeSection collections(Cities.Info city, boolean hi) {
        List<CollectionRef> items = db.list("SELECT c.id, c.slug, c.title, c.subtitle, " + Images.columns("m", "cover") + " FROM irl.curated_collections c "
                        + "LEFT JOIN irl.media_assets m ON m.id = coalesce(c.cover_media_id, irl.stock_cover(c.id, 'default')) AND m.status = 'ready' WHERE c.city_id = :city AND c.status = 'published' "
                        + "ORDER BY c.position, c.created_at, c.id LIMIT " + MAX_ITEMS, Db.p("city", city.id()),
                (rs, i) -> new CollectionRef(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("title"), rs.getString("subtitle"), images.read(rs, "cover")));
        return new HomeSection("collections", "collections", "carousel", t(hi, "Curated collections", "चुनिंदा संग्रह"), null, null, items);
    }

    private HomeSection communities(Cities.Info city, Caller caller, Ranker.Profile profile, boolean hi) {
        Spi.CommunityCards provider = communityCards.getIfAvailable();
        if (provider == null) return null;
        Set<String> interestCategories = profile.interestLabels().keySet();
        MapSqlParameterSource p = EventAccess.bind(Db.p("city", city.id(), "cats", interestCategories.isEmpty() ? List.of("-") : new ArrayList<>(interestCategories)), caller);
        List<UUID> ids = db.column("SELECT c.id FROM irl.communities c WHERE c.city_id = :city AND c.status = 'active' AND c.visibility = 'public' AND c.confidence IN ('confirmed', 'demo') "
                + "AND (c.owner_id IS NULL OR " + app.irlaround.api.users.Users.notBlocked("c.owner_id", caller.id()) + ") "
                + "ORDER BY (c.category_id IN (:cats)) DESC, c.member_count DESC, c.id LIMIT " + MAX_ITEMS, p, UUID.class);
        if (ids.isEmpty()) return null;
        return new HomeSection("communities", "communities", "carousel", t(hi, "Communities to join", "जुड़ने लायक समुदाय"), null, "/" + city.slug() + "/communities",
                provider.load(ids, caller.id()));
    }

    private HomeSection plans(Cities.Info city, Caller caller, boolean hi) {
        Spi.PlanCards provider = planCards.getIfAvailable();
        if (provider == null || !caller.signedIn()) return null;
        List<UUID> ids = db.column("SELECT p.id FROM irl.squad_plans p WHERE p.city_id = :city AND p.status = 'voting' AND (p.creator_id = :viewer OR (EXISTS (SELECT 1 FROM irl.follows f "
                        + "WHERE f.follower_id = :viewer AND f.followee_id = p.creator_id AND f.status = 'accepted') AND " + app.irlaround.api.users.Users.followsBack("p.creator_id", ":viewer")
                        + " AND " + app.irlaround.api.users.Users.notBlocked("p.creator_id", caller.id())
                        + ")) ORDER BY p.created_at DESC, p.id LIMIT " + MAX_ITEMS, EventAccess.bind(Db.p("city", city.id()), caller), UUID.class);
        if (ids.isEmpty()) return null;
        return new HomeSection("spontaneous-plans", "plans", "carousel", t(hi, "Spontaneous plans", "अचानक बने प्लान"), null, null, provider.load(ids, caller.id()));
    }

    /** Recommended venues by upcoming events, popularity and proximity; works with zero events (places only). */
    private HomeSection venues(Cities.Info city, Caller caller, LatLng near, int radiusKm, String upcomingWhere, MapSqlParameterSource eventParams, boolean hi) {
        Map<UUID, Integer> upcoming = new LinkedHashMap<>();
        db.list("SELECT e.venue_id, count(*) AS n FROM irl.events e WHERE " + upcomingWhere + " AND e.venue_id IS NOT NULL GROUP BY e.venue_id ORDER BY n DESC LIMIT 20", eventParams,
                (rs, i) -> Map.entry(Db.uuid(rs, "venue_id"), rs.getInt("n"))).forEach(e -> upcoming.put(e.getKey(), e.getValue()));
        Set<UUID> pool = new LinkedHashSet<>(upcoming.keySet());
        pool.addAll(db.column("SELECT v.id FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active' ORDER BY v.popularity DESC, v.id DESC LIMIT 40", Db.p("city", city.id()), UUID.class));
        if (near != null)
            pool.addAll(db.column("SELECT v.id FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active' AND ST_DWithin(v.location, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :m) "
                    + "ORDER BY v.popularity DESC, v.id DESC LIMIT 20", Db.p("city", city.id(), "lat", near.lat(), "lng", near.lng(), "m", radiusKm * 1000.0), UUID.class));
        if (pool.isEmpty()) return null;
        record V(UUID id, double popularity, Double km) { }
        List<V> venues = db.list("SELECT v.id, v.popularity, " + Geo.columns("v.location", "loc") + " FROM irl.venues v WHERE v.id IN (:ids) AND v.status = 'active'", Db.p("ids", new ArrayList<>(pool)),
                (rs, i) -> {
                    LatLng at = Geo.read(rs, "loc");
                    Double km = near == null || at == null ? null : Geo.haversineKm(near.lat(), near.lng(), at.lat(), at.lng());
                    return new V(Db.uuid(rs, "id"), rs.getFloat("popularity"), km);
                });
        List<UUID> ids = venues.stream().sorted(Comparator.comparingDouble((V v) -> -(0.5 * Math.min(1, upcoming.getOrDefault(v.id(), 0) / 3d) + 0.3 * v.popularity() + 0.2 * Ranker.proximity(v.km())))
                .thenComparing(V::id)).limit(MAX_ITEMS).map(V::id).toList();
        return new HomeSection("venues", "venues", "carousel", t(hi, "Places to check out", "घूमने-जाने की जगहें"), null, "/" + city.slug() + "/venues", venueCards.load(ids, near, caller));
    }

    /** Sections contributed by other modules; a provider that fails is skipped so the feed still renders. */
    private List<Spi.HomeSectionProvider.Positioned> provided(Cities.Info city, Caller caller, LatLng near) {
        List<Spi.HomeSectionProvider.Positioned> out = new ArrayList<>();
        providers.orderedStream().forEach(provider -> {
            try {
                List<Spi.HomeSectionProvider.Positioned> given = provider.sections(city.id(), city.slug(), caller.id(), near);
                if (given == null) return;
                for (Spi.HomeSectionProvider.Positioned s : given) {
                    if (s == null || s.section() == null || s.section().items() == null || s.section().items().isEmpty()) continue;
                    HomeSection section = s.section();
                    List<?> items = section.items().size() > MAX_ITEMS ? section.items().subList(0, MAX_ITEMS) : section.items();
                    out.add(new Spi.HomeSectionProvider.Positioned(s.position(), new HomeSection(section.id(), section.kind(), section.layout(), section.title(),
                            section.subtitle(), section.seeAll(), items)));
                }
            } catch (RuntimeException e) {
                log.warn("A home section provider failed: {}", e.getClass().getSimpleName());
            }
        });
        return out;
    }
}
