package app.irlaround.api.media;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.events.PublicCache;
import app.irlaround.api.model.Dtos.ImageRef;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /v1/credits/photos: the author, licence and source of every third-party library photo (one entry per source page), for the
 * credits page. The list only changes with a new photo manifest, so anonymous responses are cached for a day.
 */
@RestController
public class CreditsController {
    public record PhotoCredit(UUID id, String author, String license, String licenseUrl, String sourceUrl, String alt, String thumbnailUrl) { }

    private final Db db;
    private final Images images;
    private final PublicCache cache;

    public CreditsController(Db db, Images images, PublicCache cache) {
        this.db = db;
        this.images = images;
        this.cache = cache;
    }

    @GetMapping("/v1/credits/photos")
    public ResponseEntity<String> photos(HttpServletRequest request, @RequestParam(required = false) String cursor,
                                         @RequestParam(required = false) Integer limit) {
        int size = Cursors.limit(limit);
        List<PhotoCredit> rows = db.list("SELECT DISTINCT ON (m.source_url) m.author, " + Images.columns("m", "photo") + " FROM irl.media_assets m "
                        + "WHERE m.source_url > :after AND m.status = 'ready' ORDER BY m.source_url, m.created_at, m.id LIMIT " + (size + 1),
                Db.p("after", Cursors.decodeText(cursor)), (rs, i) -> {
                    ImageRef photo = images.read(rs, "photo");
                    // read from the row: references to library photos carry no credit themselves (Images)
                    return new PhotoCredit(photo.id(), rs.getString("author"), rs.getString("photo_license"), rs.getString("photo_license_url"),
                            rs.getString("photo_source_url"), photo.alt(), photo.urls().get("sm"));
                });
        return cache.respond(request, Cursors.page(rows, size, r -> Cursors.encodeText(r.sourceUrl()), shown -> shown), true, 86_400, 604_800);
    }
}
