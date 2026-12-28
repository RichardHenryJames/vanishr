package app.irlaround.api.importer;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Where imported events end up. The CSV importer validates and normalises a row into a {@link Candidate} and hands it over; the
 * default implementation ({@link JdbcEventWriter}) writes with SQL. The discovery module's ingestion service can replace it by
 * providing a {@code @Primary} bean of this type: nothing else in the importer changes.
 */
public interface EventWriter {
    enum Outcome { CREATED, UPDATED, DUPLICATE }

    /**
     * @param externalId the source's own id for the event; an existing event of the same source and id is updated
     * @param venueId a known venue, or null; {@code lat}/{@code lng} then locate the event
     * @param publish true only for a permitted source of kind csv, partner_api or editorial; otherwise the event waits for review
     * @param dedupeKey sha1 key from {@link Dedupe}; a different event with the same key in the city makes this one a duplicate
     */
    record Candidate(UUID cityId, UUID sourceId, UUID actor, String externalId, String title, String description, String categoryId, UUID venueId,
                     UUID organizerId, String locationName, String address, Double lat, Double lng, Instant startsAt, Instant endsAt, String timezone,
                     BigDecimal priceMin, BigDecimal priceMax, String currency, boolean free, String bookingUrl, String dedupeKey, boolean publish) { }

    Outcome write(Candidate candidate);
}
