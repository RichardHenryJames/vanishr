package app.irlaround.api.seo;

import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import org.springframework.stereotype.Component;

/**
 * Sitemaps and the minimal metadata a server-rendered page needs (title, description, canonical URL, image, robots flag and schema.org
 * JSON-LD). Only public, published, real (not demo or suggestion) content is listed; thin venue pages stay out of the sitemap.
 */
@Component
public class SeoService {
    public static final int PAGE_SIZE = 5000;
    /** A venue page is worth indexing when it is popular enough, has events, or people plan to go there. */
    public static final double VENUE_POPULARITY_THRESHOLD = 0.4;
    private static final String VENUE_WORTHY = "(v.popularity >= " + VENUE_POPULARITY_THRESHOLD + " OR EXISTS (SELECT 1 FROM irl.events ve WHERE ve.venue_id = v.id AND ve.status IN ('published', 'completed') "
            + "AND ve.visibility = 'public') OR EXISTS (SELECT 1 FROM irl.venue_visits vv WHERE vv.venue_id = v.id AND vv.visit_date >= current_date - 1))";

    public record Url(String path, Instant lastModified) { }

    public record Sitemap(List<Url> urls, boolean hasMore) { }

    public record Page(String title, String description, String canonicalUrl, String imageUrl, boolean noIndex, Map<String, Object> jsonLd) { }

    private final Db db;
    private final Images images;
    private final IrlProperties properties;

    public SeoService(Db db, Images images, IrlProperties properties) {
        this.db = db;
        this.images = images;
        this.properties = properties;
    }

    public Sitemap sitemap(String type, Integer page) {
        int number = page == null ? 1 : page;
        if (number < 1 || number > 10_000) throw ApiException.invalid("page", "Use a page number from 1.");
        String sql = switch (type == null ? "" : type) {
            case "events" -> "SELECT '/' || c.slug || '/events/' || e.slug AS path, e.updated_at AS modified FROM irl.events e JOIN irl.cities c ON c.id = e.city_id "
                    + "WHERE e.status = 'published' AND e.visibility = 'public' AND e.confidence = 'confirmed' AND c.status <> 'hidden' ORDER BY e.id";
            case "venues" -> "SELECT '/' || c.slug || '/venues/' || v.slug AS path, v.updated_at AS modified FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id "
                    + "WHERE v.status = 'active' AND v.confidence <> 'demo' AND v.source <> 'demo' AND c.status <> 'hidden' AND " + VENUE_WORTHY + " ORDER BY v.id";
            case "communities" -> "SELECT '/' || c.slug || '/communities/' || m.slug AS path, m.updated_at AS modified FROM irl.communities m JOIN irl.cities c ON c.id = m.city_id "
                    + "WHERE m.status = 'active' AND m.visibility = 'public' AND m.confidence = 'confirmed' AND c.status <> 'hidden' ORDER BY m.id";
            case "cities" -> "SELECT '/' || c.slug AS path, c.created_at AS modified FROM irl.cities c WHERE c.status = 'live' ORDER BY c.sort_order, c.id";
            default -> throw ApiException.invalid("type", "Use events, venues, communities or cities.");
        };
        List<Url> rows = db.list(sql + " LIMIT " + (PAGE_SIZE + 1) + " OFFSET " + (long) (number - 1) * PAGE_SIZE, Db.p(),
                (rs, i) -> new Url(rs.getString("path"), Db.instant(rs, "modified")));
        boolean more = rows.size() > PAGE_SIZE;
        return new Sitemap(more ? rows.subList(0, PAGE_SIZE) : rows, more);
    }

    // ------------------------------------------------------------------ event

    public Page event(String city, String slug) {
        record Row(UUID id, String citySlug, String slug, String title, String description, String address, String locationName, Instant startsAt, Instant endsAt, String zone,
                   String status, String visibility, String confidence, boolean free, java.math.BigDecimal min, java.math.BigDecimal max, String currency, String bookingUrl,
                   UUID cover, String venueName, String orgName, String orgSlug, LatLng at) { }
        Row r = db.one("SELECT e.id, c.slug AS city_slug, e.slug, e.title, e.description, e.address, e.location_name, e.starts_at, e.ends_at, e.timezone, e.status, e.visibility, e.confidence, "
                        + "e.is_free, e.price_min, e.price_max, e.currency, e.booking_url, e.cover_media_id, v.name AS venue_name, o.name AS org_name, o.slug AS org_slug, "
                        + Geo.columns("coalesce(e.location, v.location)", "loc") + " FROM irl.events e JOIN irl.cities c ON c.id = e.city_id LEFT JOIN irl.venues v ON v.id = e.venue_id "
                        + "LEFT JOIN irl.organizers o ON o.id = e.organizer_id AND o.status = 'active' WHERE c.slug = :c AND e.slug = :s AND "
                        + EventAccess.visible("e", Caller.ANONYMOUS), Db.p("c", lower(city), "s", lower(slug)),
                (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getString("city_slug"), rs.getString("slug"), rs.getString("title"), rs.getString("description"), rs.getString("address"),
                        rs.getString("location_name"), Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getString("timezone"), rs.getString("status"),
                        rs.getString("visibility"), rs.getString("confidence"), rs.getBoolean("is_free"), rs.getBigDecimal("price_min"), rs.getBigDecimal("price_max"),
                        rs.getString("currency").strip(), rs.getString("booking_url"), Db.uuid(rs, "cover_media_id"), rs.getString("venue_name"), rs.getString("org_name"),
                        rs.getString("org_slug"), Geo.read(rs, "loc"))).orElseThrow(ApiException::notFound);
        String canonical = properties.baseUrl() + "/" + r.citySlug() + "/events/" + r.slug();
        ImageRef cover = images.one(r.cover());
        String image = cover == null ? null : cover.urls().get("lg");
        boolean noIndex = !"public".equals(r.visibility()) || !"confirmed".equals(r.confidence()) || "removed".equals(r.status());
        Map<String, Object> ld = new LinkedHashMap<>();
        ld.put("@context", "https://schema.org");
        ld.put("@type", "Event");
        ld.put("name", r.title());
        if (r.description() != null) ld.put("description", excerpt(r.description(), 300));
        if (r.startsAt() != null) ld.put("startDate", r.startsAt().atZone(ZoneId.of(r.zone())).toOffsetDateTime().toString());
        if (r.endsAt() != null) ld.put("endDate", r.endsAt().atZone(ZoneId.of(r.zone())).toOffsetDateTime().toString());
        ld.put("eventStatus", "cancelled".equals(r.status()) ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled");
        ld.put("eventAttendanceMode", "https://schema.org/OfflineEventAttendanceMode");
        Map<String, Object> place = new LinkedHashMap<>();
        place.put("@type", "Place");
        place.put("name", r.venueName() != null ? r.venueName() : r.locationName() != null ? r.locationName() : r.address());
        if (r.address() != null) place.put("address", r.address());
        if (r.at() != null) place.put("geo", Map.of("@type", "GeoCoordinates", "latitude", r.at().lat(), "longitude", r.at().lng()));
        ld.put("location", place);
        if (image != null) ld.put("image", List.of(image));
        Map<String, Object> offer = new LinkedHashMap<>();
        offer.put("@type", "Offer");
        offer.put("priceCurrency", r.currency());
        offer.put("price", r.free() || r.min() == null ? (r.free() ? "0" : null) : r.min().stripTrailingZeros().toPlainString());
        if (offer.get("price") == null) offer.remove("price");
        offer.put("url", r.bookingUrl() != null ? r.bookingUrl() : canonical);
        if (offer.containsKey("price")) ld.put("offers", offer);
        if (r.orgName() != null) ld.put("organizer", Map.of("@type", "Organization", "name", r.orgName(), "url", properties.baseUrl() + "/organizers/" + r.orgSlug()));
        ld.put("url", canonical);
        return new Page(r.title(), excerpt(r.description() == null ? r.title() : r.description(), 160), canonical, image, noIndex, ld);
    }

    // ------------------------------------------------------------------ venue

    public Page venue(String city, String slug) {
        record Row(UUID id, String citySlug, String slug, String name, String description, String address, String locality, String type, String attribution, String confidence,
                   String source, boolean worthy, UUID cover, String website, LatLng at) { }
        Row r = db.one("SELECT v.id, c.slug AS city_slug, v.slug, v.name, v.description, v.address, v.locality, v.venue_type, v.attribution, v.confidence, v.source, " + VENUE_WORTHY
                        + " AS worthy, v.cover_media_id, v.website, " + Geo.columns("v.location", "loc") + " FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id "
                        + "WHERE c.slug = :c AND v.slug = :s AND v.status = 'active'", Db.p("c", lower(city), "s", lower(slug)),
                (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getString("city_slug"), rs.getString("slug"), rs.getString("name"), rs.getString("description"), rs.getString("address"),
                        rs.getString("locality"), rs.getString("venue_type"), rs.getString("attribution"), rs.getString("confidence"), rs.getString("source"), rs.getBoolean("worthy"),
                        Db.uuid(rs, "cover_media_id"), rs.getString("website"), Geo.read(rs, "loc"))).orElseThrow(ApiException::notFound);
        String canonical = properties.baseUrl() + "/" + r.citySlug() + "/venues/" + r.slug();
        ImageRef cover = images.one(r.cover());
        String image = cover == null ? null : cover.urls().get("lg");
        boolean noIndex = "demo".equals(r.confidence()) || "demo".equals(r.source()) || !r.worthy();
        Map<String, Object> ld = new LinkedHashMap<>();
        ld.put("@context", "https://schema.org");
        ld.put("@type", "Place");
        ld.put("name", r.name());
        if (r.description() != null) ld.put("description", excerpt(r.description(), 300));
        List<String> parts = new ArrayList<>();
        if (r.address() != null) parts.add(r.address());
        if (r.locality() != null && (r.address() == null || !r.address().contains(r.locality()))) parts.add(r.locality());
        if (!parts.isEmpty()) ld.put("address", String.join(", ", parts));
        if (r.at() != null) ld.put("geo", Map.of("@type", "GeoCoordinates", "latitude", r.at().lat(), "longitude", r.at().lng()));
        if (image != null) ld.put("image", List.of(image));
        if (r.website() != null) ld.put("sameAs", List.of(r.website()));
        ld.put("url", canonical);
        String description = r.description() != null ? excerpt(r.description(), 160) : r.name() + (r.locality() == null ? "" : " in " + r.locality());
        return new Page(r.name(), description, canonical, image, noIndex, ld);
    }

    private static String lower(String value) {
        return value == null ? "" : value.toLowerCase(Locale.ROOT);
    }

    private static String excerpt(String text, int max) {
        String flat = text.replaceAll("\\s+", " ").strip();
        return flat.length() <= max ? flat : flat.substring(0, max - 1).stripTrailing() + "…";
    }
}
