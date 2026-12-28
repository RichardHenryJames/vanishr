package app.irlaround.api.importer;

import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** Plain SQL implementation of {@link EventWriter}. Callers run it inside their own transaction. */
@Component
public class JdbcEventWriter implements EventWriter {
    private final Db db;

    public JdbcEventWriter(Db db) {
        this.db = db;
    }

    @Override
    public Outcome write(Candidate c) {
        MapSqlParameterSource p = parameters(c);
        if (c.externalId() != null) {
            var existing = db.one("SELECT id FROM irl.events WHERE source_id = :source AND external_id = :ext", p, (rs, i) -> Db.uuid(rs, "id"));
            if (existing.isPresent()) {
                Db.add(p, "id", existing.get());
                db.update("UPDATE irl.events SET title = :title, description = :description, primary_category_id = :category, venue_id = :venue, "
                        + "organizer_id = :organizer, location = " + location(c) + ", location_name = :locationName, address = :address, starts_at = :startsAt, "
                        + "ends_at = :endsAt, timezone = :tz, price_min = :min, price_max = :max, currency = :currency, is_free = :free, booking_url = :url, "
                        + "dedupe_key = :dedupe, last_verified_at = now(), updated_at = now() WHERE id = :id", p);
                return Outcome.UPDATED;
            }
        }
        if (c.dedupeKey() != null && db.exists("SELECT 1 FROM irl.events WHERE city_id = :city AND dedupe_key = :dedupe AND status <> 'removed'", p))
            return Outcome.DUPLICATE;
        String base = Text.slug(c.title(), 80);
        for (int attempt = 0; attempt < 6; attempt++) {
            Db.add(p, "slug", base + "-" + Text.slugSuffix());
            int inserted = db.update("INSERT INTO irl.events (city_id, slug, title, description, primary_category_id, venue_id, organizer_id, created_by, location, "
                    + "location_name, address, starts_at, ends_at, timezone, price_min, price_max, currency, is_free, booking_url, visibility, confidence, status, "
                    + "source_id, external_id, last_verified_at, dedupe_key, published_at) VALUES (:city, :slug, :title, :description, :category, :venue, :organizer, "
                    + ":actor, " + location(c) + ", :locationName, :address, :startsAt, :endsAt, :tz, :min, :max, :currency, :free, :url, 'public', 'confirmed', "
                    + ":status, :source, :ext, now(), :dedupe, CASE WHEN :publish THEN now() END) ON CONFLICT (city_id, slug) DO NOTHING", p);
            if (inserted == 1) return Outcome.CREATED;
        }
        throw new IllegalStateException("No free slug");
    }

    private static String location(Candidate c) {
        if (c.lat() != null && c.lng() != null) return Geo.POINT;
        if (c.venueId() != null) return "(SELECT v.location FROM irl.venues v WHERE v.id = :venue)";
        return "NULL";
    }

    private static MapSqlParameterSource parameters(Candidate c) {
        MapSqlParameterSource p = Db.p("city", c.cityId(), "source", c.sourceId(), "actor", c.actor(), "ext", c.externalId(), "title", c.title(),
                "description", c.description(), "category", c.categoryId(), "venue", c.venueId(), "organizer", c.organizerId(),
                "locationName", c.locationName(), "address", c.address(), "startsAt", c.startsAt(), "endsAt", c.endsAt(), "tz", c.timezone(),
                "min", c.priceMin(), "max", c.priceMax(), "currency", c.currency(), "free", c.free(), "url", c.bookingUrl(), "dedupe", c.dedupeKey(),
                "status", c.publish() ? "published" : "pending_review", "publish", c.publish());
        if (c.lat() != null && c.lng() != null) {
            Db.add(p, "lat", c.lat());
            Db.add(p, "lng", c.lng());
        }
        return p;
    }
}
