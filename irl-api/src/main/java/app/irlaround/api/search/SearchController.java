package app.irlaround.api.search;

import java.util.List;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.PublicCache;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** GET /v1/search, GET /v1/search/suggest and the signed-in user's search history. */
@RestController
public class SearchController {
    private final SearchService search;
    private final EventAccess access;
    private final PublicCache cache;
    private final RateLimits limits;

    public SearchController(SearchService search, EventAccess access, PublicCache cache, RateLimits limits) {
        this.search = search;
        this.access = access;
        this.cache = cache;
        this.limits = limits;
    }

    @GetMapping("/v1/search")
    public ResponseEntity<String> search(HttpServletRequest request, @RequestParam(required = false) String q, @RequestParam(required = false) String city,
                                         @RequestParam(required = false) String types, @RequestParam(required = false) Double lat,
                                         @RequestParam(required = false) Double lng, @RequestParam(required = false) Integer limit) {
        limits.require("search:" + PublicCache.client(request), 60, 60);
        return cache.respond(request, search.search(access.caller(), q, city, types, lat, lng, limit, Viewer.lang()), false);
    }

    @GetMapping("/v1/search/suggest")
    public ResponseEntity<String> suggest(HttpServletRequest request, @RequestParam(required = false) String q, @RequestParam(required = false) String city) {
        limits.require("search:" + PublicCache.client(request), 60, 60);
        return cache.respond(request, search.suggest(access.caller(), q, city, Viewer.lang()), false);
    }

    @GetMapping("/v1/me/search-history")
    public List<String> history() {
        return search.history(Viewer.require());
    }

    @DeleteMapping("/v1/me/search-history")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clear() {
        search.clearHistory(Viewer.require());
    }

    @DeleteMapping("/v1/me/search-history/{query}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable String query) {
        search.removeFromHistory(Viewer.require(), query);
    }
}
