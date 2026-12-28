package app.irlaround.api.plans;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Idempotency;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.Invitation;
import app.irlaround.api.model.Dtos.PlanDetail;
import app.irlaround.api.model.Dtos.PlanPreview;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.plans.PlanService.InviteResult;
import app.irlaround.api.plans.PlanService.OptionInput;
import app.irlaround.api.plans.PlanService.PlanInput;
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
public class PlanController {
    public record VoteInput(List<UUID> optionIds) { }

    public record FinalizeInput(UUID optionId) { }

    public record InviteInput(List<UUID> userIds, String message) { }

    private final PlanService plans;
    private final InvitationService invitations;
    private final Idempotency idempotency;
    private final Responses responses;
    private final ObjectMapper json;

    public PlanController(PlanService plans, InvitationService invitations, Idempotency idempotency, Responses responses, ObjectMapper json) {
        this.plans = plans;
        this.invitations = invitations;
        this.idempotency = idempotency;
        this.responses = responses;
        this.json = json;
    }

    @PostMapping("/v1/plans")
    public ResponseEntity<JsonNode> create(@RequestBody PlanInput input, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        UUID user = Viewer.require();
        JsonNode result = idempotency.run(user, "plan.create", key, JsonNode.class, () -> {
            Runnable guard = key == null || key.isBlank() ? () -> idempotency.guard(user, "plan.create", input.title() + "|" + input.startsAt() + "|" + input.options()) : () -> { };
            UUID id = plans.create(user, input, guard);
            return json.valueToTree(plans.detail(id, user));
        });
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/v1/plans/{id}")
    public ResponseEntity<PlanDetail> get(@PathVariable UUID id) {
        return ResponseEntity.ok().header("Cache-Control", "private, no-store").body(plans.detail(id, Viewer.require()));
    }

    @PatchMapping("/v1/plans/{id}")
    public PlanDetail update(@PathVariable UUID id, @RequestBody JsonNode body) {
        UUID user = Viewer.require();
        plans.update(user, id, Patch.of(body, PlanService.PATCHABLE));
        return plans.detail(id, user);
    }

    @PostMapping("/v1/plans/{id}/options")
    public PlanDetail addOption(@PathVariable UUID id, @RequestBody OptionInput input) {
        UUID user = Viewer.require();
        plans.addOption(user, id, input);
        return plans.detail(id, user);
    }

    @DeleteMapping("/v1/plans/{id}/options/{optionId}")
    public PlanDetail removeOption(@PathVariable UUID id, @PathVariable UUID optionId) {
        UUID user = Viewer.require();
        plans.removeOption(user, id, optionId);
        return plans.detail(id, user);
    }

    @PutMapping("/v1/plans/{id}/votes")
    public PlanDetail vote(@PathVariable UUID id, @RequestBody VoteInput input) {
        UUID user = Viewer.require();
        plans.vote(user, id, input.optionIds());
        return plans.detail(id, user);
    }

    @PostMapping("/v1/plans/{id}/finalize")
    public PlanDetail finalizePlan(@PathVariable UUID id, @RequestBody FinalizeInput input) {
        UUID user = Viewer.require();
        plans.finalizePlan(user, id, input.optionId());
        return plans.detail(id, user);
    }

    @PostMapping("/v1/plans/{id}/cancel")
    public PlanDetail cancel(@PathVariable UUID id) {
        UUID user = Viewer.require();
        plans.cancel(user, id);
        return plans.detail(id, user);
    }

    @PostMapping("/v1/plans/{id}/complete")
    public PlanDetail complete(@PathVariable UUID id) {
        UUID user = Viewer.require();
        plans.complete(user, id);
        return plans.detail(id, user);
    }

    @DeleteMapping("/v1/plans/{id}/membership")
    public ResponseEntity<Void> leave(@PathVariable UUID id) {
        plans.leave(Viewer.require(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/v1/plans/{id}/invitations")
    public InviteResult invite(@PathVariable UUID id, @RequestBody InviteInput input) {
        return plans.invite(Viewer.require(), id, input.userIds(), input.message());
    }

    @PostMapping("/v1/plans/{id}/share-token/rotate")
    public PlanDetail rotate(@PathVariable UUID id) {
        UUID user = Viewer.require();
        plans.rotateToken(user, id);
        return plans.detail(id, user);
    }

    @GetMapping("/v1/plans/shared/{token}")
    public ResponseEntity<PlanPreview> preview(@PathVariable String token, HttpServletRequest request) {
        return responses.publicGet(request, plans.preview(token, Viewer.idOrNull()));
    }

    @PostMapping("/v1/plans/shared/{token}/join")
    public PlanDetail join(@PathVariable String token) {
        UUID user = Viewer.require();
        UUID id = plans.joinByLink(user, token);
        return plans.detail(id, user);
    }

    @GetMapping("/v1/me/plans")
    public ResponseEntity<Page<PlanSummary>> mine(@RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok().header("Cache-Control", "private, no-store").body(plans.mine(Viewer.require(), cursor, limit));
    }

    @GetMapping("/v1/me/invitations")
    public ResponseEntity<Page<Invitation>> invitations(@RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok().header("Cache-Control", "private, no-store").body(invitations.list(Viewer.require(), cursor, limit));
    }

    @PostMapping("/v1/invitations/{id}/accept")
    public ResponseEntity<Void> accept(@PathVariable UUID id) {
        invitations.answer(Viewer.require(), id, true);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/v1/invitations/{id}/decline")
    public ResponseEntity<Void> decline(@PathVariable UUID id) {
        invitations.answer(Viewer.require(), id, false);
        return ResponseEntity.noContent().build();
    }
}
