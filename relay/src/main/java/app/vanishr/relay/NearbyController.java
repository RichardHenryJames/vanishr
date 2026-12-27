package app.vanishr.relay;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

import static app.vanishr.relay.RelayTypes.Actor;

@RestController
@RequestMapping("/nearby")
public class NearbyController {
    private final NearbyPeople nearby;
    private final RateLimiter rates;

    public NearbyController(NearbyPeople nearby, RateLimiter rates) { this.nearby = nearby; this.rates = rates; }

    @PutMapping("/profile")
    public NearbyPeople.Mine put(@AuthenticationPrincipal Actor actor, @Valid @RequestBody NearbyPeople.Update request) {
        return nearby.put(actor, request);
    }

    @GetMapping("/profile")
    public NearbyPeople.Mine mine(@AuthenticationPrincipal Actor actor) {
        return nearby.mine(actor.userId()).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "not_found"));
    }

    @DeleteMapping("/profile") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@AuthenticationPrincipal Actor actor) { nearby.remove(actor.userId()); }

    @GetMapping("/people")
    public List<NearbyPeople.Person> people(@AuthenticationPrincipal Actor actor, @RequestParam(defaultValue = "25") int radius) {
        return nearby.people(actor.userId(), radius);
    }

    @PostMapping("/waves/{userId}")
    public NearbyPeople.WaveResult wave(@AuthenticationPrincipal Actor actor, @PathVariable UUID userId) {
        return nearby.wave(actor, userId);
    }

    @GetMapping("/waves")
    public NearbyPeople.Inbox inbox(@AuthenticationPrincipal Actor actor) {
        rates.require("nearby-inbox:" + actor.userId(), 120, 3600);
        return nearby.inbox(actor.userId());
    }

    @DeleteMapping("/waves/{userId}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dismiss(@AuthenticationPrincipal Actor actor, @PathVariable UUID userId) { nearby.dismiss(actor.userId(), userId); }
}
