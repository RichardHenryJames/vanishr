package app.irlaround.api.media;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Duration;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.security.Tokens;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Image upload and serving. Files live on the server's own disk (no extra storage cost); see docs/irl/COSTS.md. */
@RestController
public class MediaController {
    private static final int MAX_BYTES = 5 * 1024 * 1024;
    private static final Pattern KEY = Pattern.compile("[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}-(sm|md|lg)\\.jpg");

    private final Db db;
    private final Images images;
    private final ObjectMapper json;
    private final RateLimits limits;
    private final Clock clock;
    private final Path root;
    private final Semaphore processing = new Semaphore(1);

    public MediaController(Db db, Images images, ObjectMapper json, RateLimits limits, Clock clock, IrlProperties properties) {
        this.db = db;
        this.images = images;
        this.json = json;
        this.limits = limits;
        this.clock = clock;
        this.root = Path.of(properties.media().directory()).toAbsolutePath().normalize();
    }

    @PutMapping(path = "/v1/uploads/images", consumes = {MediaType.IMAGE_JPEG_VALUE, MediaType.IMAGE_PNG_VALUE})
    public ImageRef upload(HttpServletRequest request, @RequestParam(required = false) String alt) throws IOException {
        UUID user = Viewer.require();
        limits.require("upload:" + user, 30, 3600);
        byte[] data;
        try (InputStream body = request.getInputStream()) {
            data = body.readNBytes(MAX_BYTES + 1);
        } catch (IOException e) {
            throw ApiException.tooLarge("Use an image under 5 MB.");
        }
        if (data.length > MAX_BYTES) throw ApiException.tooLarge("Use an image under 5 MB.");
        String sha = HexFormat.of().formatHex(Tokens.sha256(data));
        var existing = db.one("SELECT id FROM irl.media_assets WHERE owner_id = :owner AND sha256 = :sha AND status = 'ready'",
                Db.p("owner", user, "sha", sha), (rs, i) -> Db.uuid(rs, "id"));
        if (existing.isPresent()) return images.one(existing.get());
        return store(user, data, sha, Text.clean(alt), null);
    }

    /** Also used by the demo seeder and imports. */
    public ImageRef store(UUID owner, byte[] data, String sha, String alt, String attribution) throws IOException {
        ImageProcessor.Processed processed;
        try {
            if (!processing.tryAcquire(20, TimeUnit.SECONDS)) throw ApiException.unavailable("Image processing is busy. Try again.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw ApiException.unavailable("Image processing was interrupted.");
        }
        try {
            processed = ImageProcessor.process(data);
        } finally {
            processing.release();
        }
        UUID id = UUID.randomUUID();
        ZonedDateTime now = clock.instant().atZone(ZoneOffset.UTC);
        String prefix = String.format("%04d/%02d/%s", now.getYear(), now.getMonthValue(), id);
        Map<String, String> keys = new LinkedHashMap<>();
        int bytes = 0;
        for (var variant : processed.variants().entrySet()) {
            String key = prefix + "-" + variant.getKey() + ".jpg";
            write(key, variant.getValue());
            keys.put(variant.getKey(), key);
            bytes += variant.getValue().length;
        }
        db.update("INSERT INTO irl.media_assets (id, owner_id, width, height, bytes, sha256, dominant_color, object_keys, alt_text, attribution) "
                        + "VALUES (:id, :owner, :w, :h, :bytes, :sha, :color, cast(:keys AS jsonb), :alt, :credit)",
                Db.p("id", id, "owner", owner, "w", processed.width(), "h", processed.height(), "bytes", bytes, "sha", sha,
                        "color", processed.color(), "keys", json.writeValueAsString(keys),
                        "alt", alt == null ? null : alt.substring(0, Math.min(200, alt.length())), "credit", attribution));
        return images.one(id);
    }

    @GetMapping("/v1/media/{year}/{month}/{name}")
    public ResponseEntity<Resource> serve(@PathVariable String year, @PathVariable String month, @PathVariable String name) {
        String key = year + "/" + month + "/" + name;
        if (!KEY.matcher(key).matches()) throw ApiException.notFound();
        Path file = root.resolve(key).normalize();
        if (!file.startsWith(root) || !Files.isRegularFile(file)) throw ApiException.notFound();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                .header("Cross-Origin-Resource-Policy", "cross-origin")
                .contentType(MediaType.IMAGE_JPEG)
                .body(new FileSystemResource(file));
    }

    private void write(String key, byte[] data) throws IOException {
        Path target = root.resolve(key).normalize();
        Files.createDirectories(target.getParent());
        Path temporary = Files.createTempFile(target.getParent(), "upload", ".tmp");
        Files.write(temporary, data);
        Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }
}
