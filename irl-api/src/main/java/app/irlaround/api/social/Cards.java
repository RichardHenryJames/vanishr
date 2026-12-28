package app.irlaround.api.social;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.spi.Spi;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/** Event and venue cards from the discovery module when it is present; empty results when it is not. */
@Component
public class Cards {
    private final ObjectProvider<Spi.EventCards> events;
    private final ObjectProvider<Spi.VenueCards> venues;

    public Cards(ObjectProvider<Spi.EventCards> events, ObjectProvider<Spi.VenueCards> venues) {
        this.events = events;
        this.venues = venues;
    }

    public List<EventCard> events(Collection<UUID> ids, UUID viewer) {
        Spi.EventCards provider = events.getIfAvailable();
        if (provider == null || ids.isEmpty()) return List.of();
        return provider.load(ids, viewer, null);
    }

    public Map<UUID, EventCard> eventMap(Collection<UUID> ids, UUID viewer) {
        return events(ids, viewer).stream().collect(Collectors.toMap(EventCard::id, Function.identity(), (a, b) -> a));
    }

    /** Null when the discovery module is absent so that callers can fall back to their own minimal summary. */
    public Map<UUID, VenueSummary> venueMap(Collection<UUID> ids, LatLng near) {
        Spi.VenueCards provider = venues.getIfAvailable();
        if (provider == null) return null;
        if (ids.isEmpty()) return Map.of();
        return provider.load(ids, near).stream().collect(Collectors.toMap(VenueSummary::id, Function.identity(), (a, b) -> a));
    }
}
