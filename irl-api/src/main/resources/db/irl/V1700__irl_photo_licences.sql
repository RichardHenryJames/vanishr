-- Licence and source of third-party photos (IRL V1700): CC BY and CC BY-SA require them alongside the credit. Filled from
-- data/photos/manifest.json when photos are loaded, and backfilled for stored library photos at every start; null for people's uploads.

ALTER TABLE irl.media_assets
    ADD COLUMN author      text,
    ADD COLUMN license     text,
    ADD COLUMN license_url text,
    ADD COLUMN source_url  text;

-- GET /v1/credits/photos lists one entry per source page.
CREATE INDEX media_assets_source_idx ON irl.media_assets (source_url, created_at) WHERE source_url IS NOT NULL;
