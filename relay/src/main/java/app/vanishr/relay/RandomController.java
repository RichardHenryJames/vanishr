package app.vanishr.relay;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

import static app.vanishr.relay.RelayTypes.Actor;

@RestController
@RequestMapping("/random")
public class RandomController {
    private final RandomChat random;

    public RandomController(RandomChat random) { this.random = random; }

    @PostMapping("/next")
    public RandomChat.State next(@AuthenticationPrincipal Actor actor, @Valid @RequestBody RandomChat.Search request) {
        return random.next(actor, request);
    }

    @GetMapping("/waiting")
    public RandomChat.State waiting(@AuthenticationPrincipal Actor actor) { return random.waiting(actor); }

    @DeleteMapping("/waiting") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void stop(@AuthenticationPrincipal Actor actor) { random.stop(actor); }

    @GetMapping("/sessions/{id}")
    public RandomChat.State state(@AuthenticationPrincipal Actor actor, @PathVariable UUID id) { return random.state(actor, id); }

    @PostMapping("/sessions/{id}/ready")
    public RandomChat.State ready(@AuthenticationPrincipal Actor actor, @PathVariable UUID id) { return random.ready(actor, id); }

    @PostMapping("/sessions/{id}/keep")
    public RandomChat.State keep(@AuthenticationPrincipal Actor actor, @PathVariable UUID id) { return random.keep(actor, id); }

    @DeleteMapping("/sessions/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void end(@AuthenticationPrincipal Actor actor, @PathVariable UUID id) { random.end(actor, id); }
}
