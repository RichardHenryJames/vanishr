package app.irlaround.api.venues;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.spi.Spi;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** Loads venue summaries (cover, distance, upcoming event count) for any number of ids in two queries. */
@Component
public class VenueCardsService implements Spi.VenueCards {
    private final Db db;
    private final Images images;

    public VenueCardsService(Db db, Images images) {
        this.db = db;
        this.images = images;
    }

    /** Active venues are public; pending and hidden ones only for staff, the creator and members of a linked organizer. */
    public static String visible(String v, Caller caller) {
        if (!caller.signedIn()) return v + ".status = 'active'";
        if (caller.staff()) return "TRUE";
        return "(" + v + ".status = 'active' OR " + v + ".created_by = :viewer OR EXISTS (SELECT 1 FROM irl.venue_organizers vvo "
                + "JOIN irl.organizer_members vvm ON vvm.organizer_id = vvo.organizer_id WHERE vvo.venue_id = " + v + ".id AND vvm.user_id = :viewer))";
    }

    @Override
    public List<VenueSummary> load(Collection<UUID> ids, LatLng near) {
        return load(ids, near, Caller.ANONYMOUS);
    }

    public List<VenueSummary> load(Collection<UUID> ids, LatLng near, Caller caller) {
        List<UUID> wanted = new ArrayList<>(new LinkedHashSet<>(ids.stream().filter(java.util.Objects::nonNull).toList()));
        if (wanted.isEmpty()) return List.of();
        MapSqlParameterSource params = EventAccess.bind(Db.p("ids", wanted), caller);
        String distance = "NULL::double precision";
        if (near != null) {
            params.addValue("nlat", near.lat()).addValue("nlng", near.lng());
            distance = "ST_Distance(v.location, ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography)";
        }
        Map<UUID, VenueSummary> found = new HashMap<>();
        db.list("SELECT v.id, v.slug, c.slug AS city_slug, v.name, v.locality, v.address, " + Geo.columns("v.location", "loc")
                        + ", v.category_ids, v.kind, v.confidence, v.venue_type, " + distance + " AS dist_m, " + Images.columns("cm", "cover")
                        + " FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id LEFT JOIN irl.media_assets cm ON cm.id = irl.venue_cover(v.cover_media_id, v.id, v.venue_type, v.category_ids) AND cm.status = 'ready' "
                        + "WHERE v.id IN (:ids) AND " + visible("v", caller), params,
                (rs, i) -> {
                    ImageRef cover = images.read(rs, "cover");
                    return new VenueSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("name"), rs.getString("locality"),
                            rs.getString("address"), Geo.read(rs, "loc"), cover, Db.strings(rs, "category_ids"), rs.getString("kind"),
                            Geo.km(Db.nullableDouble(rs, "dist_m")), rs.getString("confidence"), 0, rs.getString("venue_type"),
                            null, 0); // no source credit with a place: the credits page has it
                }).forEach(v -> found.put(v.id(), v));
        if (found.isEmpty()) return List.of();
        Map<UUID, Integer> upcoming = upcomingCounts(found.keySet());
        Map<UUID, Integer> going = goingThisWeek(found.keySet());
        return wanted.stream().map(found::get).filter(java.util.Objects::nonNull)
                .map(v -> new VenueSummary(v.id(), v.slug(), v.citySlug(), v.name(), v.locality(), v.address(), v.location(), v.cover(), v.categoryIds(),
                        v.kind(), v.distanceKm(), v.confidence(), upcoming.getOrDefault(v.id(), 0), v.venueType(), v.attribution(),
                        going.getOrDefault(v.id(), 0)))
                .toList();
    }

    /** People (every visibility) planning to be at each venue from today for seven days, in the venue city's time zone. */
    public Map<UUID, Integer> goingThisWeek(Collection<UUID> venueIds) {
        Map<UUID, Integer> counts = new HashMap<>();
        if (venueIds.isEmpty()) return counts;
        db.list("SELECT vv.venue_id, count(*) AS n FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id JOIN irl.cities c ON c.id = v.city_id "
                        + "WHERE vv.venue_id IN (:ids) AND vv.visit_date >= (now() AT TIME ZONE c.timezone)::date "
                        + "AND vv.visit_date < (now() AT TIME ZONE c.timezone)::date + 7 GROUP BY vv.venue_id",
                Db.p("ids", venueIds), (rs, i) -> Map.entry(Db.uuid(rs, "venue_id"), rs.getInt("n"))).forEach(en -> counts.put(en.getKey(), en.getValue()));
        return counts;
    }

    /** Published public events that have not ended, per venue. */
    public Map<UUID, Integer> upcomingCounts(Collection<UUID> venueIds) {
        Map<UUID, Integer> counts = new HashMap<>();
        if (venueIds.isEmpty()) return counts;
        db.list("SELECT e.venue_id, count(*) AS n FROM irl.events e WHERE e.venue_id IN (:ids) AND e.status = 'published' AND e.visibility = 'public' "
                        + "AND e.starts_at >= now() - interval '30 days' AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= now() GROUP BY e.venue_id",
                Db.p("ids", venueIds), (rs, i) -> Map.entry(Db.uuid(rs, "venue_id"), rs.getInt("n"))).forEach(en -> counts.put(en.getKey(), en.getValue()));
        return counts;
    }
}
