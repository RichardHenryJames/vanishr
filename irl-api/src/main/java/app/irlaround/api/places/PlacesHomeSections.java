package app.irlaround.api.places;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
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
 * Fills a city's home feed with places from day one (before any organizer lists an event) and with the social "I'm going" sections.
 * Positions leave room around the feed's own (100, 200, 300 ...): 150, 350, 450, 650 and 750 with the extra near-you sections right
 * after 750. Each section is at most 12 places, omitted when empty, and every query starts from an index.
 */
@Component
public class PlacesHomeSections implements Spi.HomeSectionProvider {
    static final int LIMIT = 12;
    static final double NEAR_RADIUS_KM = 8;
    static final int MIN_NEAR = 4;
    private static final int PER_TYPE_IN_POPULAR = 3;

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

    private record Spec(int position, String id, List<UUID> ids, LocalDate from, LocalDate to, boolean plans, boolean nearYou) {
        Spec(int position, String id, List<UUID> ids, LocalDate from, LocalDate to, boolean plans) {
            this(position, id, ids, from, to, plans, false);
        }
    }

    private record Picked(List<UUID> ids, boolean byDistance) { }

    @Override
    public List<Positioned> sections(UUID cityId, String citySlug, UUID viewer, LatLng near) {
        ZoneId zone = db.one("SELECT timezone FROM irl.cities WHERE id = :c", Db.p("c", cityId), (rs, i) -> ZoneId.of(rs.getString("timezone"))).orElse(null);
        if (zone == null) return List.of();
        LocalDate today = LocalDate.now(clock.withZone(zone));
        LocalDate weekStart = today.getDayOfWeek() == DayOfWeek.SATURDAY || today.getDayOfWeek() == DayOfWeek.SUNDAY ? today
                : today.plusDays(Math.floorMod(DayOfWeek.FRIDAY.getValue() - today.getDayOfWeek().getValue(), 7));
        LocalDate weekEnd = weekStart.plusDays(Math.floorMod(DayOfWeek.SUNDAY.getValue() - weekStart.getDayOfWeek().getValue(), 7));
        LocalDate weekAhead = today.plusDays(6);

        List<Spec> specs = new ArrayList<>();
        specs.add(new Spec(150, "friends-going-out", viewer == null ? List.of() : friendsGoing(cityId, viewer, today, weekAhead), today, weekAhead, false));
        specs.add(new Spec(350, "going-this-weekend", goingBetween(cityId, weekStart, weekEnd), weekStart, weekEnd, false));
        specs.add(new Spec(450, "your-plans-out", List.of(), today, weekAhead, true));
        specs.add(new Spec(650, "popular-hangouts", popular(cityId), today, weekAhead, false));
        specs.add(nearby(750, "cafes-near-you", ofTypes(cityId, near, List.of("cafe")), today, weekAhead));
        specs.add(nearby(751, "restaurants-near-you", ofTypes(cityId, near, List.of("restaurant")), today, weekAhead));
        specs.add(nearby(752, "parks-and-outdoors", ofTypes(cityId, near, List.of("park", "garden", "lake", "beach", "viewpoint", "trail")), today, weekAhead));
        specs.add(nearby(753, "nightlife-spots", ofTypes(cityId, near, List.of("bar", "pub", "brewery", "nightclub")), today, weekAhead));

        List<GoingService.VenueDate> mine = viewer == null ? List.of() : myPlans(cityId, viewer, today);
        Set<UUID> all = new LinkedHashSet<>();
        specs.forEach(s -> all.addAll(s.ids()));
        mine.forEach(m -> all.add(m.venueId()));
        if (all.isEmpty()) return List.of();

        Map<UUID, VenueSummary> venues = cards.summaries(all, near);
        List<UUID> weekIds = withoutWeekend(specs);
        Map<UUID, Agg> week = stats.aggregate(weekIds, today, weekAhead, viewer);
        Map<UUID, Agg> weekend = stats.aggregate(specs.get(1).ids(), weekStart, weekEnd, viewer);
        Map<UUID, HangoutGoing> weekCards = stats.cards(weekIds, week, null);
        Map<UUID, HangoutGoing> weekendCards = stats.cards(specs.get(1).ids(), weekend, null);
        Map<UUID, LocalDate> myWeek = stats.viewerDates(weekIds, today, weekAhead, viewer);
        Map<UUID, LocalDate> myWeekend = stats.viewerDates(specs.get(1).ids(), weekStart, weekEnd, viewer);

        String lang = Viewer.lang();
        List<Positioned> out = new ArrayList<>();
        for (Spec spec : specs) {
            if (spec.plans()) {
                List<GoingPlan> plans = plans(mine, venues, viewer);
                if (!plans.isEmpty()) out.add(section(spec, "going", lang, citySlug, plans));
                continue;
            }
            boolean weekendSection = spec.id().equals("going-this-weekend");
            Map<UUID, HangoutGoing> source = weekendSection ? weekendCards : weekCards;
            Map<UUID, LocalDate> own = weekendSection ? myWeekend : myWeek;
            List<HangoutCard> items = new ArrayList<>();
            for (UUID id : spec.ids()) {
                VenueSummary venue = venues.get(id);
                if (venue != null) items.add(HangoutCard.of(venue, source.get(id), own.get(id)));
            }
            if (!items.isEmpty()) out.add(section(spec, "hangouts", lang, citySlug, items));
        }
        return out;
    }

    private static Spec nearby(int position, String id, Picked picked, LocalDate from, LocalDate to) {
        return new Spec(position, id, picked.ids(), from, to, false, picked.byDistance());
    }

    /** Every place whose card counts people over the next week; the weekend section counts its own range. */
    private static List<UUID> withoutWeekend(List<Spec> specs) {
        Set<UUID> ids = new LinkedHashSet<>();
        for (Spec spec : specs) if (!spec.id().equals("going-this-weekend")) ids.addAll(spec.ids());
        return new ArrayList<>(ids);
    }

    private Positioned section(Spec spec, String kind, String lang, String citySlug, List<?> items) {
        String[] text = SectionText.of(spec.id(), lang, spec.nearYou());
        return new Positioned(spec.position(), new HomeSection(spec.id(), kind, "carousel", text[0], text[1], seeAll(spec.id(), citySlug), items));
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

    /** Most people going on any day of the range (each person once). */
    private List<UUID> goingBetween(UUID city, LocalDate from, LocalDate to) {
        return db.list("SELECT vv.venue_id FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id AND v.city_id = :city AND v.status = 'active' "
                        + "JOIN irl.users gu ON gu.id = vv.user_id AND gu.status = 'active' WHERE vv.visit_date BETWEEN :from AND :to "
                        + "GROUP BY vv.venue_id ORDER BY count(DISTINCT vv.user_id) DESC, max(v.popularity) DESC, vv.venue_id LIMIT " + LIMIT,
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

    /** Best places overall, at most three of any one type so the carousel is not all malls. */
    private List<UUID> popular(UUID city) {
        MapSqlParameterSource params = Db.p("city", city);
        List<Map.Entry<UUID, String>> top = db.list("SELECT id, venue_type FROM irl.venues WHERE city_id = :city AND status = 'active' ORDER BY popularity DESC, id LIMIT 60",
                params, (rs, i) -> Map.entry(Db.uuid(rs, "id"), rs.getString("venue_type")));
        Map<String, Integer> perType = new LinkedHashMap<>();
        List<UUID> out = new ArrayList<>();
        for (var entry : top) {
            if (perType.merge(entry.getValue(), 1, Integer::sum) > PER_TYPE_IN_POPULAR) continue;
            out.add(entry.getKey());
            if (out.size() == LIMIT) break;
        }
        return out;
    }

    /** Nearest places of the types when coordinates were sent and enough are close by, otherwise the most popular ones in the city. */
    private Picked ofTypes(UUID city, LatLng near, List<String> types) {
        MapSqlParameterSource params = Db.p("city", city, "types", types);
        if (near != null) {
            params.addValue("lat", near.lat()).addValue("lng", near.lng()).addValue("radiusM", NEAR_RADIUS_KM * 1000);
            List<UUID> close = db.list("SELECT id FROM irl.venues WHERE city_id = :city AND status = 'active' AND venue_type IN (:types) AND ST_DWithin(location, " + Geo.POINT
                    + ", :radiusM) ORDER BY ST_Distance(location, " + Geo.POINT + "), id LIMIT " + LIMIT, params, (rs, i) -> Db.uuid(rs, "id"));
            if (close.size() >= MIN_NEAR) return new Picked(close, true);
        }
        return new Picked(db.list("SELECT id FROM irl.venues WHERE city_id = :city AND status = 'active' AND venue_type IN (:types) ORDER BY popularity DESC, id LIMIT " + LIMIT,
                params, (rs, i) -> Db.uuid(rs, "id")), false);
    }
}
