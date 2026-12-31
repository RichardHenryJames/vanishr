package app.irlaround.api.venues;

import java.util.UUID;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.PublicCache;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueDetail;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ChangesPublicContent
public class VenueController {
    private final VenueService venues;
    private final VenuePhotos photos;
    private final EventAccess access;
    private final PublicCache cache;
    private final RateLimits limits;

    public VenueController(VenueService venues, VenuePhotos photos, EventAccess access, PublicCache cache, RateLimits limits) {
        this.venues = venues;
        this.photos = photos;
        this.access = access;
        this.cache = cache;
        this.limits = limits;
    }

    public record PhotoInput(UUID imageId) { }

    /** A visitor adds their own (already uploaded) photo of the place. */
    @PostMapping("/v1/venues/{id}/photos")
    @ResponseStatus(HttpStatus.CREATED)
    public VenueDetail addPhoto(@PathVariable UUID id, @RequestBody PhotoInput body) {
        UUID user = Viewer.require();
        photos.add(user, id, body == null ? null : body.imageId());
        return venues.detail(id, access.caller(user), null);
    }

    @GetMapping("/v1/venues")
    public ResponseEntity<String> list(HttpServletRequest request, @RequestParam(required = false) String city, @RequestParam(required = false) String q,
                                       @RequestParam(required = false) String category, @RequestParam(required = false) String type,
                                       @RequestParam(required = false) Double lat, @RequestParam(required = false) Double lng,
                                       @RequestParam(required = false) Integer radiusKm, @RequestParam(required = false) String bbox,
                                       @RequestParam(required = false) String sort, @RequestParam(required = false) String cursor,
                                       @RequestParam(required = false) Integer limit) {
        if (q != null && !q.isBlank()) limits.require("search:" + PublicCache.client(request), 60, 60);
        var page = venues.list(access.caller(), new VenueService.Query(city, q, category, type, lat, lng, radiusKm, bbox, sort, cursor, limit));
        return cache.respond(request, page, false);
    }

    @GetMapping("/v1/venues/{id}")
    public ResponseEntity<String> detail(HttpServletRequest request, @PathVariable UUID id, @RequestParam(required = false) Double lat,
                                         @RequestParam(required = false) Double lng) {
        LatLng near = Geo.optional("lat", lat, lng);
        return cache.respond(request, venues.detail(id, access.caller(), near), true);
    }

    @GetMapping("/v1/cities/{city}/venues/{slug}")
    public ResponseEntity<String> bySlug(HttpServletRequest request, @PathVariable String city, @PathVariable String slug,
                                         @RequestParam(required = false) Double lat, @RequestParam(required = false) Double lng) {
        LatLng near = Geo.optional("lat", lat, lng);
        return cache.respond(request, venues.detail(venues.idBySlug(city, slug), access.caller(), near), true);
    }

    @PostMapping("/v1/venues")
    @ResponseStatus(HttpStatus.CREATED)
    public VenueDetail create(@RequestBody VenueInput body) {
        return venues.create(Viewer.require(), body);
    }

    @PatchMapping("/v1/venues/{id}")
    public VenueDetail update(@PathVariable UUID id, @RequestBody JsonNode body) {
        return venues.update(Viewer.require(), id, body);
    }
}
