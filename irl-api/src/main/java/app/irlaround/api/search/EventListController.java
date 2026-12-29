package app.irlaround.api.search;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.PublicCache;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** GET /v1/events, GET /v1/events/map and GET /v1/search/events. */
@RestController
public class EventListController {
    private final EventQueryService queries;
    private final EventAccess access;
    private final PublicCache cache;
    private final RateLimits limits;

    public EventListController(EventQueryService queries, EventAccess access, PublicCache cache, RateLimits limits) {
        this.queries = queries;
        this.access = access;
        this.cache = cache;
        this.limits = limits;
    }

    @GetMapping("/v1/events")
    public ResponseEntity<String> list(HttpServletRequest request, @RequestParam(required = false) String city, @RequestParam(required = false) String q,
                                       @RequestParam(required = false) String category, @RequestParam(required = false) String when,
                                       @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to,
                                       @RequestParam(required = false) Boolean free, @RequestParam(required = false) BigDecimal priceMax,
                                       @RequestParam(required = false) String sort, @RequestParam(required = false) Double lat,
                                       @RequestParam(required = false) Double lng, @RequestParam(required = false) Integer radiusKm,
                                       @RequestParam(required = false) UUID venueId, @RequestParam(required = false) UUID organizerId,
                                       @RequestParam(required = false) UUID communityId, @RequestParam(required = false) String cursor,
                                       @RequestParam(required = false) Integer limit) {
        if (q != null && !q.isBlank()) limits.require("search:" + PublicCache.client(request), 60, 60);
        var page = queries.list(access.caller(), new EventQueryService.Query(city, q, category, when, from, to, free, priceMax, sort, lat, lng, radiusKm, venueId,
                organizerId, communityId, cursor, limit));
        return cache.respond(request, page, false);
    }

    /** Same as {@code GET /v1/events} with a required {@code q}, kept for client clarity. */
    @GetMapping("/v1/search/events")
    public ResponseEntity<String> search(HttpServletRequest request, @RequestParam(required = false) String city, @RequestParam(required = false) String q,
                                         @RequestParam(required = false) String category, @RequestParam(required = false) String when,
                                         @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to,
                                         @RequestParam(required = false) Boolean free, @RequestParam(required = false) BigDecimal priceMax,
                                         @RequestParam(required = false) String sort, @RequestParam(required = false) Double lat,
                                         @RequestParam(required = false) Double lng, @RequestParam(required = false) Integer radiusKm,
                                         @RequestParam(required = false) UUID venueId, @RequestParam(required = false) UUID organizerId,
                                         @RequestParam(required = false) UUID communityId, @RequestParam(required = false) String cursor,
                                         @RequestParam(required = false) Integer limit) {
        if (QueryText.parse(q).isEmpty()) throw ApiException.invalid("q", "Type something to search for.");
        return list(request, city, q, category, when, from, to, free, priceMax, sort, lat, lng, radiusKm, venueId, organizerId, communityId, cursor, limit);
    }

    @GetMapping("/v1/events/map")
    public ResponseEntity<String> map(HttpServletRequest request, @RequestParam(required = false) String city, @RequestParam(required = false) String bbox,
                                      @RequestParam(required = false) String category, @RequestParam(required = false) String when,
                                      @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to,
                                      @RequestParam(required = false) Boolean free, @RequestParam(required = false) BigDecimal priceMax,
                                      @RequestParam(required = false) String q) {
        if (q != null && !q.isBlank()) limits.require("search:" + PublicCache.client(request), 60, 60);
        return cache.respond(request, queries.map(access.caller(), city, bbox, category, when, from, to, free, priceMax, q), false);
    }
}
