package app.irlaround.api.places;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.media.RealPhotos;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.HomeSection;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.places.GoingStats.Agg;
import app.irlaround.api.places.PlacesDtos.GoingEntry;
import app.irlaround.api.places.PlacesDtos.GoingPlan;
import app.irlaround.api.places.PlacesDtos.HangoutCard;
import app.irlaround.api.places.PlacesDtos.HangoutGoing;
import app.irlaround.api.spi.Spi;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * Fills a city's home feed with places from day one (before any organizer lists an event), with time-of-day "moment" sections read from
 * irl.feed_moments, and with the social "I'm going" sections. Positions leave room around the feed's own (100, 200, 300 ...): 150, 220
 * (moments), 350, 450, 650 and 750 with the extra near-you sections right after 750. Candidates come as ids (up to 60 per section, best
 * first, plus places with a real photo so the feed can prefer them); only the places the feed chooses are loaded. Sections are omitted
 * when empty and every query starts from an index.
 */
@Component
public class PlacesHomeSections implements Spi.HomeSectionProvider {
    static final int LIMIT = 12;
    static final double NEAR_RADIUS_KM = 8;
    static final int MIN_NEAR = 4;
    private static final int CANDIDATES = 60;
    private static final int PER_TYPE_IN_POPULAR = 3;
    /** GET /v1/hangouts accepts at most this many types, so "see all" links carry no more. */
    private static final int MAX_LINK_TYPES = 10;

    private final Db db;
    private final Clock clock;
    private final PlaceCards cards;
    private final GoingStats stats;
    private final GoingService going;

    public PlacesHomeSections(Db db, Clock clock, PlaceCards cards, GoingStats stats, GoingService going) {
        this.db = db;
        this.clock = clock;
        this.cards = cards;
        this.stats = stats;
        this.going = going;
    }

    /** A candidate place, not loaded yet. */
    record Place(UUID shownVenueId) implements Spi.VenueItem { }

    /** One of the viewer's own entries, not loaded yet. */
    record Entry(UUID shownVenueId, LocalDate date) implements Spi.VenueItem { }

    private record Picked(List<UUID> ids, boolean byDistance) { }

    private record Moment(String code, int startHour, int endHour, List<String> types, String title, String subtitle, int position) { }

    private record Days(LocalDate today, LocalDate weekStart, LocalDate weekEnd) { }

    @Override
    public List<Positioned> sections(UUID cityId, String citySlug, UUID viewer, LatLng near) {
        Offer offer = offer(cityId, citySlug, viewer, near);
        return offer.load().apply(offer.sections().stream().map(p -> p.section().items().size() <= LIMIT ? p
                : new Positioned(p.position(), withItems(p.section(), p.section().items().subList(0, LIMIT)), p.rotation())).toList());
    }

    @Override
    public Offer offer(UUID cityId, String citySlug, UUID viewer, LatLng near) {
        ZoneId zone = db.one("SELECT timezone FROM irl.cities WHERE id = :c", Db.p("c", cityId), (rs, i) -> ZoneId.of(rs.getString("timezone"))).orElse(null);
        if (zone == null) return new Offer(List.of(), chosen -> chosen);
        LocalDate today = LocalDate.now(clock.withZone(zone));
        LocalDate weekStart = today.getDayOfWeek() == DayOfWeek.SATURDAY || today.getDayOfWeek() == DayOfWeek.SUNDAY ? today
                : today.plusDays(Math.floorMod(DayOfWeek.FRIDAY.getValue() - today.getDayOfWeek().getValue(), 7));
        Days days = new Days(today, weekStart, weekStart.plusDays(Math.floorMod(DayOfWeek.SUNDAY.getValue() - weekStart.getDayOfWeek().getValue(), 7)));
        String lang = Viewer.lang();

        List<Positioned> drafts = new ArrayList<>();
        if (viewer != null) places(drafts, 150, "friends-going-out", friendsGoing(cityId, viewer, today, today.plusDays(6)), lang, citySlug, false, Rotation.NONE);
        int hour = LocalTime.now(clock.withZone(zone)).getHour();
        for (Moment moment : moments(lang)) {
            if (!active(moment.startHour(), moment.endHour(), hour)) continue;
            Picked picked = ofTypes(cityId, near, moment.types());
            add(drafts, moment.position(), new HomeSection("moment-" + moment.code(), "hangouts", "carousel", moment.title(), moment.subtitle(),
                    "/hangouts?city=" + citySlug + "&type=" + String.join(",", moment.types().subList(0, Math.min(MAX_LINK_TYPES, moment.types().size()))),
                    picked.ids().stream().map(Place::new).toList()), picked.byDistance() ? Rotation.RANKED : Rotation.PLACES);
        }
        places(drafts, 350, "going-this-weekend", goingBetween(cityId, days.weekStart(), days.weekEnd()), lang, citySlug, false, Rotation.RANKED);
        if (viewer != null) {
            List<Entry> mine = myPlans(cityId, viewer, today).stream().map(p -> new Entry(p.venueId(), p.date())).toList();
            add(drafts, 450, section("your-plans-out", "going", lang, citySlug, false, mine), Rotation.NONE);
        }
        places(drafts, 650, "popular-hangouts", popular(cityId), lang, citySlug, false, Rotation.PLACES);
        nearby(drafts, 750, "cafes-near-you", ofTypes(cityId, near, List.of("cafe")), lang, citySlug);
        nearby(drafts, 751, "restaurants-near-you", ofTypes(cityId, near, List.of("restaurant")), lang, citySlug);
        nearby(drafts, 752, "parks-and-outdoors", ofTypes(cityId, near, List.of("park", "garden", "lake", "beach", "viewpoint", "trail")), lang, citySlug);
        nearby(drafts, 753, "nightlife-spots", ofTypes(cityId, near, List.of("bar", "pub", "brewery", "nightclub")), lang, citySlug);
        return new Offer(drafts, chosen -> load(chosen, viewer, near, days));
    }

    /** Hours wrap past midnight when the start is later than the end (a night from 20 to 2). */
    static boolean active(int startHour, int endHour, int hour) {
        return startHour < endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
    }

    private void places(List<Positioned> drafts, int position, String id, List<UUID> ids, String lang, String citySlug, boolean nearYou, Rotation rotation) {
        add(drafts, position, section(id, "hangouts", lang, citySlug, nearYou, ids.stream().map(Place::new).toList()), rotation);
    }

    private void nearby(List<Positioned> drafts, int position, String id, Picked picked, String lang, String citySlug) {
        places(drafts, position, id, picked.ids(), lang, citySlug, picked.byDistance(), picked.byDistance() ? Rotation.RANKED : Rotation.PLACES);
    }

    private static void add(List<Positioned> drafts, int position, HomeSection section, Rotation rotation) {
        if (!section.items().isEmpty()) drafts.add(new Positioned(position, section, rotation));
    }

    private static HomeSection section(String id, String kind, String lang, String citySlug, boolean nearYou, List<?> items) {
        String[] text = SectionText.of(id, lang, nearYou);
        return new HomeSection(id, kind, "carousel", text[0], text[1], seeAll(id, citySlug), items);
    }

    private static HomeSection withItems(HomeSection s, List<?> items) {
        return new HomeSection(s.id(), s.kind(), s.layout(), s.title(), s.subtitle(), s.seeAll(), items);
    }

    /** Turns the chosen placeholders into cards and plans, loading every place once. */
    private List<Positioned> load(List<Positioned> chosen, UUID viewer, LatLng near, Days days) {
        Set<UUID> all = new LinkedHashSet<>();
        Set<UUID> week = new LinkedHashSet<>();
        Set<UUID> weekend = new LinkedHashSet<>();
        List<GoingService.VenueDate> mine = new ArrayList<>();
        for (Positioned p : chosen) {
            for (Object item : p.section().items()) {
                if (item instanceof Entry entry) mine.add(new GoingService.VenueDate(entry.shownVenueId(), entry.date()));
                else if (item instanceof Place place) (p.section().id().equals("going-this-weekend") ? weekend : week).add(place.shownVenueId());
            }
        }
        all.addAll(week);
        all.addAll(weekend);
        mine.forEach(m -> all.add(m.venueId()));
        if (all.isEmpty()) return List.of();

        LocalDate today = days.today();
        LocalDate weekAhead = today.plusDays(6);
        Map<UUID, VenueSummary> venues = cards.summaries(all, near);
        Map<UUID, Agg> weekTotals = stats.aggregate(week, today, weekAhead, viewer);
        Map<UUID, Agg> weekendTotals = stats.aggregate(weekend, days.weekStart(), days.weekEnd(), viewer);
        Map<UUID, HangoutGoing> weekCards = stats.cards(week, weekTotals, null);
        Map<UUID, HangoutGoing> weekendCards = stats.cards(weekend, weekendTotals, null);
        Map<UUID, LocalDate> myWeek = stats.viewerDates(week, today, weekAhead, viewer);
        Map<UUID, LocalDate> myWeekend = stats.viewerDates(weekend, days.weekStart(), days.weekEnd(), viewer);

        List<Positioned> out = new ArrayList<>();
        for (Positioned p : chosen) {
            HomeSection s = p.section();
            boolean weekendSection = s.id().equals("going-this-weekend");
            Map<UUID, HangoutGoing> source = weekendSection ? weekendCards : weekCards;
            Map<UUID, LocalDate> own = weekendSection ? myWeekend : myWeek;
            List<?> items = s.kind().equals("going") ? plans(mine, venues, viewer)
                    : s.items().stream().map(Place.class::cast).filter(place -> venues.containsKey(place.shownVenueId()))
                    .map(place -> HangoutCard.of(venues.get(place.shownVenueId()), source.get(place.shownVenueId()), own.get(place.shownVenueId()))).toList();
            if (!items.isEmpty()) out.add(new Positioned(p.position(), withItems(s, items), p.rotation()));
        }
        return out;
    }

    private static String seeAll(String id, String city) {
        String base = "/hangouts?city=" + city;
        return switch (id) {
            case "going-this-weekend", "friends-going-out" -> base + "&sort=going";
            case "your-plans-out" -> "/me/going";
            case "cafes-near-you" -> base + "&type=cafe";
            case "restaurants-near-you" -> base + "&type=restaurant";
            case "parks-and-outdoors" -> base + "&type=park,garden,lake,beach,viewpoint,trail";
            case "nightlife-spots" -> base + "&type=bar,pub,brewery,nightclub";
            default -> base;
        };
    }

    // ------------------------------------------------------------------ queries

    /** The enabled time-of-day sections, with their titles in the request language (English when missing). */
    private List<Moment> moments(String lang) {
        return db.list("SELECT code, start_hour, end_hour, venue_types, coalesce(titles ->> :lang, titles ->> 'en') AS title, "
                        + "coalesce(subtitles ->> :lang, subtitles ->> 'en') AS subtitle, position FROM irl.feed_moments WHERE enabled ORDER BY position, code",
                Db.p("lang", lang), (rs, i) -> new Moment(rs.getString("code"), rs.getInt("start_hour"), rs.getInt("end_hour"), Db.strings(rs, "venue_types"),
                        rs.getString("title"), rs.getString("subtitle"), rs.getInt("position")));
    }

    /** Most people going on any day of the range (each person once). */
    private List<UUID> goingBetween(UUID city, LocalDate from, LocalDate to) {
        return db.list("SELECT vv.venue_id FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id AND v.city_id = :city AND v.status = 'active' "
                        + "JOIN irl.users gu ON gu.id = vv.user_id AND gu.status = 'active' WHERE vv.visit_date BETWEEN :from AND :to "
                        + "GROUP BY vv.venue_id ORDER BY count(DISTINCT vv.user_id) DESC, max(v.popularity) DESC, vv.venue_id LIMIT " + CANDIDATES,
                Db.p("city", city, "from", from, "to", to), (rs, i) -> Db.uuid(rs, "venue_id"));
    }

    /** Places where people the viewer follows are going in the range, most friends first, then soonest. */
    private List<UUID> friendsGoing(UUID city, UUID viewer, LocalDate from, LocalDate to) {
        return db.list("SELECT vv.venue_id FROM irl.follows f JOIN irl.venue_visits vv ON vv.user_id = f.followee_id JOIN irl.venues v ON v.id = vv.venue_id "
                        + "AND v.city_id = :city AND v.status = 'active'" + GoingSql.OWNER_JOINS + " WHERE f.follower_id = :viewer AND f.status = 'accepted' "
                        + "AND vv.visit_date BETWEEN :from AND :to AND vv.user_id <> :viewer AND " + GoingSql.visibleTo(viewer)
                        + " GROUP BY vv.venue_id ORDER BY count(DISTINCT vv.user_id) DESC, min(vv.visit_date), vv.venue_id LIMIT " + LIMIT,
                Db.p("city", city, "viewer", viewer, "from", from, "to", to), (rs, i) -> Db.uuid(rs, "venue_id"));
    }

    private List<GoingService.VenueDate> myPlans(UUID city, UUID viewer, LocalDate today) {
        return db.list("SELECT vv.venue_id, vv.visit_date FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id AND v.city_id = :city AND v.status = 'active' "
                        + "WHERE vv.user_id = :viewer AND vv.visit_date >= :today ORDER BY vv.visit_date, vv.created_at LIMIT " + LIMIT,
                Db.p("city", city, "viewer", viewer, "today", today),
                (rs, i) -> new GoingService.VenueDate(Db.uuid(rs, "venue_id"), rs.getObject("visit_date", LocalDate.class)));
    }

    private List<GoingPlan> plans(List<GoingService.VenueDate> mine, Map<UUID, VenueSummary> venues, UUID viewer) {
        if (mine.isEmpty()) return List.of();
        Map<String, Friends> overlap = going.overlaps(mine, viewer);
        Map<String, GoingEntry> entries = new LinkedHashMap<>();
        db.list("SELECT venue_id, visit_date, time_window, visibility, note FROM irl.venue_visits WHERE user_id = :u AND venue_id IN (:v) AND visit_date >= :d",
                Db.p("u", viewer, "v", mine.stream().map(GoingService.VenueDate::venueId).distinct().toList(),
                        "d", mine.stream().map(GoingService.VenueDate::date).min(LocalDate::compareTo).orElseThrow()),
                (rs, i) -> Map.entry(GoingService.VenueDate.key(Db.uuid(rs, "venue_id"), rs.getObject("visit_date", LocalDate.class)),
                        new GoingEntry(rs.getObject("visit_date", LocalDate.class).toString(), rs.getString("time_window"), rs.getString("visibility"), rs.getString("note"))))
                .forEach(e -> entries.put(e.getKey(), e.getValue()));
        List<GoingPlan> out = new ArrayList<>();
        for (GoingService.VenueDate pair : mine) {
            VenueSummary venue = venues.get(pair.venueId());
            GoingEntry entry = entries.get(GoingService.VenueDate.key(pair.venueId(), pair.date()));
            if (venue != null && entry != null) out.add(new GoingPlan(venue, entry, overlap.getOrDefault(GoingService.VenueDate.key(pair.venueId(), pair.date()), new Friends(0, List.of()))));
        }
        return out;
    }

    /** Best places overall, at most three of any one type so the carousel is not all malls; places with a real photo come first. */
    private List<UUID> popular(UUID city) {
        MapSqlParameterSource params = Db.p("city", city);
        String columns = "SELECT v.id, v.venue_type FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active'";
        String order = " ORDER BY v.popularity DESC, v.id LIMIT " + CANDIDATES * 4;
        List<Map.Entry<UUID, String>> top = new ArrayList<>(db.list(columns + " AND " + RealPhotos.venueInCity("v") + order, params,
                (rs, i) -> Map.entry(Db.uuid(rs, "id"), rs.getString("venue_type"))));
        top.addAll(db.list(columns + order, params, (rs, i) -> Map.entry(Db.uuid(rs, "id"), rs.getString("venue_type"))));
        Map<String, Integer> perType = new LinkedHashMap<>();
        Set<UUID> seen = new HashSet<>();
        List<UUID> out = new ArrayList<>();
        for (var entry : top) {
            if (!seen.add(entry.getKey()) || perType.merge(entry.getValue(), 1, Integer::sum) > PER_TYPE_IN_POPULAR) continue;
            out.add(entry.getKey());
            if (out.size() == CANDIDATES) break;
        }
        return out;
    }

    /** Nearest places of the types when coordinates were sent and enough are close by, otherwise the most popular ones in the city. */
    private Picked ofTypes(UUID city, LatLng near, List<String> types) {
        MapSqlParameterSource params = Db.p("city", city, "types", types);
        String where = "SELECT v.id FROM irl.venues v WHERE v.city_id = :city AND v.status = 'active' AND v.venue_type IN (:types)";
        if (near != null) {
            params.addValue("lat", near.lat()).addValue("lng", near.lng()).addValue("radiusM", NEAR_RADIUS_KM * 1000);
            String within = where + " AND ST_DWithin(v.location, " + Geo.POINT + ", :radiusM)";
            String order = " ORDER BY ST_Distance(v.location, " + Geo.POINT + "), v.id LIMIT " + CANDIDATES;
            List<UUID> close = photographedFirst(within, order, params);
            if (close.size() >= MIN_NEAR) return new Picked(close, true);
        }
        return new Picked(photographedFirst(where, " ORDER BY v.popularity DESC, v.id LIMIT " + CANDIDATES, params), false);
    }

    /** The first candidates of a query, preceded by the first of them with a real photo, so those are never left out by the limit. */
    private List<UUID> photographedFirst(String where, String order, MapSqlParameterSource params) {
        Set<UUID> ids = new LinkedHashSet<>(db.column(where + " AND " + RealPhotos.venueInCity("v") + order, params, UUID.class));
        ids.addAll(db.column(where + order, params, UUID.class));
        return new ArrayList<>(ids);
    }
}
