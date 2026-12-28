package app.irlaround.api.social;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.UserProfile;
import app.irlaround.api.model.Dtos.UserSummary;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Profiles, follows, follow requests and blocks. */
@RestController
public class SocialController {
    private final SocialService social;
    private final ProfileService profiles;
    private final Responses responses;

    public SocialController(SocialService social, ProfileService profiles, Responses responses) {
        this.social = social;
        this.profiles = profiles;
        this.responses = responses;
    }

    @GetMapping("/v1/users/{usernameOrId}")
    public ResponseEntity<UserProfile> profile(@PathVariable String usernameOrId, HttpServletRequest request) {
        return responses.publicGet(request, profiles.profile(Viewer.idOrNull(), usernameOrId));
    }

    @GetMapping("/v1/users/{id}/followers")
    public ResponseEntity<Page<UserSummary>> followers(@PathVariable String id, @RequestParam(required = false) String cursor,
                                                       @RequestParam(required = false) Integer limit, HttpServletRequest request) {
        return responses.publicGet(request, social.list(Viewer.idOrNull(), social.resolve(id), true, cursor, limit));
    }

    @GetMapping("/v1/users/{id}/following")
    public ResponseEntity<Page<UserSummary>> following(@PathVariable String id, @RequestParam(required = false) String cursor,
                                                       @RequestParam(required = false) Integer limit, HttpServletRequest request) {
        return responses.publicGet(request, social.list(Viewer.idOrNull(), social.resolve(id), false, cursor, limit));
    }

    @PutMapping("/v1/users/{id}/follow")
    public SocialService.FollowResult follow(@PathVariable UUID id) {
        return social.follow(Viewer.require(), id);
    }

    @DeleteMapping("/v1/users/{id}/follow")
    public ResponseEntity<Void> unfollow(@PathVariable UUID id) {
        social.unfollow(Viewer.require(), id);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/v1/users/{id}/block")
    public ResponseEntity<Void> block(@PathVariable UUID id) {
        social.block(Viewer.require(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/v1/users/{id}/block")
    public ResponseEntity<Void> unblock(@PathVariable UUID id) {
        social.unblock(Viewer.require(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/v1/me/follow-requests")
    public List<UserSummary> followRequests() {
        return social.followRequests(Viewer.require());
    }

    @PostMapping("/v1/me/follow-requests/{userId}/accept")
    public ResponseEntity<Void> accept(@PathVariable UUID userId) {
        social.answerFollowRequest(Viewer.require(), userId, true);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/v1/me/follow-requests/{userId}/decline")
    public ResponseEntity<Void> decline(@PathVariable UUID userId) {
        social.answerFollowRequest(Viewer.require(), userId, false);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/v1/me/blocks")
    public List<UserSummary> blocks() {
        return social.blocks(Viewer.require());
    }
}
