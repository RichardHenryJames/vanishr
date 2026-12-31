package app.irlaround.api.ingest;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import app.irlaround.api.events.Cities;
import app.irlaround.api.events.EventKeys;
import app.irlaround.api.events.EventNotifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The one door for events that do not come from a person filling in the form: CSV imports, partner feeds, curated suggestions.
 * Upserts by (source, external id), shares the duplicate key with the create endpoint (the first event wins), records when a source last
 * confirmed an event, and refuses sources that are not permitted or not enabled.
 */
@Component
public class EventIngestionService {
    /** Permitted sources of these kinds publish immediately; anything else waits in the moderation queue. */
    private static final Set<String> AUTO_PUBLISH = Set.of("csv", "partner_api", "public_feed", "editorial");

    public enum Outcome { CREATED, UPDATED, UNCHANGED, SKIPPED, DUPLICATE, REFUSED }

    public record Result(Outcome outcome, UUID eventId, String message) {
        static Result of(Outcome outcome, UUID id, String message) {
            return new Result(outcome, id, message);
        }
    }

    /** One event as a source describes it. {@code suggestion} items are undated ideas (curated places and activities). */
    public record Item(String externalId, UUID cityId, String title, String description, String categoryId, UUID venueId, Double lat, Double lng,
                       String locationName, String address, Instant startsAt, Instant endsAt, BigDecimal priceMin, BigDecimal priceMax, String currency,
                       Boolean free, String bookingUrl, String sourceUrl, UUID organizerId, boolean suggestion) { }

    private record Source(UUID id, String kind, boolean permitted, boolean enabled) { }

    private record Existing(UUID id, String status, String title, Instant startsAt, Instant endsAt, UUID venueId, String locationName, Double lat, Double lng) { }

    private final Db db;
    private final Cities cities;
    private final Clock clock;
    private final EventNotifier notifier;
    private final TransactionTemplate tx;

    public EventIngestionService(Db db, Cities cities, Clock clock, EventNotifier notifier, PlatformTransactionManager txManager) {
        this.db = db;
        this.cities = cities;
        this.clock = clock;
        this.notifier = notifier;
        this.tx = new TransactionTemplate(txManager);
    }

    public Result upsert(UUID sourceId, Item item) {
        return tx.execute(status -> doUpsert(sourceId, item));
    }

    private Result doUpsert(UUID sourceId, Item in) {
        Source source = db.one("SELECT id, kind, permission_status, enabled FROM irl.event_sources WHERE id = :id", Db.p("id", sourceId),
                (rs, i) -> new Source(Db.uuid(rs, "id"), rs.getString("kind"), "permitted".equals(rs.getString("permission_status")), rs.getBoolean("enabled"))).orElse(null);
        if (source == null) return Result.of(Outcome.REFUSED, null, "Unknown source.");
        if (!source.permitted()) return Result.of(Outcome.REFUSED, null, "This source is not permitted to supply events.");
        if (!source.enabled()) return Result.of(Outcome.REFUSED, null, "This source is switched off.");

        String externalId = Text.clean(in.externalId());
        if (externalId == null || externalId.length() > 200) return Result.of(Outcome.SKIPPED, null, "Missing or too long external id.");
        String title = Text.clean(in.title());
        if (title == null || title.codePointCount(0, title.length()) < 3 || title.codePointCount(0, title.length()) > 140) return Result.of(Outcome.SKIPPED, null, "Title must be 3 to 140 characters.");
        String description = Text.clean(in.description());
        if (description != null && description.length() > 8000) description = description.substring(0, 8000);
        Cities.Info city = cities.byId(in.cityId()).filter(c -> !"hidden".equals(c.status())).orElse(null);
        if (city == null) return Result.of(Outcome.SKIPPED, null, "Unknown city.");
        if (in.categoryId() == null || !db.exists("SELECT 1 FROM irl.categories WHERE id = :c", Db.p("c", in.categoryId()))) return Result.of(Outcome.SKIPPED, null, "Unknown category.");
        Instant now = clock.instant();
        if (!in.suggestion()) {
            if (in.startsAt() == null) return Result.of(Outcome.SKIPPED, null, "Missing start time.");
            if (in.endsAt() != null && in.endsAt().isBefore(in.startsAt())) return Result.of(Outcome.SKIPPED, null, "The end is before the start.");
        }
        BigDecimal min = in.priceMin(), max = in.priceMax();
        if ((min != null && min.signum() < 0) || (max != null && max.signum() < 0) || (min != null && max != null && max.compareTo(min) < 0))
            return Result.of(Outcome.SKIPPED, null, "Invalid price.");
        boolean free = Boolean.TRUE.equals(in.free()) || ((min != null || max != null) && (min == null || min.signum() == 0) && (max == null || max.signum() == 0));
        if (free) {
            min = null;
            max = null;
        }
        String currency = in.currency() == null || in.currency().isBlank() ? city.currency() : in.currency().strip().toUpperCase(Locale.ROOT);
        if (!currency.matches("[A-Z]{3}")) currency = city.currency();
        String booking = safeUrl(in.bookingUrl());
        String sourceUrl = safeUrl(in.sourceUrl());

        Double lat = null, lng = null;
        UUID venueId = in.venueId();
        if (venueId != null) {
            var venue = db.one("SELECT v.city_id, ST_Y(v.location::geometry) AS lat, ST_X(v.location::geometry) AS lng FROM irl.venues v WHERE v.id = :v AND v.status <> 'hidden'",
                    Db.p("v", venueId), (rs, i) -> new Object[]{Db.uuid(rs, "city_id"), rs.getDouble("lat"), rs.getDouble("lng")}).orElse(null);
            if (venue == null || !city.id().equals(venue[0])) return Result.of(Outcome.SKIPPED, null, "The venue is not in this city.");
            lat = (Double) venue[1];
            lng = (Double) venue[2];
        } else if (in.lat() != null && in.lng() != null) {
            if (in.lat().isNaN() || in.lng().isNaN() || Math.abs(in.lat()) > 90 || Math.abs(in.lng()) > 180) return Result.of(Outcome.SKIPPED, null, "Invalid location.");
            if (!cities.contains(city.id(), in.lat(), in.lng())) return Result.of(Outcome.SKIPPED, null, "The location is outside the city.");
            lat = Geo.round(in.lat());
            lng = Geo.round(in.lng());
        } else if (!in.suggestion()) {
            return Result.of(Outcome.SKIPPED, null, "Missing location.");
        }
        String locationName = Text.clean(in.locationName());
        if (locationName != null && locationName.length() > 120) locationName = locationName.substring(0, 120);
        String address = Text.clean(in.address());
        if (address != null && address.length() > 300) address = address.substring(0, 300);
        String wkt = lat == null ? null : String.format(Locale.ROOT, "SRID=4326;POINT(%.6f %.6f)", lng, lat);
        String key = EventKeys.dedupeKey(title, in.startsAt(), city.zone(), venueId, lat, lng);

        MapSqlParameterSource p = Db.p("source", sourceId, "ext", externalId, "city", city.id(), "title", title, "description", description, "category", in.categoryId(),
                "venue", venueId, "organizer", in.organizerId(), "wkt", wkt, "locationName", locationName, "address", address, "min", min, "max", max, "currency", currency,
                "free", free, "booking", booking, "sourceUrl", sourceUrl, "key", key, "tz", city.timezone());
        Db.add(p, "startsAt", in.startsAt());
        Db.add(p, "endsAt", in.endsAt());

        Existing existing = db.one("SELECT e.id, e.status, e.title, e.starts_at, e.ends_at, e.venue_id, e.location_name, ST_Y(e.location::geometry) AS lat, ST_X(e.location::geometry) AS lng "
                        + "FROM irl.events e WHERE e.source_id = :source AND e.external_id = :ext FOR UPDATE", p,
                (rs, i) -> new Existing(Db.uuid(rs, "id"), rs.getString("status"), rs.getString("title"), Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"),
                        Db.uuid(rs, "venue_id"), rs.getString("location_name"), Db.nullableDouble(rs, "lat"), Db.nullableDouble(rs, "lng"))).orElse(null);
        if (existing != null) return update(existing, p, in, city, lat, lng, now);

        if (!in.suggestion() && in.startsAt().isBefore(now)) return Result.of(Outcome.SKIPPED, null, "The event has already started.");
        UUID duplicate = db.one("SELECT id FROM irl.events WHERE city_id = :city AND dedupe_key = :key AND status IN ('published', 'pending_review', 'draft') AND duplicate_of IS NULL LIMIT 1",
                p, (rs, i) -> Db.uuid(rs, "id")).orElse(null);
        if (duplicate != null) return Result.of(Outcome.DUPLICATE, duplicate, "The same event is already listed.");
        boolean publish = AUTO_PUBLISH.contains(source.kind());
        String confidence = in.suggestion() ? "suggestion" : "demo".equals(source.kind()) ? "demo" : "confirmed";
        UUID id = UUID.randomUUID();
        p.addValue("id", id).addValue("slug", EventKeys.uniqueSlug(db, city.id(), title)).addValue("status", publish ? "published" : "pending_review").addValue("confidence", confidence);
        db.update("INSERT INTO irl.events (id, city_id, slug, title, description, primary_category_id, venue_id, organizer_id, location, location_name, address, starts_at, ends_at, "
                + "timezone, price_min, price_max, currency, is_free, booking_url, visibility, confidence, status, source_id, external_id, source_url, last_verified_at, dedupe_key, "
                + "published_at) VALUES (:id, :city, :slug, :title, :description, :category, :venue, :organizer, ST_GeogFromText(cast(:wkt AS text)), :locationName, :address, "
                + ":startsAt, :endsAt, :tz, :min, :max, :currency, :free, :booking, 'public', :confidence, :status, :source, :ext, :sourceUrl, now(), :key, "
                + "CASE WHEN :status = 'published' THEN now() ELSE NULL END)", p);
        return Result.of(Outcome.CREATED, id, null);
    }

    private Result update(Existing ex, MapSqlParameterSource p, Item in, Cities.Info city, Double lat, Double lng, Instant now) {
        if ("removed".equals(ex.status()) || "rejected".equals(ex.status())) {
            db.update("UPDATE irl.events SET last_verified_at = now() WHERE id = :id", Db.p("id", ex.id()));
            return Result.of(Outcome.SKIPPED, ex.id(), "A moderator removed this event; it is not restored.");
        }
        boolean timeChanged = !Objects.equals(ex.startsAt(), in.startsAt()) || !Objects.equals(ex.endsAt(), in.endsAt());
        boolean placeChanged = !Objects.equals(ex.venueId(), in.venueId()) || !Objects.equals(ex.locationName(), Text.clean(in.locationName()))
                || !same(ex.lat(), lat) || !same(ex.lng(), lng);
        boolean contentChanged = timeChanged || placeChanged || !Objects.equals(ex.title(), Text.clean(in.title()));
        String revived = "completed".equals(ex.status()) && in.startsAt() != null && in.startsAt().isAfter(now) ? "published" : ex.status();
        p.addValue("id", ex.id()).addValue("revived", revived);
        int rows = db.update("UPDATE irl.events SET title = :title, description = :description, primary_category_id = :category, venue_id = :venue, organizer_id = :organizer, "
                + "location = ST_GeogFromText(cast(:wkt AS text)), location_name = :locationName, address = :address, starts_at = :startsAt, ends_at = :endsAt, price_min = :min, "
                + "price_max = :max, currency = :currency, is_free = :free, booking_url = :booking, source_url = :sourceUrl, dedupe_key = :key, status = :revived, "
                + "last_verified_at = now(), updated_at = CASE WHEN :changed THEN now() ELSE updated_at END WHERE id = :id", p.addValue("changed", contentChanged));
        if (timeChanged) db.update("DELETE FROM irl.reminder_log WHERE event_id = :e", Db.p("e", ex.id()));
        if (rows > 0 && (timeChanged || placeChanged) && "published".equals(ex.status())) {
            db.one("SELECT c.slug AS city_slug, e.slug FROM irl.events e JOIN irl.cities c ON c.id = e.city_id WHERE e.id = :id", Db.p("id", ex.id()),
                    (rs, i) -> new String[]{rs.getString("city_slug"), rs.getString("slug")})
                    .ifPresent(r -> notifier.changed(new EventNotifier.EventRef(ex.id(), r[0], r[1], Text.clean(in.title())), null, now));
        }
        return Result.of(contentChanged ? Outcome.UPDATED : Outcome.UNCHANGED, ex.id(), null);
    }

    /** Coordinates are stored with six decimals, so differences below that are the same place. */
    private static boolean same(Double a, Double b) {
        if (a == null || b == null) return a == null && b == null;
        return Math.abs(a - b) < 0.000001;
    }

    private static String safeUrl(String value) {
        String url = Text.clean(value);
        if (url == null || url.length() > 500 || !url.regionMatches(true, 0, "https://", 0, 8)) return null;
        return url;
    }

    // ------------------------------------------------------------------ runs and expiry

    public UUID startRun(UUID sourceId) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.event_source_runs (id, source_id) VALUES (:id, :s)", Db.p("id", id, "s", sourceId));
        return id;
    }

    public void finishRun(UUID runId, int created, int updated, int skipped, int duplicates, int errors, String note) {
        db.update("UPDATE irl.event_source_runs SET finished_at = now(), created_count = :c, updated_count = :u, skipped_count = :s, duplicate_count = :d, error_count = :e, note = :n WHERE id = :id",
                Db.p("c", created, "u", updated, "s", skipped, "d", duplicates, "e", errors, "n", note == null ? null : note.substring(0, Math.min(500, note.length())), "id", runId));
        db.update("UPDATE irl.event_sources SET last_synced_at = now() WHERE id = (SELECT source_id FROM irl.event_source_runs WHERE id = :id)", Db.p("id", runId));
    }

    /**
     * Upcoming events of a source that it has not confirmed since {@code verifiedBefore} (the feed dropped them) are removed so listings do
     * not keep showing events that may no longer exist. Undated suggestions are never expired. Returns the number removed.
     */
    public int expireStale(UUID sourceId, Instant verifiedBefore) {
        return tx.execute(status -> db.update("UPDATE irl.events SET status = 'removed', updated_at = now() WHERE id IN (SELECT id FROM irl.events WHERE source_id = :s "
                + "AND status IN ('published', 'pending_review') AND starts_at > now() AND (last_verified_at IS NULL OR last_verified_at < :before) FOR UPDATE SKIP LOCKED)",
                Db.p("s", sourceId, "before", verifiedBefore)));
    }
}
