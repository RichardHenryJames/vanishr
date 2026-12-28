package app.irlaround.api.ota;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import app.irlaround.api.common.Db;
import app.irlaround.api.ota.OtaModels.Asset;
import app.irlaround.api.ota.OtaModels.PlannedAsset;
import app.irlaround.api.ota.OtaModels.PlannedRelease;
import app.irlaround.api.ota.OtaModels.Release;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Releases and assets in PostgreSQL plus an in-memory snapshot of the active release of every target (what the manifest endpoint serves).
 * Every write is one transaction under one lock: a JVM lock (files are moved while it is held) and a database advisory lock (a second
 * instance). The snapshot is dropped after each write and reloaded on demand, and at the latest after a minute.
 */
@OtaComponent
public class OtaReleases {
    private static final Logger log = LoggerFactory.getLogger(OtaReleases.class);
    private static final long ADVISORY_LOCK = 0x4f5441_5245_4c53L;
    private static final long SNAPSHOT_TTL_MILLIS = 60_000;
    private static final String COLUMNS = "id, group_id, kind, runtime_version, platform, channel, message, git_commit, created_at, created_by, "
            + "manifest::text AS manifest, launch_asset_hash, status, size_bytes, source_release_id, rolled_back_at";

    private final Db db;
    private final OtaStore store;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final java.util.concurrent.locks.ReentrantLock lock = new java.util.concurrent.locks.ReentrantLock();
    private final AtomicLong version = new AtomicLong();
    private volatile Snapshot snapshot;

    public OtaReleases(Db db, OtaStore store, Clock clock, PlatformTransactionManager transactions) {
        this.db = db;
        this.store = store;
        this.clock = clock;
        this.tx = new TransactionTemplate(transactions);
    }

    /** The active release per target at one moment, with a cache for what was rendered from them. */
    static final class Snapshot {
        final long loadedAtMillis;
        final Map<String, Release> active;
        final ConcurrentHashMap<String, Object> rendered = new ConcurrentHashMap<>();

        Snapshot(long loadedAtMillis, Map<String, Release> active) {
            this.loadedAtMillis = loadedAtMillis;
            this.active = active;
        }
    }

    static String targetKey(String runtimeVersion, String platform, String channel) {
        return runtimeVersion + '\u0000' + platform + '\u0000' + channel;
    }

    Snapshot snapshot() {
        Snapshot current = snapshot;
        if (current != null && clock.millis() - current.loadedAtMillis <= SNAPSHOT_TTL_MILLIS) return current;
        long seen = version.get();
        List<Release> active = db.list("SELECT " + COLUMNS + " FROM irl.ota_releases WHERE status = 'active'", Db.p(), RELEASE);
        Map<String, Release> map = new HashMap<>();
        for (Release release : active) map.put(targetKey(release.runtimeVersion(), release.platform(), release.channel()), release);
        Snapshot loaded = new Snapshot(clock.millis(), Map.copyOf(map));
        if (version.get() == seen) snapshot = loaded;
        return loaded;
    }

    void invalidate() {
        version.incrementAndGet();
        snapshot = null;
    }

    Optional<Release> find(UUID id) {
        return db.one("SELECT " + COLUMNS + " FROM irl.ota_releases WHERE id = :id", Db.p("id", id), RELEASE);
    }

    List<Release> list(String runtime, String platform, String channel, String status, int limit) {
        StringBuilder sql = new StringBuilder("SELECT " + COLUMNS + " FROM irl.ota_releases WHERE true");
        MapSqlParameterSource params = Db.p("limit", limit);
        if (runtime != null) { sql.append(" AND runtime_version = :runtime"); params.addValue("runtime", runtime); }
        if (platform != null) { sql.append(" AND platform = :platform"); params.addValue("platform", platform); }
        if (channel != null) { sql.append(" AND channel = :channel"); params.addValue("channel", channel); }
        if (status != null) { sql.append(" AND status = :status"); params.addValue("status", status); }
        sql.append(" ORDER BY created_at DESC, id LIMIT :limit");
        return db.list(sql.toString(), params, RELEASE);
    }

    Optional<Asset> asset(String hash) {
        return db.one("SELECT hash, content_type, file_extension, size_bytes, path FROM irl.ota_assets WHERE hash = :hash", Db.p("hash", hash),
                (rs, i) -> new Asset(rs.getString("hash"), rs.getString("content_type"), rs.getString("file_extension"),
                        rs.getLong("size_bytes"), rs.getString("path")));
    }

    long assetBytes() {
        return db.count("SELECT coalesce(sum(size_bytes), 0) FROM irl.ota_assets", Db.p());
    }

    long activeCount() {
        return db.count("SELECT count(*) FROM irl.ota_releases WHERE status = 'active'", Db.p());
    }

    /** How many of these asset hashes are already stored (statistics for the publish response only). */
    long existingAssets(Set<String> hashes) {
        if (hashes.isEmpty()) return 0;
        return db.count("SELECT count(*) FROM irl.ota_assets WHERE hash IN (:hashes)", Db.p("hashes", List.copyOf(hashes)));
    }

    boolean databaseReachable() {
        try {
            return db.count("SELECT 1", Db.p()) == 1;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Runs the body under the write lock, outside any transaction. */
    <T> T exclusive(Supplier<T> body) {
        lock.lock();
        try {
            return body.get();
        } finally {
            lock.unlock();
        }
    }

    /** Runs the body in one transaction holding both locks. The snapshot is dropped afterwards, also when the body failed. */
    <T> T write(Supplier<T> body) {
        return exclusive(() -> {
            try {
                return tx.execute(status -> {
                    db.count("SELECT count(*) FROM (SELECT pg_advisory_xact_lock(:key)) locked", Db.p("key", ADVISORY_LOCK));
                    return body.get();
                });
            } finally {
                invalidate();
            }
        });
    }

    /** Metadata common to the releases of one publish. */
    record PublishMeta(String runtimeVersion, String channel, String message, String gitCommit, String createdBy) { }

    /** Stores new assets (moving the staged files into place), supersedes the active releases of the targets and inserts the new ones. */
    List<Release> publish(PublishMeta meta, List<PlannedRelease> plans) {
        return write(() -> {
            UUID group = UUID.randomUUID();
            Instant now = clock.instant().truncatedTo(ChronoUnit.MILLIS);
            Set<String> handled = new HashSet<>();
            List<Release> created = new ArrayList<>();
            for (PlannedRelease plan : plans) {
                for (PlannedAsset asset : plan.assets()) {
                    String hash = asset.staged().sha256();
                    if (handled.add(hash)) storeAsset(asset);
                }
                UUID id = UUID.randomUUID();
                Instant createdAt = nextTimestamp(meta.runtimeVersion(), plan.platform(), meta.channel(), now);
                supersedeActive(meta.runtimeVersion(), plan.platform(), meta.channel());
                String launchHash = plan.assets().stream().filter(PlannedAsset::launch).findFirst().orElseThrow().staged().sha256();
                insertRelease(id, group, "update", meta.runtimeVersion(), plan.platform(), meta.channel(), meta.message(), meta.gitCommit(),
                        createdAt, meta.createdBy(), plan.manifest(), launchHash, plan.sizeBytes(), null);
                Set<String> hashes = new HashSet<>();
                for (PlannedAsset asset : plan.assets()) hashes.add(asset.staged().sha256());
                linkAssets(id, hashes);
                created.add(find(id).orElseThrow());
            }
            return created;
        });
    }

    private void storeAsset(PlannedAsset asset) {
        String hash = asset.staged().sha256();
        String path = OtaHashes.relativePath(hash);
        int inserted = db.update("INSERT INTO irl.ota_assets (hash, content_type, file_extension, size_bytes, path) "
                        + "VALUES (:hash, :type, :ext, :size, :path) ON CONFLICT (hash) DO NOTHING",
                Db.p("hash", hash, "type", asset.contentType(), "ext", asset.fileExtension(), "size", asset.staged().size(), "path", path));
        try {
            // A row without a file (a failed earlier commit or a lost file) is repaired from the staged copy.
            if (inserted == 1 || !store.exists(path)) store.place(asset.staged().file(), path);
        } catch (IOException e) {
            throw new IllegalStateException("Could not store an update asset", e);
        }
    }

    private Instant nextTimestamp(String runtime, String platform, String channel, Instant now) {
        Optional<Instant> latest = db.one("SELECT max(created_at) AS latest FROM irl.ota_releases "
                        + "WHERE runtime_version = :r AND platform = :p AND channel = :c",
                Db.p("r", runtime, "p", platform, "c", channel), (rs, i) -> Db.instant(rs, "latest"));
        // Clients order updates by this time, so it must strictly increase per target even if the clock repeats or steps back.
        return latest.isPresent() && !now.isAfter(latest.get()) ? latest.get().plusMillis(1) : now;
    }

    private void supersedeActive(String runtime, String platform, String channel) {
        db.update("UPDATE irl.ota_releases SET status = 'superseded' WHERE runtime_version = :r AND platform = :p AND channel = :c AND status = 'active'",
                Db.p("r", runtime, "p", platform, "c", channel));
    }

    private void insertRelease(UUID id, UUID group, String kind, String runtime, String platform, String channel, String message, String commit,
                               Instant createdAt, String createdBy, JsonNode manifest, String launchHash, long size, UUID source) {
        String manifestJson;
        try {
            manifestJson = manifest == null ? null : OtaJson.MAPPER.writeValueAsString(manifest);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        db.update("INSERT INTO irl.ota_releases (id, group_id, kind, runtime_version, platform, channel, message, git_commit, created_at, created_by, "
                        + "manifest, launch_asset_hash, status, size_bytes, source_release_id) "
                        + "VALUES (:id, :group, :kind, :runtime, :platform, :channel, :message, :commit, :createdAt, :by, cast(:manifest AS jsonb), "
                        + ":launch, 'active', :size, :source)",
                Db.p("id", id, "group", group, "kind", kind, "runtime", runtime, "platform", platform, "channel", channel, "message", message,
                        "commit", commit, "createdAt", createdAt, "by", createdBy, "manifest", manifestJson, "launch", launchHash,
                        "size", size, "source", source));
    }

    private void linkAssets(UUID release, Set<String> hashes) {
        db.batch("INSERT INTO irl.ota_release_assets (release_id, asset_hash) VALUES (:release, :hash)",
                hashes.stream().map(hash -> Db.p("release", release, "hash", hash)).toList());
    }

    /** What a rollback did: the releases it marked and the ones it created to serve instead. */
    record RollbackResult(List<Release> rolledBack, List<Release> created, String mode, boolean fellBackToEmbedded) { }

    /**
     * Marks the release (and, with {@code wholeGroup}, the releases published with it) as rolled back. For a release that is being served this
     * creates a newer release: a copy of the newest earlier release (mode "previous", like eas update:republish) or a rollBackToEmbedded
     * directive (mode "embedded", or when there is nothing earlier). Clients only accept an update or a directive newer than what they run.
     */
    RollbackResult rollback(UUID id, String mode, boolean wholeGroup, String createdBy) {
        return write(() -> {
            Release target = find(id).orElseThrow(OtaException::notFound);
            if (target.isRollback()) throw OtaException.conflict("not_rollbackable", "A rollback directive cannot be rolled back; publish a new release instead.");
            if (target.status().equals("rolled_back")) throw OtaException.conflict("already_rolled_back", "That release is already rolled back.");
            List<Release> affected = new ArrayList<>();
            if (wholeGroup) {
                for (Release member : db.list("SELECT " + COLUMNS + " FROM irl.ota_releases WHERE group_id = :group AND kind = 'update' "
                        + "AND status <> 'rolled_back' ORDER BY platform", Db.p("group", target.groupId()), RELEASE)) affected.add(member);
            } else {
                affected.add(target);
            }
            Instant now = clock.instant().truncatedTo(ChronoUnit.MILLIS);
            UUID group = UUID.randomUUID();
            List<Release> created = new ArrayList<>();
            boolean fellBack = false;
            for (Release release : affected) {
                db.update("UPDATE irl.ota_releases SET status = 'rolled_back', rolled_back_at = :now WHERE id = :id",
                        Db.p("now", now, "id", release.id()));
                if (!release.status().equals("active")) continue; // an older release: it can never be chosen as "previous", nothing else changes
                Release previous = mode.equals("previous") ? previousOf(release).orElse(null) : null;
                if (mode.equals("previous") && previous == null) fellBack = true;
                Instant createdAt = nextTimestamp(release.runtimeVersion(), release.platform(), release.channel(), now);
                UUID newId = UUID.randomUUID();
                if (previous != null) {
                    insertRelease(newId, group, "update", release.runtimeVersion(), release.platform(), release.channel(),
                            "Rollback: re-published release " + previous.id(), previous.gitCommit(), createdAt, createdBy, previous.manifest(),
                            previous.launchAssetHash(), previous.sizeBytes(), previous.id());
                    db.update("INSERT INTO irl.ota_release_assets (release_id, asset_hash) SELECT :new, asset_hash FROM irl.ota_release_assets WHERE release_id = :old",
                            Db.p("new", newId, "old", previous.id()));
                } else {
                    insertRelease(newId, group, "rollback", release.runtimeVersion(), release.platform(), release.channel(),
                            "Rollback to the embedded update", null, createdAt, createdBy, null, null, 0, null);
                }
                created.add(find(newId).orElseThrow());
            }
            List<Release> marked = new ArrayList<>();
            for (Release release : affected) marked.add(find(release.id()).orElseThrow());
            return new RollbackResult(marked, created, mode, fellBack);
        });
    }

    private Optional<Release> previousOf(Release release) {
        return db.one("SELECT " + COLUMNS + " FROM irl.ota_releases WHERE runtime_version = :r AND platform = :p AND channel = :c "
                        + "AND kind = 'update' AND status = 'superseded' AND created_at < :at AND id <> :self "
                        + "AND (cast(:source AS uuid) IS NULL OR id <> :source) ORDER BY created_at DESC LIMIT 1",
                Db.p("r", release.runtimeVersion(), "p", release.platform(), "c", release.channel(), "at", release.createdAt(),
                        "self", release.id(), "source", release.sourceReleaseId()), RELEASE);
    }

    /** What one maintenance run removed. */
    record Collected(int releases, int assets, int orphanFiles, int stagingDirectories) { }

    /** Retention (the newest {@code keep} releases per target, and always the active one), orphaned assets, orphaned files and stale uploads. */
    Collected collect(int keep) {
        return exclusive(() -> {
            List<String> doomed = tx.execute(status -> {
                db.count("SELECT count(*) FROM (SELECT pg_advisory_xact_lock(:key)) locked", Db.p("key", ADVISORY_LOCK));
                int releases = db.update("DELETE FROM irl.ota_releases WHERE id IN (SELECT id FROM ("
                        + "SELECT id, status, row_number() OVER (PARTITION BY runtime_version, platform, channel ORDER BY created_at DESC) AS rank "
                        + "FROM irl.ota_releases) ranked WHERE rank > :keep AND status <> 'active')", Db.p("keep", keep));
                List<String> paths = db.column("SELECT path FROM irl.ota_assets a WHERE NOT EXISTS "
                        + "(SELECT 1 FROM irl.ota_release_assets ra WHERE ra.asset_hash = a.hash) AND NOT EXISTS "
                        + "(SELECT 1 FROM irl.ota_releases r WHERE r.launch_asset_hash = a.hash)", Db.p(), String.class);
                db.update("DELETE FROM irl.ota_assets a WHERE NOT EXISTS (SELECT 1 FROM irl.ota_release_assets ra WHERE ra.asset_hash = a.hash) "
                        + "AND NOT EXISTS (SELECT 1 FROM irl.ota_releases r WHERE r.launch_asset_hash = a.hash)", Db.p());
                List<String> result = new ArrayList<>(paths);
                result.add(0, Integer.toString(releases));
                return result;
            });
            invalidate();
            int releases = Integer.parseInt(doomed.get(0));
            int assets = doomed.size() - 1;
            for (String path : doomed.subList(1, doomed.size())) {
                try {
                    store.delete(path);
                } catch (IOException e) {
                    log.warn("Could not delete an orphaned update asset file");
                }
            }
            int orphans = 0;
            try {
                Set<String> known = new HashSet<>(db.column("SELECT path FROM irl.ota_assets", Db.p(), String.class));
                for (String file : store.listAssetFiles()) {
                    if (!known.contains(file) && file.matches("[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{64}")) {
                        store.delete(file);
                        orphans++;
                    }
                }
            } catch (IOException e) {
                log.warn("Could not sweep the update asset directory");
            }
            int staging = store.sweepStaging(java.time.Duration.ofHours(1));
            if (releases + assets + orphans + staging > 0)
                log.info("OTA maintenance removed {} releases, {} assets, {} orphaned files, {} stale uploads", releases, assets, orphans, staging);
            return new Collected(releases, assets, orphans, staging);
        });
    }

    private static final RowMapper<Release> RELEASE = (rs, i) -> {
        String manifest = rs.getString("manifest");
        try {
            return new Release(Db.uuid(rs, "id"), Db.uuid(rs, "group_id"), rs.getString("kind"), rs.getString("runtime_version"),
                    rs.getString("platform"), rs.getString("channel"), rs.getString("message"), rs.getString("git_commit"),
                    Db.instant(rs, "created_at"), rs.getString("created_by"), manifest == null ? null : OtaJson.MAPPER.readTree(manifest),
                    rs.getString("launch_asset_hash"), rs.getString("status"), rs.getLong("size_bytes"), Db.uuid(rs, "source_release_id"),
                    Db.instant(rs, "rolled_back_at"));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored manifest is not valid JSON", e);
        }
    };
}
