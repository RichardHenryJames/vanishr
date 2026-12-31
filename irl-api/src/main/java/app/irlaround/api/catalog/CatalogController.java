package app.irlaround.api.catalog;

import java.util.List;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.City;
import app.irlaround.api.model.Dtos.Meta;
import app.irlaround.api.security.IrlSecurity;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;

/** Public reference data. Cached for five minutes by clients and CDNs (privately when signed in); revalidated with a strong ETag. */
@RestController
public class CatalogController {
    static final String CACHE = "public, max-age=300";
    private static final String PRIVATE_CACHE = "private, max-age=300";
    private static final String VARY = "Authorization, Accept-Language";

    public record WaitlistRequest(String email) { }

    private final CatalogService catalog;
    private final Waitlist waitlist;
    private final RateLimits limits;

    public CatalogController(CatalogService catalog, Waitlist waitlist, RateLimits limits) {
        this.catalog = catalog;
        this.waitlist = waitlist;
        this.limits = limits;
    }

    @GetMapping("/v1/meta")
    Meta meta(WebRequest request, HttpServletResponse response) {
        var snapshot = catalog.snapshot(Viewer.lang());
        cacheable(request, response);
        return request.checkNotModified(snapshot.metaEtag()) ? null : snapshot.meta();
    }

    @GetMapping("/v1/cities")
    List<City> cities(WebRequest request, HttpServletResponse response) {
        var snapshot = catalog.snapshot(Viewer.lang());
        cacheable(request, response);
        return request.checkNotModified(snapshot.citiesEtag()) ? null : snapshot.cities();
    }

    @GetMapping("/v1/cities/{slug}")
    City city(@PathVariable String slug, WebRequest request, HttpServletResponse response) {
        City city = catalog.city(slug, Viewer.lang()).orElseThrow(ApiException::notFound);
        cacheable(request, response);
        return request.checkNotModified(catalog.etag(city)) ? null : city;
    }

    @PostMapping("/v1/cities/{slug}/waitlist")
    ResponseEntity<Void> join(@PathVariable String slug, @RequestBody WaitlistRequest body, HttpServletRequest request) {
        limits.require("waitlist:" + IrlSecurity.clientKey(request), 5, 3600);
        waitlist.join(slug, body.email());
        return ResponseEntity.noContent().header(HttpHeaders.CACHE_CONTROL, "no-store").build();
    }

    private static void cacheable(WebRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, request.getHeader(HttpHeaders.AUTHORIZATION) == null ? CACHE : PRIVATE_CACHE);
        response.setHeader(HttpHeaders.VARY, VARY);
    }
}
