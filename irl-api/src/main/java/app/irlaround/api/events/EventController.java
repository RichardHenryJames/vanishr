package app.irlaround.api.events;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.LatLng;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ChangesPublicContent
public class EventController {
    public record CancelBody(String reason) { }

    private final EventService events;
    private final EventAccess access;
    private final PublicCache cache;

    public EventController(EventService events, EventAccess access, PublicCache cache) {
        this.events = events;
        this.access = access;
        this.cache = cache;
    }

    @GetMapping("/v1/events/{id}")
    public ResponseEntity<String> detail(HttpServletRequest request, @PathVariable UUID id, @RequestParam(required = false) Double lat,
                                         @RequestParam(required = false) Double lng) {
        LatLng near = Geo.optional("lat", lat, lng);
        return cache.respond(request, events.detail(id, access.caller(), near), true);
    }

    @GetMapping("/v1/cities/{city}/events/{slug}")
    public ResponseEntity<String> bySlug(HttpServletRequest request, @PathVariable String city, @PathVariable String slug,
                                         @RequestParam(required = false) Double lat, @RequestParam(required = false) Double lng) {
        LatLng near = Geo.optional("lat", lat, lng);
        return cache.respond(request, events.detail(events.idBySlug(city, slug), access.caller(), near), true);
    }

    @GetMapping("/v1/events/{id}/similar")
    public ResponseEntity<String> similar(HttpServletRequest request, @PathVariable UUID id, @RequestParam(required = false) Double lat,
                                          @RequestParam(required = false) Double lng) {
        return cache.respond(request, events.similar(id, access.caller(), Geo.optional("lat", lat, lng)), false);
    }

    @PostMapping("/v1/events")
    @ResponseStatus(HttpStatus.CREATED)
    public app.irlaround.api.model.Dtos.EventDetail create(@RequestBody EventInput body,
                                                            @RequestHeader(name = "Idempotency-Key", required = false) String key) {
        return events.create(Viewer.require(), body, key);
    }

    @PatchMapping("/v1/events/{id}")
    public app.irlaround.api.model.Dtos.EventDetail update(@PathVariable UUID id, @RequestBody JsonNode body) {
        return events.update(Viewer.require(), id, body);
    }

    @PostMapping("/v1/events/{id}/cancel")
    public app.irlaround.api.model.Dtos.EventDetail cancel(@PathVariable UUID id, @RequestBody CancelBody body) {
        return events.cancel(Viewer.require(), id, body.reason());
    }

    @DeleteMapping("/v1/events/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable UUID id) {
        events.remove(Viewer.require(), id);
    }
}
