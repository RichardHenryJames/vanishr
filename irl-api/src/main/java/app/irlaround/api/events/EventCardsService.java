package app.irlaround.api.events;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.MyEvent;
import app.irlaround.api.model.Dtos.OrganizerSummary;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.model.Dtos.VenueRef;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * Loads event cards for any number of ids in a fixed number of queries (cards, friends, friend summaries), never one per event.
 * Hidden ids (not visible to the viewer) are skipped; the order of the requested ids is kept.
 */
@Primary // the canonical Spi.EventCards, so test doubles from before this module existed never make injection ambiguous
@Component
public class EventCardsService implements Spi.EventCards {
    private static final String CARD_SQL = "SELECT e.id, e.slug, c.slug AS city_slug, e.title, e.starts_at, e.ends_at, e.timezone, "
            + "e.venue_id, v.slug AS venue_slug, v.name AS venue_name, e.location_name, "
            + Geo.columns("coalesce(e.location, v.location)", "loc") + ", %s AS dist_m, "
            + "e.price_min, e.price_max, e.currency, e.is_free, e.interested_count, e.going_count, e.save_count, e.confidence, e.status, "
            + "cat.id AS cat_id, cat.name_en, cat.name_hi, cat.color AS cat_color, cat.icon AS cat_icon, "
            + "o.id AS org_id, o.slug AS org_slug, o.name AS org_name, (o.verification_status = 'verified') AS org_verified, "
            + Images.columns("lm", "logo") + ", " + Images.columns("cm", "cover") + ", %s "
            + "FROM irl.events e JOIN irl.cities c ON c.id = e.city_id JOIN irl.categories cat ON cat.id = e.primary_category_id "
            + "LEFT JOIN irl.venues v ON v.id = e.venue_id LEFT JOIN irl.organizers o ON o.id = e.organizer_id AND o.status = 'active' "
            + "LEFT JOIN irl.media_assets cm ON cm.id = irl.event_cover(e.cover_media_id, e.venue_id, e.id, e.primary_category_id) AND cm.status = 'ready' "
            + "LEFT JOIN irl.media_assets lm ON lm.id = o.logo_media_id AND lm.status = 'ready' %s "
            + "WHERE e.id IN (:ids) AND %s";

    private record Row(UUID id, String slug, String citySlug, String title, Instant startsAt, Instant endsAt, String timezone, VenueRef venue,
                       String locationName, LatLng location, Double distanceKm, BigDecimal priceMin, BigDecimal priceMax, String currency,
                       boolean free, int interested, int going, int saves, String confidence, String status, CategoryChip category,
                       OrganizerSummary organizer, ImageRef cover, boolean saved, String attendance) { }

    private final Db db;
    private final Images images;
    private final Users users;
    private final EventAccess access;

    public EventCardsService(Db db, Images images, Users users, EventAccess access) {
        this.db = db;
        this.images = images;
        this.users = users;
        this.access = access;
    }

    @Override
    public List<EventCard> load(Collection<UUID> ids, UUID viewer, LatLng near) {
        return load(ids, access.caller(viewer), near, Viewer.lang());
    }

    public List<EventCard> load(Collection<UUID> ids, Caller caller, LatLng near, String lang) {
        List<UUID> wanted = new ArrayList<>(new LinkedHashSet<>(ids.stream().filter(java.util.Objects::nonNull).toList()));
        if (wanted.isEmpty()) return List.of();
        MapSqlParameterSource params = EventAccess.bind(Db.p("ids", wanted), caller);
        String distance = "NULL::double precision";
        if (near != null) {
            params.addValue("nlat", near.lat()).addValue("nlng", near.lng());
            distance = "ST_Distance(coalesce(e.location, v.location), ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography)";
        }
        String mine = caller.signedIn() ? "(es.user_id IS NOT NULL) AS saved, ea.status AS my_status" : "false AS saved, NULL::text AS my_status";
        String joins = caller.signedIn() ? "LEFT JOIN irl.event_saves es ON es.event_id = e.id AND es.user_id = :viewer "
                + "LEFT JOIN irl.event_attendees ea ON ea.event_id = e.id AND ea.user_id = :viewer" : "";
        String sql = String.format(CARD_SQL, distance, mine, joins, EventAccess.visible("e", caller));
        Map<UUID, Row> rows = new HashMap<>();
        db.list(sql, params, (rs, i) -> row(rs, lang)).forEach(r -> rows.put(r.id(), r));
        List<UUID> found = wanted.stream().filter(rows::containsKey).toList();
        Map<UUID, Friends> friends = caller.signedIn() ? friends(found, caller.id()) : Map.of();
        List<EventCard> cards = new ArrayList<>(found.size());
        for (UUID id : found) {
            Row r = rows.get(id);
            cards.add(new EventCard(r.id(), r.slug(), r.citySlug(), r.title(), r.category(), r.startsAt(), r.endsAt(), r.timezone(), r.venue(),
                    r.locationName(), r.location(), r.distanceKm(),
                    PriceLabels.of(r.free(), r.priceMin(), r.priceMax(), r.currency(), lang), r.cover(), r.organizer(), r.interested(), r.going(),
                    r.saves(), friends.getOrDefault(id, new Friends(0, List.of())), r.confidence(), r.status(), List.of(),
                    caller.signedIn() ? new MyEvent(r.saved(), r.attendance()) : null));
        }
        return cards;
    }

    /** One card, or null when the event is hidden from this caller. */
    public EventCard one(UUID id, Caller caller, LatLng near, String lang) {
        List<EventCard> cards = load(List.of(id), caller, near, lang);
        return cards.isEmpty() ? null : cards.get(0);
    }

    private Row row(java.sql.ResultSet rs, String lang) throws java.sql.SQLException {
        UUID venueId = Db.uuid(rs, "venue_id");
        UUID organizerId = Db.uuid(rs, "org_id");
        Double meters = Db.nullableDouble(rs, "dist_m");
        return new Row(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("title"), Db.instant(rs, "starts_at"),
                Db.instant(rs, "ends_at"), rs.getString("timezone"),
                venueId == null ? null : new VenueRef(venueId, rs.getString("venue_slug"), rs.getString("venue_name")),
                rs.getString("location_name"), Geo.read(rs, "loc"), Geo.km(meters), rs.getBigDecimal("price_min"), rs.getBigDecimal("price_max"),
                rs.getString("currency").strip(), rs.getBoolean("is_free"), rs.getInt("interested_count"), rs.getInt("going_count"),
                rs.getInt("save_count"), rs.getString("confidence"), rs.getString("status"),
                new CategoryChip(rs.getString("cat_id"), rs.getString("hi".equals(lang) ? "name_hi" : "name_en"), rs.getString("cat_color"),
                        rs.getString("cat_icon")),
                organizerId == null ? null : new OrganizerSummary(organizerId, rs.getString("org_slug"), rs.getString("org_name"),
                        images.read(rs, "logo"), rs.getBoolean("org_verified")),
                images.read(rs, "cover"), rs.getBoolean("saved"), rs.getString("my_status"));
    }

    /**
     * People the viewer follows who are going or interested, per event: a count and up to three summaries. A friend whose
     * activity visibility is private, who is suspended, or who is blocked either way is never counted.
     */
    public Map<UUID, Friends> friends(Collection<UUID> eventIds, UUID viewer) {
        Map<UUID, Friends> result = new HashMap<>();
        if (eventIds.isEmpty() || viewer == null) return result;
        record Hit(UUID event, UUID user, int total) { }
        List<Hit> hits = db.list("SELECT x.event_id, x.user_id, x.total FROM (SELECT a.event_id, a.user_id, "
                + "row_number() OVER (PARTITION BY a.event_id ORDER BY (a.status = 'going') DESC, a.updated_at DESC) AS rn, "
                + "count(*) OVER (PARTITION BY a.event_id) AS total "
                + "FROM irl.event_attendees a JOIN irl.follows f ON f.follower_id = :viewer AND f.followee_id = a.user_id AND f.status = 'accepted' "
                + "JOIN irl.users u ON u.id = a.user_id AND u.status = 'active' LEFT JOIN irl.user_profiles p ON p.user_id = u.id "
                + "WHERE a.event_id IN (:ids) AND (coalesce(p.activity_visibility, 'followers') = 'public' OR (coalesce(p.activity_visibility, 'followers') = 'followers' AND "
                + Users.followsBack("a.user_id", ":viewer") + ")) AND " + Users.notBlocked("a.user_id", viewer)
                + ") x WHERE x.rn <= 3 ORDER BY x.event_id, x.rn", Db.p("viewer", viewer, "ids", eventIds),
                (rs, i) -> new Hit(Db.uuid(rs, "event_id"), Db.uuid(rs, "user_id"), rs.getInt("total")));
        Map<UUID, UserSummary> summaries = users.summaries(hits.stream().map(Hit::user).toList());
        Map<UUID, List<UserSummary>> sample = new LinkedHashMap<>();
        Map<UUID, Integer> totals = new HashMap<>();
        for (Hit hit : hits) {
            UserSummary summary = summaries.get(hit.user());
            if (summary != null) sample.computeIfAbsent(hit.event(), k -> new ArrayList<>()).add(summary);
            totals.put(hit.event(), hit.total());
        }
        totals.forEach((event, total) -> result.put(event, new Friends(total, sample.getOrDefault(event, List.of()))));
        return result;
    }
}
