package app.irlaround.api.admin;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.AdminEventRow;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.OrganizerSummary;
import app.irlaround.api.model.Dtos.Price;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.model.Dtos.VenueRef;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * Admin event rows in any status. Cards come from discovery's {@link Spi.EventCards} when it is present and returns them, and
 * from a small SQL projection otherwise (discovery hides drafts and removed events from ordinary viewers, staff must see them).
 */
@Component
public class AdminEventCards {
    private record Extra(UUID id, UUID createdBy, Instant createdAt, UUID duplicateOf, String sourceName, long reportCount) { }

    private final Db db;
    private final Images images;
    private final Users users;
    private final ObjectProvider<Spi.EventCards> provider;

    public AdminEventCards(Db db, Images images, Users users, ObjectProvider<Spi.EventCards> provider) {
        this.db = db;
        this.images = images;
        this.users = users;
        this.provider = provider;
    }

    /** Rows in the order of {@code ids}; ids that do not exist are skipped. */
    public List<AdminEventRow> rows(List<UUID> ids) {
        if (ids.isEmpty()) return List.of();
        Map<UUID, Extra> extras = new HashMap<>();
        db.list("SELECT e.id, e.created_by, e.created_at, e.duplicate_of, s.name AS source_name, "
                        + "(SELECT count(*) FROM irl.reports r WHERE r.target_type = 'event' AND r.target_id = e.id::text AND r.status <> 'dismissed') AS report_count "
                        + "FROM irl.events e LEFT JOIN irl.event_sources s ON s.id = e.source_id WHERE e.id IN (:ids)", Db.p("ids", ids),
                (rs, i) -> new Extra(Db.uuid(rs, "id"), Db.uuid(rs, "created_by"), Db.instant(rs, "created_at"), Db.uuid(rs, "duplicate_of"),
                        rs.getString("source_name"), rs.getLong("report_count"))).forEach(x -> extras.put(x.id(), x));
        Map<UUID, EventCard> cards = new HashMap<>();
        Spi.EventCards discovery = provider.getIfAvailable();
        if (discovery != null) {
            for (EventCard card : discovery.load(ids, Viewer.idOrNull(), null)) cards.put(card.id(), card);
        }
        List<UUID> missing = ids.stream().filter(id -> !cards.containsKey(id) && extras.containsKey(id)).toList();
        if (!missing.isEmpty()) cards.putAll(projection(missing));
        Map<UUID, UserSummary> creators = users.summaries(extras.values().stream().map(Extra::createdBy).toList());
        List<AdminEventRow> rows = new ArrayList<>();
        for (UUID id : ids) {
            Extra extra = extras.get(id);
            EventCard card = cards.get(id);
            if (extra == null || card == null) continue;
            rows.add(new AdminEventRow(card, creators.get(extra.createdBy()), extra.createdAt(), extra.sourceName(), extra.duplicateOf(), extra.reportCount()));
        }
        return rows;
    }

    public AdminEventRow one(UUID id) {
        List<AdminEventRow> rows = rows(List.of(id));
        return rows.isEmpty() ? null : rows.get(0);
    }

    private Map<UUID, EventCard> projection(Collection<UUID> ids) {
        boolean hindi = "hi".equals(Viewer.lang());
        Map<UUID, EventCard> result = new HashMap<>();
        db.list("SELECT e.id, e.slug, c.slug AS city_slug, e.title, cat.id AS cat_id, cat.name_en, cat.name_hi, cat.color, cat.icon, "
                        + "e.starts_at, e.ends_at, e.timezone, v.id AS venue_id, v.slug AS venue_slug, v.name AS venue_name, e.location_name, "
                        + Geo.columns("e.location", "loc") + ", e.price_min, e.price_max, e.currency, e.is_free, "
                        + "e.interested_count, e.going_count, e.save_count, e.confidence, e.status, "
                        + "o.id AS org_id, o.slug AS org_slug, o.name AS org_name, (o.verification_status = 'verified') AS org_verified, "
                        + Images.columns("cm", "cover") + ", " + Images.columns("lm", "logo")
                        + " FROM irl.events e JOIN irl.cities c ON c.id = e.city_id JOIN irl.categories cat ON cat.id = e.primary_category_id "
                        + "LEFT JOIN irl.venues v ON v.id = e.venue_id LEFT JOIN irl.organizers o ON o.id = e.organizer_id "
                        + "LEFT JOIN irl.media_assets cm ON cm.id = e.cover_media_id AND cm.status = 'ready' "
                        + "LEFT JOIN irl.media_assets lm ON lm.id = o.logo_media_id AND lm.status = 'ready' WHERE e.id IN (:ids)",
                Db.p("ids", List.copyOf(ids)), (rs, i) -> {
                    UUID orgId = Db.uuid(rs, "org_id");
                    UUID venueId = Db.uuid(rs, "venue_id");
                    boolean free = rs.getBoolean("is_free");
                    BigDecimal min = rs.getBigDecimal("price_min");
                    BigDecimal max = rs.getBigDecimal("price_max");
                    String currency = rs.getString("currency");
                    return new EventCard(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("title"),
                            new CategoryChip(rs.getString("cat_id"), rs.getString(hindi ? "name_hi" : "name_en"), rs.getString("color"), rs.getString("icon")),
                            Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getString("timezone"),
                            venueId == null ? null : new VenueRef(venueId, rs.getString("venue_slug"), rs.getString("venue_name")),
                            rs.getString("location_name"), Geo.read(rs, "loc"), null, new Price(free, min, max, currency, priceLabel(free, min, max, currency)),
                            images.read(rs, "cover"),
                            orgId == null ? null : new OrganizerSummary(orgId, rs.getString("org_slug"), rs.getString("org_name"), images.read(rs, "logo"),
                                    rs.getBoolean("org_verified")),
                            rs.getInt("interested_count"), rs.getInt("going_count"), rs.getInt("save_count"), new Friends(0, List.of()),
                            rs.getString("confidence"), rs.getString("status"), List.of(), null);
                }).forEach(card -> result.put(card.id(), card));
        return result;
    }

    static String priceLabel(boolean free, BigDecimal min, BigDecimal max, String currency) {
        if (free) return "Free";
        if (min == null && max == null) return "Price not listed";
        String symbol = switch (currency == null ? "" : currency) {
            case "INR" -> "\u20B9";
            case "USD" -> "$";
            case "EUR" -> "\u20AC";
            case "GBP" -> "\u00A3";
            default -> currency + " ";
        };
        BigDecimal low = min == null ? max : min;
        if (max == null || max.compareTo(low) == 0) return symbol + number(low);
        return symbol + number(low) + "\u2013" + number(max);
    }

    private static String number(BigDecimal value) {
        BigDecimal stripped = value.stripTrailingZeros();
        return stripped.scale() <= 0 ? String.format(Locale.ENGLISH, "%,d", stripped.toBigInteger()) : String.format(Locale.ENGLISH, "%,.2f", stripped);
    }
}
