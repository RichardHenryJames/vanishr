package app.irlaround.api.venues;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.model.Dtos.LatLng;

/** Body of POST /v1/venues (and, merged with the stored values, PATCH). {@code venueType} is optional (default "other"). */
public record VenueInput(String name, String description, UUID cityId, String address, String locality, LatLng location, List<String> categoryIds,
                         String kind, UUID coverImageId, String website, String instagramHandle, UUID organizerId, String venueType) { }
