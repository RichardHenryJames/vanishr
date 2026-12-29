package app.irlaround.api.events;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.organizers.Memberships;
import app.irlaround.api.venues.VenueCardsService;
import org.springframework.stereotype.Component;

/** Validates and normalises an event submission (creation and edits) into a {@link Draft}; all field errors are reported together. */
@Component
public class EventRules {
    public static final int MAX_IMAGES = 10;
    private static final BigDecimal MAX_PRICE = new BigDecimal("10000000");

    /** A validated event, ready to store. Location is the venue's when a venue is chosen. */
    public record Draft(String title, String description, String categoryId, List<String> extraCategoryIds, UUID venueId, UUID organizerId,
                        Cities.Info city, Double lat, Double lng, String locationName, String address, Instant startsAt, Instant endsAt,
                        String timezone, BigDecimal priceMin, BigDecimal priceMax, String currency, boolean free, String bookingUrl,
                        UUID coverImageId, List<UUID> imageIds, String visibility, boolean organizerVerified) { }

    private record VenueInfo(UUID id, UUID cityId, String name, double lat, double lng) { }

    private final Db db;
    private final Cities cities;
    private final Memberships memberships;
    private final Clock clock;

    public EventRules(Db db, Cities cities, Memberships memberships, Clock clock) {
        this.db = db;
        this.cities = cities;
        this.memberships = memberships;
        this.clock = clock;
    }

    /** @param existing the stored values when editing (unchanged start time and images are not re-checked), else null */
    public Draft validate(EventInput in, Caller caller, EventInput existing) {
        Instant now = clock.instant();
        Text.Checks checks = Text.checks();
        String title = Text.clean(in.title());
        checks.length(title == null ? "" : title, 3, 140, "title");
        String description = Text.clean(in.description());
        checks.length(description, 0, 8000, "description");

        Cities.Info city = cities.byId(in.cityId()).filter(c -> !"hidden".equals(c.status())).orElse(null);
        if (city == null) {
            checks.require(false, "cityId", "Choose a city.");
            checks.verify();
        }
        checks.require("live".equals(city.status()) || caller.staff(), "cityId", "This city is not open for events yet.");

        String categoryId = in.categoryId();
        checks.require(categoryId != null && exists("irl.categories", List.of(categoryId)).size() == 1, "categoryId", "Choose a category.");
        List<String> extra = new ArrayList<>(new LinkedHashSet<>(in.extraCategoryIds() == null ? List.<String>of() : in.extraCategoryIds()));
        extra.remove(categoryId);
        checks.require(extra.size() <= 3, "extraCategoryIds", "Choose at most three extra categories.");
        if (extra.size() <= 3 && !extra.isEmpty()) checks.require(exists("irl.categories", extra).size() == extra.size(), "extraCategoryIds", "Choose categories from the list.");

        String zoneId = in.timezone() == null || in.timezone().isBlank() ? city.timezone() : in.timezone().strip();
        try {
            ZoneId.of(zoneId);
        } catch (DateTimeException e) {
            checks.require(false, "timezone", "Use a valid time zone such as Asia/Kolkata.");
            zoneId = city.timezone();
        }

        Instant startsAt = in.startsAt();
        Instant endsAt = in.endsAt();
        checks.require(startsAt != null, "startsAt", "Choose a start time.");
        if (startsAt != null) {
            boolean unchanged = existing != null && startsAt.equals(existing.startsAt());
            if (!caller.staff() && !unchanged) {
                checks.require(startsAt.isAfter(now), "startsAt", "The start time must be in the future.");
                checks.require(startsAt.isBefore(now.plus(Duration.ofDays(730))), "startsAt", "The start time is too far ahead.");
            }
            if (endsAt != null) {
                checks.require(!endsAt.isBefore(startsAt), "endsAt", "The end time can't be before the start.");
                if (!caller.staff()) checks.require(endsAt.isBefore(startsAt.plus(Duration.ofDays(30))), "endsAt", "An event can last at most 30 days.");
            }
        }

        BigDecimal min = in.priceMin(), max = in.priceMax();
        checks.require(min == null || (min.signum() >= 0 && min.compareTo(MAX_PRICE) <= 0), "priceMin", "Enter a valid price.");
        checks.require(max == null || (max.signum() >= 0 && max.compareTo(MAX_PRICE) <= 0), "priceMax", "Enter a valid price.");
        checks.require(min == null || max == null || max.compareTo(min) >= 0, "priceMax", "The highest price can't be below the lowest.");
        boolean explicitFree = Boolean.TRUE.equals(in.isFree());
        boolean zero = (min == null || min.signum() == 0) && (max == null || max.signum() == 0);
        checks.require(!explicitFree || zero, "isFree", "A free event can't have a price.");
        boolean free = explicitFree || (zero && (min != null || max != null));
        String currency = in.currency() == null || in.currency().isBlank() ? city.currency() : in.currency().strip().toUpperCase();
        try {
            Currency.getInstance(currency);
        } catch (IllegalArgumentException e) {
            checks.require(false, "currency", "Use a three-letter currency code such as INR.");
        }
        if (free) {
            min = null;
            max = null;
        }

        String bookingUrl = null;
        try {
            bookingUrl = Text.httpsUrl("bookingUrl", in.bookingUrl());
        } catch (ApiException e) {
            checks.require(false, "bookingUrl", e.getMessage());
        }

        String locationName = Text.clean(in.locationName());
        String address = Text.clean(in.address());
        checks.length(locationName, 0, 120, "locationName");
        checks.length(address, 0, 300, "address");
        Double lat = null, lng = null;
        UUID venueId = in.venueId();
        if (venueId != null) {
            VenueInfo venue = venue(venueId, caller);
            checks.require(venue != null && venue.cityId().equals(city.id()), "venueId", "Choose a venue in this city.");
            if (venue != null && venue.cityId().equals(city.id())) {
                lat = venue.lat();
                lng = venue.lng();
            }
        } else {
            LatLng point = in.location();
            boolean valid = point != null && Math.abs(point.lat()) <= 90 && Math.abs(point.lng()) <= 180 && !Double.isNaN(point.lat()) && !Double.isNaN(point.lng());
            checks.require(valid, "location", "Choose a venue or a place on the map.");
            if (valid) {
                checks.require(cities.contains(city.id(), point.lat(), point.lng()), "location", "That place is too far from " + city.name() + ".");
                lat = Geo.round(point.lat());
                lng = Geo.round(point.lng());
            }
        }

        String visibility = in.visibility() == null ? "public" : in.visibility();
        checks.require(visibility.equals("public") || visibility.equals("unlisted"), "visibility", "Use public or unlisted.");

        UUID organizerId = in.organizerId();
        boolean verified = false;
        if (organizerId != null) {
            var access = memberships.access(caller.id(), organizerId).filter(a -> a.active() && (a.member() || caller.staff()));
            checks.require(access.isPresent(), "organizerId", "You can only post for an organizer you belong to.");
            verified = access.map(Memberships.Access::verified).orElse(false) && (access.map(Memberships.Access::member).orElse(false) || caller.staff());
        }

        List<UUID> imageIds = new ArrayList<>(new LinkedHashSet<>(in.imageIds() == null ? List.<UUID>of() : in.imageIds().stream().filter(Objects::nonNull).toList()));
        checks.require(imageIds.size() <= MAX_IMAGES, "imageIds", "Add at most " + MAX_IMAGES + " photos.");
        UUID cover = in.coverImageId();
        if (imageIds.size() <= MAX_IMAGES) {
            Set<UUID> known = existing == null ? Set.of() : new LinkedHashSet<>(existing.imageIds() == null ? List.<UUID>of() : existing.imageIds());
            List<UUID> toCheck = new ArrayList<>(imageIds.stream().filter(id -> !known.contains(id)).toList());
            if (cover != null && !(existing != null && cover.equals(existing.coverImageId()))) toCheck.add(cover);
            if (!toCheck.isEmpty()) {
                List<UUID> usable = db.column("SELECT id FROM irl.media_assets WHERE id IN (:ids) AND status = 'ready' AND (owner_id = :u OR owner_id IS NULL OR :staff)",
                        Db.p("ids", toCheck, "u", caller.id(), "staff", caller.staff()), UUID.class);
                checks.require(usable.size() == new LinkedHashSet<>(toCheck).size(), cover != null && toCheck.contains(cover) && !usable.contains(cover) ? "coverImageId" : "imageIds",
                        "Use photos you uploaded.");
            }
        }
        checks.verify();
        return new Draft(title, description, categoryId, extra, venueId, organizerId, city, lat, lng, locationName, address, startsAt, endsAt, zoneId,
                min, max, currency, free, bookingUrl, cover, imageIds, visibility, verified);
    }

    private List<String> exists(String table, List<String> ids) {
        return db.column("SELECT id FROM " + table + " WHERE id IN (:ids)", Db.p("ids", ids), String.class);
    }

    private VenueInfo venue(UUID id, Caller caller) {
        return db.one("SELECT v.id, v.city_id, v.name, " + Geo.columns("v.location", "loc") + " FROM irl.venues v WHERE v.id = :id AND " + VenueCardsService.visible("v", caller),
                EventAccess.bind(Db.p("id", id), caller), (rs, i) -> {
                    LatLng p = Geo.read(rs, "loc");
                    return new VenueInfo(Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("name"), p.lat(), p.lng());
                }).orElse(null);
    }
}
