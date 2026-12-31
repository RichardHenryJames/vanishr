package app.irlaround.api.places;

import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.places.PlacesDtos.GoingInput;
import app.irlaround.api.places.PlacesDtos.GoingPlan;
import app.irlaround.api.places.PlacesDtos.HangoutCard;
import app.irlaround.api.places.PlacesDtos.VenueGoing;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** "I'm going" and hangouts endpoints (docs/irl/API.md, "Places, hangouts and I'm going"). Controllers stay thin; rules live in the services. */
@RestController
public class PlacesController {
    private final GoingService going;
    private final HangoutsService hangouts;

    public PlacesController(GoingService going, HangoutsService hangouts) {
        this.going = going;
        this.hangouts = hangouts;
    }

    @PutMapping("/v1/venues/{id}/going")
    public ResponseEntity<VenueGoing> put(@PathVariable String id, @RequestBody GoingInput body) {
        return privateJson(going.set(Viewer.require(), uuid(id), body));
    }

    @DeleteMapping("/v1/venues/{id}/going")
    public ResponseEntity<VenueGoing> delete(@PathVariable String id, @RequestParam(required = false) String date) {
        return privateJson(going.clear(Viewer.require(), uuid(id), date));
    }

    @GetMapping("/v1/venues/{id}/going")
    public ResponseEntity<VenueGoing> get(@PathVariable String id, @RequestParam(required = false) String from, @RequestParam(required = false) Integer days) {
        UUID viewer = Viewer.idOrNull();
        return json(going.view(uuid(id), from, days, viewer), viewer == null);
    }

    @GetMapping("/v1/me/going")
    public ResponseEntity<Cursors.Page<GoingPlan>> mine(@RequestParam(required = false) String when, @RequestParam(required = false) String cursor,
                                                        @RequestParam(required = false) Integer limit) {
        return privateJson(going.mine(Viewer.require(), when, cursor, limit));
    }

    @GetMapping("/v1/hangouts")
    public ResponseEntity<Cursors.Page<HangoutCard>> hangouts(@RequestParam(required = false) String city, @RequestParam(required = false) String type,
                                                              @RequestParam(required = false) String category, @RequestParam(required = false) String q,
                                                              @RequestParam(required = false) Double lat, @RequestParam(required = false) Double lng,
                                                              @RequestParam(required = false) Double radiusKm, @RequestParam(required = false) String date,
                                                              @RequestParam(required = false) String sort, @RequestParam(required = false) String cursor,
                                                              @RequestParam(required = false) Integer limit, @RequestParam(required = false) Boolean photo) {
        UUID viewer = Viewer.idOrNull();
        var page = hangouts.search(new HangoutsService.Query(city, type, category, q, lat, lng, radiusKm, date, sort, cursor, limit, Boolean.TRUE.equals(photo)), viewer);
        return json(page, viewer == null && lat == null && lng == null);
    }

    private static UUID uuid(String id) {
        try {
            return UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            throw ApiException.notFound();
        }
    }

    private static <T> ResponseEntity<T> privateJson(T body) {
        return json(body, false);
    }

    /** Anonymous requests without coordinates may be cached briefly; anything personal or location based is never stored. */
    private static <T> ResponseEntity<T> json(T body, boolean cacheable) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, cacheable ? "public, max-age=30, stale-while-revalidate=120" : "private, no-store")
                .header(HttpHeaders.VARY, "Authorization, Accept-Language").body(body);
    }
}
