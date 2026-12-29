package app.irlaround.api.events;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.Comment;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Save, attendance, share, comments, invitations, attendees and the signed-in user's own event lists. */
@RestController
public class EngagementController {
    public record AttendanceBody(String status) { }

    public record ShareBody(String channel) { }

    public record CommentBody(String body, UUID parentId) { }

    public record InviteBody(List<UUID> userIds) { }

    private final EngagementService engagement;
    private final EventAccess access;
    private final PublicCache cache;

    public EngagementController(EngagementService engagement, EventAccess access, PublicCache cache) {
        this.engagement = engagement;
        this.access = access;
        this.cache = cache;
    }

    @PutMapping("/v1/events/{id}/save")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void save(@PathVariable UUID id) {
        engagement.save(Viewer.require(), id);
    }

    @DeleteMapping("/v1/events/{id}/save")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unsave(@PathVariable UUID id) {
        engagement.unsave(Viewer.require(), id);
    }

    @PutMapping("/v1/events/{id}/attendance")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void attend(@PathVariable UUID id, @RequestBody AttendanceBody body) {
        engagement.setAttendance(Viewer.require(), id, body.status());
    }

    @DeleteMapping("/v1/events/{id}/attendance")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearAttendance(@PathVariable UUID id) {
        engagement.clearAttendance(Viewer.require(), id);
    }

    @PostMapping("/v1/events/{id}/share")
    public Map<String, String> share(HttpServletRequest request, @PathVariable UUID id, @RequestBody ShareBody body) {
        return Map.of("url", engagement.share(Viewer.idOrNull(), PublicCache.client(request), id, body.channel()));
    }

    @GetMapping("/v1/events/{id}/comments")
    public ResponseEntity<String> comments(HttpServletRequest request, @PathVariable UUID id, @RequestParam(required = false) String cursor,
                                           @RequestParam(required = false) Integer limit) {
        return cache.respond(request, engagement.comments(id, access.caller(), cursor, limit), false);
    }

    @PostMapping("/v1/events/{id}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    public Comment addComment(@PathVariable UUID id, @RequestBody CommentBody body) {
        return engagement.addComment(Viewer.require(), id, body.body(), body.parentId());
    }

    @DeleteMapping("/v1/events/{id}/comments/{commentId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteComment(@PathVariable UUID id, @PathVariable UUID commentId) {
        engagement.deleteComment(Viewer.require(), id, commentId);
    }

    @PostMapping("/v1/events/{id}/invite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void invite(@PathVariable UUID id, @RequestBody InviteBody body) {
        engagement.invite(Viewer.require(), id, body.userIds());
    }

    @GetMapping("/v1/events/{id}/attendees")
    public ResponseEntity<String> attendees(HttpServletRequest request, @PathVariable UUID id, @RequestParam(required = false) String status,
                                            @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        return cache.respond(request, engagement.attendees(id, access.caller(), status, cursor, limit), false);
    }

    @GetMapping("/v1/me/saved")
    public ResponseEntity<String> saved(HttpServletRequest request, @RequestParam(required = false) String cursor,
                                        @RequestParam(required = false) Integer limit, @RequestParam(required = false) Double lat,
                                        @RequestParam(required = false) Double lng) {
        return cache.respond(request, engagement.saved(Viewer.require(), cursor, limit, Geo.optional("lat", lat, lng)), false);
    }

    @GetMapping("/v1/me/events")
    public ResponseEntity<String> mine(HttpServletRequest request, @RequestParam(required = false) String status,
                                       @RequestParam(required = false) String when, @RequestParam(required = false) String cursor,
                                       @RequestParam(required = false) Integer limit, @RequestParam(required = false) Double lat,
                                       @RequestParam(required = false) Double lng) {
        return cache.respond(request, engagement.myEvents(Viewer.require(), status, when, cursor, limit, Geo.optional("lat", lat, lng)), false);
    }
}
