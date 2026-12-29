package app.irlaround.api.seo;

import app.irlaround.api.events.PublicCache;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public, cache-friendly endpoints for the server-rendered web pages and search engines. */
@RestController
public class SeoController {
    private final SeoService seo;
    private final PublicCache cache;

    public SeoController(SeoService seo, PublicCache cache) {
        this.seo = seo;
        this.cache = cache;
    }

    @GetMapping("/v1/seo/sitemap")
    public ResponseEntity<String> sitemap(HttpServletRequest request, @RequestParam(required = false) String type, @RequestParam(required = false) Integer page) {
        return cache.respond(request, seo.sitemap(type, page), true, 300, 3600);
    }

    @GetMapping("/v1/seo/event/{city}/{slug}")
    public ResponseEntity<String> event(HttpServletRequest request, @PathVariable String city, @PathVariable String slug) {
        return cache.respond(request, seo.event(city, slug), true, 60, 600);
    }

    @GetMapping("/v1/seo/venue/{city}/{slug}")
    public ResponseEntity<String> venue(HttpServletRequest request, @PathVariable String city, @PathVariable String slug) {
        return cache.respond(request, seo.venue(city, slug), true, 60, 600);
    }
}
