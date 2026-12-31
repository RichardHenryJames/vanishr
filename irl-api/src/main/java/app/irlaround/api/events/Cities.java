package app.irlaround.api.events;

import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.model.Dtos.City;
import app.irlaround.api.model.Dtos.LatLng;
import org.springframework.stereotype.Component;

/** City lookups for discovery: time zone, currency and the centre used by the "inside the city" rule. */
@Component
public class Cities {
    private static final String SELECT = "SELECT id, slug, name, name_local, country_code, timezone, currency, locale, "
            + "ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng, radius_km, status, intro ->> 'en' AS intro_en, intro ->> 'hi' AS intro_hi FROM irl.cities ";

    public record Info(UUID id, String slug, String name, String nameLocal, String countryCode, String timezone, String currency,
                       String locale, double lat, double lng, int radiusKm, String status, String introEn, String introHi) {
        public ZoneId zone() { return ZoneId.of(timezone); }

        public City dto(String lang) {
            String intro = "hi".equals(lang) && introHi != null ? introHi : introEn;
            return new City(id, slug, name, nameLocal, countryCode.strip(), timezone, currency.strip(), locale, new LatLng(lat, lng), radiusKm, status, intro, null);
        }
    }

    private final Db db;

    public Cities(Db db) {
        this.db = db;
    }

    public Optional<Info> bySlug(String slug) {
        if (slug == null || slug.isBlank()) return Optional.empty();
        return db.one(SELECT + "WHERE slug = :slug", Db.p("slug", slug.toLowerCase()), (rs, i) -> map(rs));
    }

    public Optional<Info> byId(UUID id) {
        if (id == null) return Optional.empty();
        return db.one(SELECT + "WHERE id = :id", Db.p("id", id), (rs, i) -> map(rs));
    }

    /** The first live city by sort order: where a city is needed and none was named. */
    public Optional<Info> primary() {
        return db.one(SELECT + "WHERE status = 'live' ORDER BY sort_order, name, id LIMIT 1", Db.p(), (rs, i) -> map(rs));
    }

    /**
     * The time zone for a request that names no city: the venue's city, else the city nearest to the given point, else the primary
     * city (UTC when there is none).
     */
    public ZoneId zoneFor(UUID venueId, LatLng near) {
        Optional<String> zone = Optional.empty();
        if (venueId != null)
            zone = db.one("SELECT c.timezone FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE v.id = :v", Db.p("v", venueId), (rs, i) -> rs.getString(1));
        if (zone.isEmpty() && near != null)
            zone = db.one("SELECT timezone FROM irl.cities WHERE status <> 'hidden' ORDER BY center <-> " + Geo.POINT + " LIMIT 1",
                    Db.p("lat", near.lat(), "lng", near.lng()), (rs, i) -> rs.getString(1));
        return zone.map(ZoneId::of).or(() -> primary().map(Info::zone)).orElse(ZoneOffset.UTC);
    }

    /** A city anyone may browse (live or coming soon); hidden cities and unknown slugs are 404. */
    public Info requireBrowsable(String slug) {
        return bySlug(slug).filter(c -> !"hidden".equals(c.status())).orElseThrow(ApiException::notFound);
    }

    /** Within three times the city radius of the centre (the rule for event and venue locations). */
    public boolean contains(UUID cityId, double lat, double lng) {
        return db.exists("SELECT 1 FROM irl.cities c WHERE c.id = :c AND ST_DWithin(c.center, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, "
                + "c.radius_km * 3000.0)", Db.p("c", cityId, "lat", lat, "lng", lng));
    }

    private static Info map(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Info(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), rs.getString("name_local"), rs.getString("country_code"),
                rs.getString("timezone"), rs.getString("currency"), rs.getString("locale"), rs.getDouble("lat"), rs.getDouble("lng"),
                rs.getInt("radius_km"), rs.getString("status"), rs.getString("intro_en"), rs.getString("intro_hi"));
    }
}
