package app.irlaround.api.organizers;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.PublicCache;
import app.irlaround.api.model.Dtos.OrganizerDetail;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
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
public class OrganizerController {
    public record VerificationBody(String evidence) { }

    public record AnnouncementBody(UUID eventId, String message) { }

    private final OrganizerService organizers;
    private final EventAccess access;
    private final PublicCache cache;

    public OrganizerController(OrganizerService organizers, EventAccess access, PublicCache cache) {
        this.organizers = organizers;
        this.access = access;
        this.cache = cache;
    }

    @PostMapping("/v1/organizers")
    @ResponseStatus(HttpStatus.CREATED)
    public OrganizerDetail create(@RequestBody OrganizerService.Input body) {
        return organizers.create(Viewer.require(), body);
    }

    @GetMapping("/v1/organizers/{id}")
    public ResponseEntity<String> get(HttpServletRequest request, @PathVariable UUID id) {
        return cache.respond(request, organizers.detail(id, access.caller()), true);
    }

    @GetMapping("/v1/organizers/{id}/events")
    public ResponseEntity<Cursors.Page<OrganizerService.OrganizerEvent>> events(@PathVariable UUID id, @RequestParam(required = false) String status,
                                                                                @RequestParam(required = false) String cursor,
                                                                                @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(organizers.events(Viewer.require(), id, status, cursor, limit));
    }

    @GetMapping("/v1/organizers/by-slug/{slug}")
    public ResponseEntity<String> bySlug(HttpServletRequest request, @PathVariable String slug) {
        return cache.respond(request, organizers.bySlug(slug, access.caller()), true);
    }

    @PatchMapping("/v1/organizers/{id}")
    public OrganizerDetail update(@PathVariable UUID id, @RequestBody JsonNode body) {
        return organizers.update(Viewer.require(), id, body);
    }

    @PostMapping("/v1/organizers/{id}/verification-request")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void verification(@PathVariable UUID id, @RequestBody VerificationBody body) {
        organizers.requestVerification(Viewer.require(), id, body.evidence());
    }

    @PostMapping("/v1/organizers/{id}/announcements")
    @ResponseStatus(HttpStatus.CREATED)
    public OrganizerService.Announced announce(@PathVariable UUID id, @RequestBody AnnouncementBody body) {
        return organizers.announce(Viewer.require(), id, body.eventId(), body.message());
    }

    @GetMapping("/v1/me/organizers")
    public List<OrganizerDetail> mine() {
        return organizers.mine(Viewer.require());
    }
}
