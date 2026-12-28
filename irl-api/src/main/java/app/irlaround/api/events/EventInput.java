package app.irlaround.api.events;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.model.Dtos.LatLng;

/** Body of POST /v1/events (and, merged with the stored values, PATCH). Mirrors EventInput in packages/shared. */
public record EventInput(String title, String description, String categoryId, List<String> extraCategoryIds, UUID venueId, UUID organizerId,
                         UUID cityId, LatLng location, String locationName, String address, Instant startsAt, Instant endsAt, String timezone,
                         BigDecimal priceMin, BigDecimal priceMax, String currency, Boolean isFree, String bookingUrl, UUID coverImageId,
                         List<UUID> imageIds, String visibility) { }
