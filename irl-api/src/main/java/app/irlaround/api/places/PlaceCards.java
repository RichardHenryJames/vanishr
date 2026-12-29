package app.irlaround.api.places;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueSummary;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * Loads place cards (the {@code VenueSummary} of the shared contract, including place type, attribution and the number of people
 * going this week) for any number of ids in one query. Hidden and pending places are never returned.
 */
@Component
public class PlaceCards {
    private final Db db;
    private final Images images;
    private final Clock clock;

    public PlaceCards(Db db, Images images, Clock clock) {
        this.db = db;
        this.images = images;
        this.clock = clock;
    }

    /** Summaries by id. {@code near} fills {@code distanceKm}; pass null when the caller sent no coordinates. */
    public Map<UUID, VenueSummary> summaries(Collection<UUID> ids, LatLng near) {
        List<UUID> wanted = new ArrayList<>(new LinkedHashSet<>(ids.stream().filter(Objects::nonNull).toList()));
        Map<UUID, VenueSummary> found = new HashMap<>();
        if (wanted.isEmpty()) return found;
        MapSqlParameterSource params = Db.p("ids", wanted, "now", clock.instant());
        String today = "(CAST(:now AS timestamptz) AT TIME ZONE c.timezone)::date";
        String distance = "NULL::double precision";
        if (near != null) {
            params.addValue("nlat", near.lat()).addValue("nlng", near.lng());
            distance = "ST_Distance(v.location, ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography)";
        }
        db.list("SELECT v.id, v.slug, c.slug AS city_slug, v.name, v.locality, v.address, " + Geo.columns("v.location", "loc")
                        + ", v.category_ids, v.kind, v.confidence, v.venue_type, v.attribution, " + distance + " AS dist_m, " + Images.columns("cm", "cover") + ", "
                        + "(SELECT count(DISTINCT vv.user_id) FROM irl.venue_visits vv JOIN irl.users gu ON gu.id = vv.user_id AND gu.status = 'active' "
                        + "WHERE vv.venue_id = v.id AND vv.visit_date BETWEEN " + today + " AND " + today + " + 6) AS going_week, "
                        + "(SELECT count(*) FROM irl.events e WHERE e.venue_id = v.id AND e.status = 'published' AND e.visibility = 'public' "
                        + "AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= CAST(:now AS timestamptz)) AS upcoming "
                        + "FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id LEFT JOIN irl.media_assets cm ON cm.id = irl.venue_cover(v.cover_media_id, v.id, v.venue_type, v.category_ids) AND cm.status = 'ready' "
                        + "WHERE v.id IN (:ids) AND v.status = 'active'", params,
                (rs, i) -> new VenueSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("name"), rs.getString("locality"),
                        rs.getString("address"), Geo.read(rs, "loc"), images.read(rs, "cover"), Db.strings(rs, "category_ids"), rs.getString("kind"),
                        Geo.km(Db.nullableDouble(rs, "dist_m")), rs.getString("confidence"), rs.getInt("upcoming"), rs.getString("venue_type"),
                        rs.getString("attribution"), rs.getInt("going_week"))).forEach(v -> found.put(v.id(), v));
        return found;
    }

    /** In the order of {@code ids}; unknown or hidden ids are skipped. */
    public List<VenueSummary> ordered(List<UUID> ids, LatLng near) {
        Map<UUID, VenueSummary> found = summaries(ids, near);
        return ids.stream().map(found::get).filter(Objects::nonNull).toList();
    }
}
