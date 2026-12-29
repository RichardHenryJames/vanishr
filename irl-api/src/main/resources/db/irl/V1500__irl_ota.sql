-- IRL Around: self-hosted over-the-air update server (V1500). Owned by the ota stream (reserved range V1500-V1599).
-- One row per (runtime version, platform, channel) release; files live on disk under irl.ota.directory, named by their SHA-256.

CREATE TABLE irl.ota_assets (
    hash            text PRIMARY KEY CHECK (hash ~ '^[A-Za-z0-9_-]{43}$'),     -- base64url SHA-256, the manifest "hash"
    content_type    text NOT NULL CHECK (length(content_type) BETWEEN 3 AND 100),
    file_extension  text NOT NULL DEFAULT '' CHECK (file_extension ~ '^(\.[A-Za-z0-9]{1,10})?$'),
    size_bytes      bigint NOT NULL CHECK (size_bytes >= 0),
    path            text NOT NULL CHECK (path ~ '^[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{64}$'),   -- relative to the OTA asset directory
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE irl.ota_releases (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),            -- also the manifest "id"
    group_id           uuid NOT NULL,                                          -- releases published or rolled back together
    kind               text NOT NULL DEFAULT 'update' CHECK (kind IN ('update', 'rollback')),
    runtime_version    text NOT NULL CHECK (length(runtime_version) BETWEEN 1 AND 128),
    platform           text NOT NULL CHECK (platform IN ('android', 'ios')),
    channel            text NOT NULL CHECK (channel ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
    message            text CHECK (message IS NULL OR length(message) <= 500),
    git_commit         text CHECK (git_commit IS NULL OR git_commit ~ '^[0-9a-f]{7,64}$'),
    created_at         timestamptz NOT NULL,                                   -- millisecond precision, strictly increasing per target
    created_by         text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 80),
    manifest           jsonb,                                                  -- base-URL independent manifest; null for a rollback directive
    launch_asset_hash  text REFERENCES irl.ota_assets (hash),
    status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'rolled_back', 'superseded')),
    size_bytes         bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    source_release_id  uuid REFERENCES irl.ota_releases (id) ON DELETE SET NULL, -- the release a "previous" rollback re-published
    rolled_back_at     timestamptz,
    CHECK ((kind = 'update') = (manifest IS NOT NULL AND launch_asset_hash IS NOT NULL))
);

-- At most one release is served per target; the manifest endpoint reads exactly this row.
CREATE UNIQUE INDEX ota_releases_one_active ON irl.ota_releases (runtime_version, platform, channel) WHERE status = 'active';
CREATE INDEX ota_releases_target ON irl.ota_releases (runtime_version, platform, channel, created_at DESC);
CREATE INDEX ota_releases_recent ON irl.ota_releases (created_at DESC);
CREATE INDEX ota_releases_group ON irl.ota_releases (group_id);

CREATE TABLE irl.ota_release_assets (
    release_id  uuid NOT NULL REFERENCES irl.ota_releases (id) ON DELETE CASCADE,
    asset_hash  text NOT NULL REFERENCES irl.ota_assets (hash),
    PRIMARY KEY (release_id, asset_hash)
);
CREATE INDEX ota_release_assets_asset ON irl.ota_release_assets (asset_hash);
