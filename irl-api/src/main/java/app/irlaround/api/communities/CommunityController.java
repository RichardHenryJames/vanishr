package app.irlaround.api.communities;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Idempotency;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.communities.CommunityService.CommunityInput;
import app.irlaround.api.communities.CommunityService.InviteResult;
import app.irlaround.api.communities.CommunityService.PostInput;
import app.irlaround.api.model.Dtos.CommunityDetail;
import app.irlaround.api.model.Dtos.CommunityMember;
import app.irlaround.api.model.Dtos.CommunityPost;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.Membership;
import app.irlaround.api.social.Patch;
import app.irlaround.api.social.Responses;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ChangesPublicContent
public class CommunityController {
    public record MemberChange(String role, String status) { }

    public record EventAttach(UUID eventId) { }

    public record Invite(List<UUID> userIds, String message) { }

    private final CommunityService communities;
    private final Idempotency idempotency;
    private final Responses responses;
    private final ObjectMapper json;

    public CommunityController(CommunityService communities, Idempotency idempotency, Responses responses, ObjectMapper json) {
        this.communities = communities;
        this.idempotency = idempotency;
        this.responses = responses;
        this.json = json;
    }

    @GetMapping("/v1/communities")
    public ResponseEntity<Page<CommunitySummary>> list(@RequestParam(required = false) String city, @RequestParam(required = false) String q,
                                                       @RequestParam(required = false) String category, @RequestParam(required = false) String cursor,
                                                       @RequestParam(required = false) Integer limit, HttpServletRequest request) {
        return responses.publicGet(request, communities.list(Viewer.idOrNull(), city, q, category, cursor, limit));
    }

    @GetMapping("/v1/communities/{id}")
    public ResponseEntity<CommunityDetail> detail(@PathVariable UUID id, HttpServletRequest request) {
        return responses.publicGet(request, communities.detail(id, Viewer.idOrNull()));
    }

    @GetMapping("/v1/cities/{city}/communities/{slug}")
    public ResponseEntity<CommunityDetail> bySlug(@PathVariable String city, @PathVariable String slug, HttpServletRequest request) {
        return responses.publicGet(request, communities.detail(communities.resolve(city, slug), Viewer.idOrNull()));
    }

    @PostMapping("/v1/communities")
    public ResponseEntity<JsonNode> create(@RequestBody CommunityInput input, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        UUID user = Viewer.require();
        JsonNode result = idempotency.run(user, "community.create", key, JsonNode.class, () -> {
            Runnable guard = key == null || key.isBlank() ? () -> idempotency.guard(user, "community.create", input.name() + "|" + input.cityId()) : () -> { };
            UUID id = communities.create(user, input, guard);
            return json.valueToTree(communities.detail(id, user));
        });
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @PatchMapping("/v1/communities/{id}")
    public CommunityDetail update(@PathVariable UUID id, @RequestBody JsonNode body) {
        UUID user = Viewer.require();
        communities.update(user, id, Patch.of(body, CommunityService.PATCHABLE));
        return communities.detail(id, user);
    }

    @PutMapping("/v1/communities/{id}/membership")
    public Membership join(@PathVariable UUID id) {
        return communities.join(Viewer.require(), id);
    }

    @DeleteMapping("/v1/communities/{id}/membership")
    public ResponseEntity<Void> leave(@PathVariable UUID id) {
        communities.leave(Viewer.require(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/v1/communities/{id}/members")
    public Page<CommunityMember> members(@PathVariable UUID id, @RequestParam(required = false) String status, @RequestParam(required = false) String cursor,
                                         @RequestParam(required = false) Integer limit) {
        return communities.members(Viewer.require(), id, status, cursor, limit);
    }

    @PutMapping("/v1/communities/{id}/members/{userId}")
    public ResponseEntity<Void> changeMember(@PathVariable UUID id, @PathVariable UUID userId, @RequestBody MemberChange change) {
        communities.changeMember(Viewer.require(), id, userId, change.role(), change.status());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/v1/communities/{id}/posts")
    public Page<CommunityPost> posts(@PathVariable UUID id, @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        return communities.posts(Viewer.require(), id, cursor, limit);
    }

    @PostMapping("/v1/communities/{id}/posts")
    public ResponseEntity<JsonNode> post(@PathVariable UUID id, @RequestBody PostInput input,
                                         @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        UUID user = Viewer.require();
        JsonNode result = idempotency.run(user, "community.post:" + id, key, JsonNode.class, () -> {
            Runnable guard = key == null || key.isBlank()
                    ? () -> idempotency.guard(user, "community.post:" + id, input.body() + "|" + input.eventId() + "|" + input.imageId()) : () -> { };
            return json.valueToTree(communities.post(user, id, input, guard));
        });
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @DeleteMapping("/v1/communities/{id}/posts/{postId}")
    public ResponseEntity<Void> removePost(@PathVariable UUID id, @PathVariable UUID postId) {
        communities.removePost(Viewer.require(), id, postId);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/v1/communities/{id}/posts/{postId}/pin")
    public ResponseEntity<Void> pin(@PathVariable UUID id, @PathVariable UUID postId) {
        communities.pin(Viewer.require(), id, postId, true);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/v1/communities/{id}/posts/{postId}/pin")
    public ResponseEntity<Void> unpin(@PathVariable UUID id, @PathVariable UUID postId) {
        communities.pin(Viewer.require(), id, postId, false);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/v1/communities/{id}/events")
    public ResponseEntity<Page<EventCard>> events(@PathVariable UUID id, @RequestParam(required = false) String cursor,
                                                  @RequestParam(required = false) Integer limit, HttpServletRequest request) {
        return responses.publicGet(request, communities.events(Viewer.idOrNull(), id, cursor, limit));
    }

    @PostMapping("/v1/communities/{id}/events")
    public ResponseEntity<Void> attach(@PathVariable UUID id, @RequestBody EventAttach body) {
        communities.attachEvent(Viewer.require(), id, body.eventId());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/v1/communities/{id}/events/{eventId}")
    public ResponseEntity<Void> detach(@PathVariable UUID id, @PathVariable UUID eventId) {
        communities.detachEvent(Viewer.require(), id, eventId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/v1/communities/{id}/invitations")
    public InviteResult invite(@PathVariable UUID id, @RequestBody Invite body) {
        return communities.invite(Viewer.require(), id, body.userIds(), body.message());
    }

    @GetMapping("/v1/me/communities")
    public List<CommunitySummary> mine() {
        return communities.mine(Viewer.require());
    }
}
