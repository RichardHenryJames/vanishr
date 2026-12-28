package app.irlaround.api.feed;

import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.PublicCache;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class FeedController {
    private final HomeFeedService feed;
    private final EventAccess access;
    private final PublicCache cache;

    public FeedController(HomeFeedService feed, EventAccess access, PublicCache cache) {
        this.feed = feed;
        this.access = access;
        this.cache = cache;
    }

    @GetMapping("/v1/cities/{slug}/home")
    public ResponseEntity<String> home(HttpServletRequest request, @PathVariable String slug, @RequestParam(required = false) Double lat,
                                       @RequestParam(required = false) Double lng, @RequestParam(required = false) Integer radiusKm) {
        return cache.respond(request, feed.home(slug, access.caller(), lat, lng, radiusKm, Viewer.lang()), false);
    }
}
