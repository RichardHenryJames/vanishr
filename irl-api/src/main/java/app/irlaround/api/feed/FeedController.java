package app.irlaround.api.feed;

import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.PublicCache;
import app.irlaround.api.model.Dtos.HomeFeed;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class FeedController {
    private final HomeFeedService feed;
    private final CollectionService collections;
    private final EventAccess access;
    private final PublicCache cache;
    private final HomeFeedCache homeCache;

    public FeedController(HomeFeedService feed, CollectionService collections, EventAccess access, PublicCache cache, HomeFeedCache homeCache) {
        this.feed = feed;
        this.collections = collections;
        this.access = access;
        this.cache = cache;
        this.homeCache = homeCache;
    }

    @GetMapping("/v1/collections/{id}")
    public ResponseEntity<String> collection(HttpServletRequest request, @PathVariable UUID id, @RequestParam(required = false) Double lat,
                                             @RequestParam(required = false) Double lng) {
        return cache.respond(request, collections.get(id, access.caller(), lat, lng, Viewer.lang()), true);
    }

    /** Anonymous requests without coordinates are served from a short in-process cache; the ETag lets clients revalidate cheaply. */
    @GetMapping("/v1/cities/{slug}/home")
    public ResponseEntity<String> home(HttpServletRequest request, @PathVariable String slug, @RequestParam(required = false) Double lat,
                                       @RequestParam(required = false) Double lng, @RequestParam(required = false) Integer radiusKm,
                                       @RequestParam(required = false) Integer variant) {
        if (variant != null && (variant < 0 || variant >= HomeFeedService.VARIANTS)) throw ApiException.invalid("variant", "Use a number from 0 to 15.");
        Caller caller = access.caller();
        String lang = Viewer.lang();
        HomeFeed body = !caller.signedIn() && PublicCache.cacheable(request)
                ? homeCache.get(slug, lang, variant == null ? HomeFeedCache.DEFAULT_VARIANT : variant, () -> feed.home(slug, caller, null, null, null, variant, lang))
                : feed.home(slug, caller, lat, lng, radiusKm, variant, lang);
        return cache.respond(request, body, true);
    }
}
