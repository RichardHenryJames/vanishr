package app.irlaround.api.ota;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/**
 * Files of the update server on local disk, named only by the lowercase hex SHA-256 of their content (ab/cd/abcd...), so a request or an
 * uploaded name can never select a path. Uploads are staged under tmp/ and moved into place atomically.
 */
@OtaComponent
public class OtaStore {
    private final Path root;
    private final Path assets;
    private final Path staging;

    public OtaStore(OtaProperties properties) throws IOException {
        this.root = Path.of(properties.directory()).toAbsolutePath().normalize();
        this.assets = root.resolve("assets");
        this.staging = root.resolve("tmp");
        Files.createDirectories(assets);
        Files.createDirectories(staging);
    }

    Path root() { return root; }

    Path newStagingDirectory() throws IOException {
        return Files.createTempDirectory(staging, "upload-");
    }

    /** Resolves a stored relative path (validated by the database check and OtaHashes) and refuses anything outside the asset directory. */
    Path resolve(String relativePath) {
        if (!relativePath.matches("[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{64}")) throw new IllegalArgumentException("Not a content-addressed path");
        Path file = assets.resolve(relativePath).normalize();
        if (!file.startsWith(assets)) throw new IllegalArgumentException("Path escapes the asset directory");
        return file;
    }

    boolean exists(String relativePath) {
        return Files.isRegularFile(resolve(relativePath));
    }

    /** Moves a staged file to its content-addressed place. An existing file with the same name has the same bytes, so replacing it is harmless. */
    void place(Path staged, String relativePath) throws IOException {
        Path target = resolve(relativePath);
        Files.createDirectories(target.getParent());
        try {
            Files.move(staged, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (java.nio.file.AtomicMoveNotSupportedException e) {
            Files.move(staged, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    void delete(String relativePath) throws IOException {
        Files.deleteIfExists(resolve(relativePath));
    }

    long freeBytes() throws IOException {
        return Files.getFileStore(root).getUsableSpace();
    }

    /** Relative paths of every stored asset file, for the orphan sweep. */
    List<String> listAssetFiles() throws IOException {
        List<String> found = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(assets, 3)) {
            walk.filter(Files::isRegularFile).forEach(p -> found.add(assets.relativize(p).toString().replace('\\', '/')));
        }
        return found;
    }

    void deleteTree(Path directory) {
        if (directory == null || !Files.exists(directory)) return;
        try (Stream<Path> walk = Files.walk(directory)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        } catch (IOException ignored) {
            // best effort; the periodic sweep retries
        }
    }

    /** Removes staging directories left by interrupted uploads. */
    int sweepStaging(Duration olderThan) {
        int removed = 0;
        Instant limit = Instant.now().minus(olderThan);
        try (Stream<Path> children = Files.list(staging)) {
            for (Path child : children.toList()) {
                if (Files.getLastModifiedTime(child).toInstant().isBefore(limit)) {
                    deleteTree(child);
                    removed++;
                }
            }
        } catch (IOException ignored) {
            // best effort
        }
        return removed;
    }

    /** True when the asset directory accepts new files (used by the health check). */
    boolean writable() {
        try {
            Path probe = Files.createTempFile(staging, "probe-", ".tmp");
            Files.delete(probe);
            return true;
        } catch (IOException e) {
            return false;
        }
    }
}
