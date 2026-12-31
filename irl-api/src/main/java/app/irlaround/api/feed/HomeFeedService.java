package app.irlaround.api.feed;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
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
import app.irlaround.api.media.RealPhotos;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.CollectionRef;
import app.irlaround.api.model.Dtos.HomeFeed;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.search.EventQueryService;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.spi.Spi.HomeSectionProvider.Positioned;
import app.irlaround.api.spi.Spi.HomeSectionProvider.Rotation;
import app.irlaround.api.venues.VenueCardsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * GET /v1/cities/{slug}/home. Candidates are bounded (at most 300 events, one indexed query), scored by {@link Ranker} in Java and cut into
 * the documented sections, then merged with the sections other modules provide through {@link Spi.HomeSectionProvider}.
 * {@link SectionPicker} shows each event and venue once, items with a real photo first, and rotates the choice with the variant and the
 * 4-hour slot of the city's day; only what is shown is loaded. Anonymous viewers get a full feed from places, venues and suggestions even
 * when the city has no events.
 */
@Component
public class HomeFeedService {
    private static final Logger log = LoggerFactory.getLogger(HomeFeedService.class);
    static final int VARIANTS = 16;
    private static final int HORIZON_DAYS = 60;
    /** Candidates fetched for a section whose query is limited: enough to fill its rotation pool after repeats are removed. */
    private static final int CANDIDATES = 60;
    private static final Duration NEW_FOR = Duration.ofDays(7);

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

    /** Another module's offer and where its sections sit among the drafts. */
    private record Offered(Spi.HomeSectionProvider.Offer offer, int from, int to) { }

    /** @param variant 0..15, or null for the city's default in the current time slot */
    public HomeFeed home(String citySlug, Caller caller, Double lat, Double lng, Integer radiusKm, Integer variant, String lang) {
        Cities.Info city = cities.requireBrowsable(citySlug);
        LatLng near = Geo.optional("lat", lat, lng);
        boolean hi = "hi".equals(lang);
        Instant now = clock.instant();
        ZoneId zone = city.zone();
        long slot = slot(now, zone);
        int shown = variant == null ? defaultVariant(city.slug(), slot) : variant;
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

        List<Positioned> drafts = new ArrayList<>();
        // 1 featured: the curated slots as they are, else the top ranked event, preferring one with a real photo
        List<UUID> featured = featuredIds(city, caller, now);
        if (featured.isEmpty()) featured = topEvent(ranked);
        drafts.add(events(100, "featured", "hero", t(hi, "Featured", "ख़ास चुनिंदा"), null, "/" + slug + "/events", featured, Rotation.NONE));
        // 3 today
        Windows.Window today = Windows.today(now, zone);
        List<UUID> todayIds = ranked.stream().filter(s -> today.contains(s.candidate().startsAt()))
                .sorted(Comparator.comparing((Ranker.Scored s) -> s.candidate().startsAt()).thenComparing(Comparator.comparingDouble(Ranker.Scored::score).reversed()))
                .map(s -> s.candidate().id()).toList();
        drafts.add(events(300, "happening-today", "carousel", t(hi, "Happening today", "आज क्या हो रहा है"), null, "/" + slug + "/events?when=today", todayIds, Rotation.RANKED));
        // 4 friends
        if (caller.signedIn()) {
            List<UUID> friends = ranked.stream().filter(s -> s.candidate().friends() > 0)
                    .sorted(Comparator.comparingInt((Ranker.Scored s) -> s.candidate().friends()).reversed().thenComparing(Comparator.comparingDouble(Ranker.Scored::score).reversed()))
                    .map(s -> s.candidate().id()).toList();
            drafts.add(events(400, "friends-interested", "carousel", t(hi, "People you follow are into these", "आपके फ़ॉलो किए लोगों की पसंद"), null, null, friends, Rotation.NONE));
        }
        // 5 weekend
        Windows.Window weekend = Windows.weekend(now, zone);
        List<UUID> weekendIds = ranked.stream().filter(s -> weekend.contains(s.candidate().startsAt())).map(s -> s.candidate().id()).toList();
        drafts.add(events(500, "this-weekend", "carousel", t(hi, "This weekend", "इस वीकेंड"), null, "/" + slug + "/events?when=weekend", weekendIds, Rotation.EVENTS));
        drafts.add(events(550, "new-this-week", "carousel", t(hi, "New this week", "इस हफ़्ते नया"), null, "/" + slug + "/events", newEventIds(city, caller, now), Rotation.RANKED));
        // 6 popular near you
        int radius = radiusKm == null ? 25 : Math.max(1, Math.min(200, radiusKm));
        Predicate<Ranker.Scored> within = s -> near == null || (s.candidate().lat() != null && s.candidate().lng() != null
                && Geo.haversineKm(near.lat(), near.lng(), s.candidate().lat(), s.candidate().lng()) <= radius);
        List<UUID> popular = ranked.stream().filter(within).filter(s -> s.popularity() > 0)
                .sorted(Comparator.comparingDouble(Ranker.Scored::popularity).reversed().thenComparing(Comparator.comparingDouble(Ranker.Scored::score).reversed()))
                .map(s -> s.candidate().id()).toList();
        drafts.add(events(600, "popular-near-you", "carousel", near != null ? t(hi, "Popular near you", "आपके पास मशहूर") : t(hi, "Popular in " + city.name(), city.name() + " में मशहूर"),
                null, "/" + slug + "/events?sort=popular", popular, Rotation.EVENTS));
        // 7 trending
        drafts.add(events(700, "trending", "carousel", t(hi, "Trending now", "अभी ट्रेंड में"), null, "/" + slug + "/events?sort=popular", trending(candidates, now), Rotation.RANKED));
        // 8 by interest
        int position = 800;
        for (String[] interest : data.interests(caller.id(), lang, 2)) {
            List<UUID> ids = ranked.stream().filter(s -> s.candidate().categoryId().equals(interest[1])
                            || (s.candidate().extraCategoryIds() != null && s.candidate().extraCategoryIds().contains(interest[1])))
                    .map(s -> s.candidate().id()).toList();
            drafts.add(events(position++, "interest-" + interest[0], "carousel", interest[2],
                    t(hi, "Because you like " + interest[2], "क्योंकि आपको " + interest[2] + " पसंद है"), "/" + slug + "/events?category=" + interest[1], ids, Rotation.EVENTS));
        }
        // suggestions fill a sparse city
        Map<SectionPicker.Ref, SectionPicker.Ref> ideaPlaces = Map.of();
        if (sparse) {
            List<UUID> ideas = suggestionIds(city, caller);
            ideaPlaces = placesOfIdeas(ideas);
            drafts.add(events(250, "curated-suggestions", "carousel", t(hi, "Ideas for you", "आपके लिए आइडिया"), null, null, ideas, Rotation.EVENTS));
        }

        add(drafts, 200, categories(hi), Rotation.NONE);
        add(drafts, 850, newPlaces(city, now, hi), Rotation.RANKED);
        add(drafts, 900, collections(city, hi), Rotation.NONE);
        add(drafts, 1000, communities(city, caller, profile, hi), Rotation.EVENTS);
        add(drafts, 1100, plans(city, caller, hi), Rotation.NONE);
        add(drafts, 1200, venues(city, caller, near, radius, upcoming, p, hi), Rotation.PLACES);
        int own = drafts.size();
        List<Offered> offered = offers(city, caller, near, drafts);

        List<List<Object>> chosen = SectionPicker.pick(drafts, seed(slug, slot, shown), realPhoto(drafts), ideaPlaces::get);
        List<Positioned> sections = load(drafts.subList(0, own), chosen.subList(0, own), caller, near, lang, reasons);
        offered.forEach(o -> sections.addAll(loadOffered(o, drafts, chosen)));
        List<HomeSection> ordered = sections.stream().sorted(Comparator.comparingInt(Positioned::position))
                .map(Positioned::section).filter(s -> s.items() != null && !s.items().isEmpty()).toList();
        return new HomeFeed(city.dto(lang), now, ordered, sparse, shown);
    }

    /** Six slots of four hours a day, in the city's time zone. */
    static long slot(Instant now, ZoneId zone) {
        LocalDateTime local = LocalDateTime.ofInstant(now, zone);
        return local.toLocalDate().toEpochDay() * 6 + local.getHour() / 4;
    }

    /** What clients that send no variant see: it changes with every slot, so they see the feed rotate too. */
    static int defaultVariant(String city, long slot) {
        return (int) Math.floorMod(city.hashCode() + slot, (long) VARIANTS);
    }

    static long seed(String city, long slot, int variant) {
        return SectionPicker.mix(SectionPicker.mix(city.hashCode()) + slot * VARIANTS + variant);
    }

    private static Positioned events(int position, String id, String layout, String title, String subtitle, String seeAll, List<UUID> ids, Rotation rotation) {
        List<SectionPicker.Ref> refs = ids.stream().map(SectionPicker.Ref::event).toList();
        return new Positioned(position, new HomeSection(id, "events", layout, title, subtitle, seeAll, refs), rotation);
    }

    private static void add(List<Positioned> drafts, int position, HomeSection section, Rotation rotation) {
        if (section != null && section.items() != null && !section.items().isEmpty()) drafts.add(new Positioned(position, section, rotation));
    }

    private static Positioned withItems(Positioned draft, List<?> items) {
        HomeSection s = draft.section();
        return new Positioned(draft.position(), new HomeSection(s.id(), s.kind(), s.layout(), s.title(), s.subtitle(), s.seeAll(), items), draft.rotation());
    }

    private static String t(boolean hi, String en, String hindi) {
        return hi ? hindi : en;
    }

    /** Whether a candidate shows a real photo: its row's picture for events, venues and communities (one query per kind), else its cover. */
    private Predicate<Object> realPhoto(List<Positioned> drafts) {
        Map<SectionPicker.Ref.Kind, Set<UUID>> ids = new HashMap<>();
        drafts.forEach(d -> d.section().items().stream().map(SectionPicker::ref).filter(Objects::nonNull)
                .forEach(r -> ids.computeIfAbsent(r.kind(), k -> new LinkedHashSet<>()).add(r.id())));
        Set<SectionPicker.Ref> photographed = new HashSet<>();
        ids.forEach((kind, wanted) -> {
            String sql = switch (kind) {
                case EVENT -> "SELECT e.id FROM irl.events e WHERE e.id IN (:ids) AND " + RealPhotos.event("e");
                case VENUE -> "SELECT v.id FROM irl.venues v WHERE v.id IN (:ids) AND " + RealPhotos.venue("v");
                case COMMUNITY -> "SELECT c.id FROM irl.communities c WHERE c.id IN (:ids) AND " + RealPhotos.ownCover("c");
            };
            db.column(sql, Db.p("ids", wanted), UUID.class).forEach(id -> photographed.add(new SectionPicker.Ref(kind, id)));
        });
        return item -> {
            SectionPicker.Ref ref = SectionPicker.ref(item);
            if (ref != null) return photographed.contains(ref);
            ImageRef cover = item instanceof CollectionRef c ? c.cover() : item instanceof PlanSummary p ? p.cover() : null;
            return cover != null && !cover.representative();
        };
    }

    /** Loads the chosen events, venues and communities of the feed's own sections, each kind in one batch. */
    private List<Positioned> load(List<Positioned> drafts, List<List<Object>> chosen, Caller caller, LatLng near, String lang, Map<UUID, List<String>> reasons) {
        Map<SectionPicker.Ref.Kind, Set<UUID>> wanted = new HashMap<>();
        chosen.forEach(items -> items.forEach(item -> {
            if (item instanceof SectionPicker.Ref r) wanted.computeIfAbsent(r.kind(), k -> new LinkedHashSet<>()).add(r.id());
        }));
        Map<SectionPicker.Ref, Object> loaded = new HashMap<>();
        cards.load(wanted.getOrDefault(SectionPicker.Ref.Kind.EVENT, Set.of()), caller, near, lang).forEach(c -> loaded.put(SectionPicker.Ref.event(c.id()),
                reasons.containsKey(c.id()) ? EventQueryService.withReasons(c, reasons.get(c.id())) : c));
        venueCards.load(wanted.getOrDefault(SectionPicker.Ref.Kind.VENUE, Set.of()), near, caller).forEach(v -> loaded.put(SectionPicker.Ref.venue(v.id()), v));
        Spi.CommunityCards communities = communityCards.getIfAvailable();
        if (communities != null && wanted.containsKey(SectionPicker.Ref.Kind.COMMUNITY))
            communities.load(wanted.get(SectionPicker.Ref.Kind.COMMUNITY), caller.id()).forEach(c -> loaded.put(SectionPicker.Ref.community(c.id()), c));

        List<Positioned> out = new ArrayList<>();
        for (int i = 0; i < drafts.size(); i++) {
            List<Object> items = chosen.get(i).stream().map(item -> item instanceof SectionPicker.Ref r ? loaded.get(r) : item).filter(Objects::nonNull).toList();
            if (!items.isEmpty()) out.add(withItems(drafts.get(i), items));
        }
        return out;
    }

    // ------------------------------------------------------------------ event sections

    private List<UUID> featuredIds(Cities.Info city, Caller caller, Instant now) {
        MapSqlParameterSource p = EventAccess.bind(Db.p("city", city.id()), caller);
        Db.add(p, "now", now);
        return db.column("SELECT fs.event_id FROM irl.featured_slots fs JOIN irl.events e ON e.id = fs.event_id WHERE fs.city_id = :city AND fs.starts_at <= :now AND fs.ends_at > :now AND "
                + EventAccess.listed("e", caller) + " AND e.starts_at IS NOT NULL AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now "
                + "ORDER BY fs.position, fs.created_at, fs.id LIMIT " + SectionPicker.MAX_HERO, p, UUID.class);
    }

    /** The strongest upcoming event with a real photo, else the strongest one. */
    private List<UUID> topEvent(List<Ranker.Scored> ranked) {
        List<UUID> ids = ranked.stream().filter(s -> s.candidate().startsAt() != null).map(s -> s.candidate().id()).toList();
        if (ids.isEmpty()) return ids;
        Set<UUID> photographed = new HashSet<>(db.column("SELECT e.id FROM irl.events e WHERE e.id IN (:ids) AND " + RealPhotos.event("e"), Db.p("ids", ids), UUID.class));
        return List.of(ids.stream().filter(photographed::contains).findFirst().orElse(ids.get(0)));
    }

    /** Events published in the last seven days that have not ended, real photos then newest first. */
    private List<UUID> newEventIds(Cities.Info city, Caller caller, Instant now) {
        MapSqlParameterSource p = EventAccess.bind(Db.p("city", city.id(), "since", now.minus(NEW_FOR), "now", now), caller);
        return db.column("SELECT e.id FROM irl.events e WHERE e.city_id = :city AND " + EventAccess.listed("e", caller) + " AND e.confidence <> 'suggestion' "
                + "AND e.published_at >= :since AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= :now ORDER BY " + RealPhotos.event("e")
                + " DESC, e.published_at DESC, e.id LIMIT " + CANDIDATES, p, UUID.class);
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
                        + " ORDER BY " + RealPhotos.event("e") + " DESC, (e.save_count + e.interested_count + e.going_count) DESC, e.created_at DESC, e.id LIMIT " + CANDIDATES,
                EventAccess.bind(Db.p("city", city.id()), caller), UUID.class);
    }

    /** An undated suggestion is the place itself, so showing it also counts as showing its venue. */
    private Map<SectionPicker.Ref, SectionPicker.Ref> placesOfIdeas(List<UUID> ideas) {
        Map<SectionPicker.Ref, SectionPicker.Ref> places = new HashMap<>();
        if (ideas.isEmpty()) return places;
        db.list("SELECT id, venue_id FROM irl.events WHERE id IN (:ids) AND starts_at IS NULL AND venue_id IS NOT NULL", Db.p("ids", ideas),
                        (rs, i) -> Map.entry(Db.uuid(rs, "id"), Db.uuid(rs, "venue_id")))
                .forEach(e -> places.put(SectionPicker.Ref.event(e.getKey()), SectionPicker.Ref.venue(e.getValue())));
        return places;
    }

    // ------------------------------------------------------------------ other sections

    private HomeSection categories(boolean hi) {
        List<CategoryChip> chips = db.list("SELECT id, name_en, name_hi, color, icon FROM irl.categories ORDER BY sort_order, id", Db.p(),
                (rs, i) -> new CategoryChip(rs.getString("id"), rs.getString(hi ? "name_hi" : "name_en"), rs.getString("color"), rs.getString("icon")));
        return new HomeSection("categories", "categories", "chips", t(hi, "Browse by category", "अपनी पसंद चुनिए"), null, null, chips);
    }

    /** Places people or staff added in the last seven days. Bulk imports (OpenStreetMap, curated files) are not "new" places. */
    private HomeSection newPlaces(Cities.Info city, Instant now, boolean hi) {
        List<SectionPicker.Ref> refs = db.column("SELECT v.id FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active' AND v.source IN ('user', 'admin', 'demo') "
                        + "AND v.created_at >= :since ORDER BY " + RealPhotos.venue("v") + " DESC, v.created_at DESC, v.id LIMIT " + CANDIDATES,
                        Db.p("city", city.id(), "since", now.minus(NEW_FOR)), UUID.class)
                .stream().map(SectionPicker.Ref::venue).toList();
        return new HomeSection("new-places", "venues", "carousel", t(hi, "New places", "नई जगहें"), t(hi, "Added this week", "इस हफ़्ते जोड़ी गईं"),
                "/" + city.slug() + "/venues", refs);
    }

    private HomeSection collections(Cities.Info city, boolean hi) {
        List<CollectionRef> items = db.list("SELECT c.id, c.slug, c.title, c.subtitle, " + Images.columns("m", "cover") + " FROM irl.curated_collections c "
                        + "LEFT JOIN irl.media_assets m ON m.id = coalesce(c.cover_media_id, irl.stock_cover(c.id, 'default')) AND m.status = 'ready' WHERE c.city_id = :city AND c.status = 'published' "
                        + "ORDER BY (m.stock IS FALSE) DESC, c.position, c.created_at, c.id LIMIT " + SectionPicker.MAX_ITEMS, Db.p("city", city.id()),
                (rs, i) -> new CollectionRef(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("title"), rs.getString("subtitle"), images.read(rs, "cover")));
        return new HomeSection("collections", "collections", "carousel", t(hi, "Curated collections", "चुनिंदा संग्रह"), null, null, items);
    }

    private HomeSection communities(Cities.Info city, Caller caller, Ranker.Profile profile, boolean hi) {
        if (communityCards.getIfAvailable() == null) return null;
        Set<String> interestCategories = profile.interestLabels().keySet();
        MapSqlParameterSource p = EventAccess.bind(Db.p("city", city.id(), "cats", interestCategories.isEmpty() ? List.of("-") : new ArrayList<>(interestCategories)), caller);
        List<SectionPicker.Ref> refs = db.column("SELECT c.id FROM irl.communities c WHERE c.city_id = :city AND c.status = 'active' AND c.visibility = 'public' AND c.confidence IN ('confirmed', 'demo') "
                + "AND (c.owner_id IS NULL OR " + app.irlaround.api.users.Users.notBlocked("c.owner_id", caller.id()) + ") "
                + "ORDER BY " + RealPhotos.ownCover("c") + " DESC, (c.category_id IN (:cats)) DESC, c.member_count DESC, c.id LIMIT " + Rotation.EVENTS.pool(), p, UUID.class)
                .stream().map(SectionPicker.Ref::community).toList();
        return new HomeSection("communities", "communities", "carousel", t(hi, "Communities to join", "जुड़ने लायक समुदाय"), null, "/" + city.slug() + "/communities", refs);
    }

    private HomeSection plans(Cities.Info city, Caller caller, boolean hi) {
        Spi.PlanCards provider = planCards.getIfAvailable();
        if (provider == null || !caller.signedIn()) return null;
        List<UUID> ids = db.column("SELECT p.id FROM irl.squad_plans p WHERE p.city_id = :city AND p.status = 'voting' AND (p.creator_id = :viewer OR (EXISTS (SELECT 1 FROM irl.follows f "
                        + "WHERE f.follower_id = :viewer AND f.followee_id = p.creator_id AND f.status = 'accepted') AND " + app.irlaround.api.users.Users.followsBack("p.creator_id", ":viewer")
                        + " AND " + app.irlaround.api.users.Users.notBlocked("p.creator_id", caller.id())
                        + ")) ORDER BY p.created_at DESC, p.id LIMIT " + SectionPicker.MAX_ITEMS, EventAccess.bind(Db.p("city", city.id()), caller), UUID.class);
        if (ids.isEmpty()) return null;
        return new HomeSection("spontaneous-plans", "plans", "carousel", t(hi, "Spontaneous plans", "अचानक बने प्लान"), null, null, provider.load(ids, caller.id()));
    }

    /** Recommended venues by upcoming events, popularity and proximity; works with zero events (places only). */
    private HomeSection venues(Cities.Info city, Caller caller, LatLng near, int radiusKm, String upcomingWhere, MapSqlParameterSource eventParams, boolean hi) {
        Map<UUID, Integer> upcoming = new LinkedHashMap<>();
        db.list("SELECT e.venue_id, count(*) AS n FROM irl.events e WHERE " + upcomingWhere + " AND e.venue_id IS NOT NULL GROUP BY e.venue_id ORDER BY n DESC LIMIT 20", eventParams,
                (rs, i) -> Map.entry(Db.uuid(rs, "venue_id"), rs.getInt("n"))).forEach(e -> upcoming.put(e.getKey(), e.getValue()));
        Set<UUID> pool = new LinkedHashSet<>(upcoming.keySet());
        pool.addAll(db.column("SELECT v.id FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active' ORDER BY v.popularity DESC, v.id DESC LIMIT " + CANDIDATES * 2,
                Db.p("city", city.id()), UUID.class));
        pool.addAll(db.column("SELECT v.id FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active' AND " + RealPhotos.venueInCity("v")
                + " ORDER BY v.popularity DESC, v.id DESC LIMIT " + CANDIDATES, Db.p("city", city.id()), UUID.class));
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
        List<SectionPicker.Ref> refs = venues.stream().sorted(Comparator.comparingDouble((V v) -> -(0.5 * Math.min(1, upcoming.getOrDefault(v.id(), 0) / 3d) + 0.3 * v.popularity() + 0.2 * Ranker.proximity(v.km())))
                .thenComparing(V::id)).map(v -> SectionPicker.Ref.venue(v.id())).toList();
        return new HomeSection("venues", "venues", "carousel", t(hi, "Places to check out", "घूमने-जाने की जगहें"), null, "/" + city.slug() + "/venues", refs);
    }

    /** Offers from other modules, appended to the drafts; a provider that fails is skipped so the feed still renders. */
    private List<Offered> offers(Cities.Info city, Caller caller, LatLng near, List<Positioned> drafts) {
        List<Offered> out = new ArrayList<>();
        providers.orderedStream().forEach(provider -> {
            try {
                Spi.HomeSectionProvider.Offer offer = provider.offer(city.id(), city.slug(), caller.id(), near);
                if (offer == null || offer.sections() == null) return;
                int from = drafts.size();
                offer.sections().stream().filter(s -> s != null && s.section() != null && s.section().items() != null && !s.section().items().isEmpty())
                        .forEach(drafts::add);
                out.add(new Offered(offer, from, drafts.size()));
            } catch (RuntimeException e) {
                log.warn("A home section provider failed: {}", e.getClass().getSimpleName());
            }
        });
        return out;
    }

    private List<Positioned> loadOffered(Offered offered, List<Positioned> drafts, List<List<Object>> chosen) {
        List<Positioned> sections = new ArrayList<>();
        for (int i = offered.from(); i < offered.to(); i++)
            if (!chosen.get(i).isEmpty()) sections.add(withItems(drafts.get(i), chosen.get(i)));
        if (sections.isEmpty()) return sections;
        try {
            List<Positioned> loaded = offered.offer().load().apply(sections);
            return loaded == null ? List.of() : loaded.stream().filter(s -> s != null && s.section() != null && s.section().items() != null).toList();
        } catch (RuntimeException e) {
            log.warn("A home section provider failed: {}", e.getClass().getSimpleName());
            return List.of();
        }
    }
}
