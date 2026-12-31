package app.irlaround.api.venues;

import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Ellipse2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import app.irlaround.api.common.Db;
import app.irlaround.api.media.MediaController;
import app.irlaround.api.media.PhotoLicence;
import app.irlaround.api.security.Tokens;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Cover images for demo content: the category photos listed in data/photos/manifest.json when it exists (stored with their attribution through
 * {@link MediaController#store}), otherwise neutral generated covers in the category colour. Nothing here is stock photography.
 */
@Component
public class DemoCovers {
    private static final Logger log = LoggerFactory.getLogger(DemoCovers.class);
    private final Db db;
    private final MediaController media;
    private final ObjectMapper json;
    private final Map<String, List<UUID>> photos = new HashMap<>();
    private final Map<String, UUID> generated = new HashMap<>();
    private boolean photosLoaded;

    public DemoCovers(Db db, MediaController media, ObjectMapper json) {
        this.db = db;
        this.media = media;
        this.json = json;
    }

    /** A cover for the category: a photo from the manifest (rotating with {@code index}) or the generated cover. */
    public UUID coverFor(String categoryId, String colorHex, UUID owner, int index) {
        loadPhotos(owner);
        List<UUID> pool = photos.get(categoryId);
        if (pool != null && !pool.isEmpty()) return pool.get(Math.floorMod(index, pool.size()));
        List<UUID> any = photos.getOrDefault("*", List.of());
        if (!any.isEmpty()) return any.get(Math.floorMod(index, any.size()));
        return generated.computeIfAbsent(categoryId, id -> store(owner, generate(colorHex, id.hashCode()), "Sample cover", null));
    }

    private UUID store(UUID owner, byte[] data, String alt, String attribution) {
        String sha = HexFormat.of().formatHex(Tokens.sha256(data));
        var existing = db.one("SELECT id FROM irl.media_assets WHERE owner_id = :o AND sha256 = :s AND status = 'ready'", Db.p("o", owner, "s", sha), (rs, i) -> Db.uuid(rs, "id"));
        if (existing.isPresent()) return existing.get();
        try {
            return media.store(owner, data, sha, alt, attribution).id();
        } catch (IOException e) {
            throw new IllegalStateException("Could not store a demo image");
        }
    }

    private void loadPhotos(UUID owner) {
        if (photosLoaded) return;
        photosLoaded = true;
        Path manifest = Path.of(System.getProperty("irl.demo.photos", "data/photos/manifest.json"));
        if (!Files.isRegularFile(manifest)) return;
        try {
            JsonNode root = json.readTree(Files.readString(manifest));
            JsonNode list = root.isArray() ? root : root.path("photos").isArray() ? root.path("photos") : root.path("items").isArray() ? root.path("items") : root.path("images");
            Path base = manifest.toAbsolutePath().getParent();
            for (JsonNode item : list) {
                // a photo of one real place must never illustrate an invented venue or event
                if ("place".equals(item.path("kind").asText())) continue;
                String file = first(item, "file", "path", "filename");
                String credit = first(item, "attributionText", "attribution", "credit");
                if (file == null || credit == null) continue;
                Path path = base.resolve(file).normalize();
                if (!path.startsWith(base) || !Files.isRegularFile(path) || Files.size(path) > 5L * 1024 * 1024) continue;
                String alt = first(item, "alt", "title", "description");
                UUID id;
                try {
                    id = store(owner, Files.readAllBytes(path), alt, credit);
                    PhotoLicence.of(item).apply(db, id);
                } catch (RuntimeException e) {
                    continue;
                }
                String category = first(item, "category", "categoryId");
                photos.computeIfAbsent(category == null ? "*" : category.toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(id);
                if (item.path("categories").isArray()) for (JsonNode c : item.path("categories")) photos.computeIfAbsent(c.asText().toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(id);
            }
        } catch (IOException | RuntimeException e) {
            log.warn("The demo photo manifest could not be used: {}", e.getClass().getSimpleName());
        }
    }

    private static String first(JsonNode node, String... names) {
        for (String name : names) {
            JsonNode value = node.get(name);
            if (value != null && value.isTextual() && !value.asText().isBlank()) return value.asText().strip();
        }
        return null;
    }

    /** A 1200 x 800 PNG: a diagonal gradient of the category colour with soft ivory circles. Deterministic for the same input. */
    static byte[] generate(String colorHex, long seed) {
        Color base = Color.decode(colorHex);
        Color dark = new Color(Math.max(0, base.getRed() - 70), Math.max(0, base.getGreen() - 70), Math.max(0, base.getBlue() - 70));
        BufferedImage image = new BufferedImage(1200, 800, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setPaint(new GradientPaint(0, 0, base, 1200, 800, dark));
            g.fillRect(0, 0, 1200, 800);
            java.util.Random random = new java.util.Random(seed);
            for (int i = 0; i < 6; i++) {
                int d = 160 + random.nextInt(340);
                g.setColor(new Color(255, 250, 240, 24 + random.nextInt(34)));
                g.fill(new Ellipse2D.Double(random.nextInt(1200) - d / 2.0, random.nextInt(800) - d / 2.0, d, d));
            }
        } finally {
            g.dispose();
        }
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Could not draw a demo cover");
        }
    }
}
