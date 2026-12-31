-- App settings the server publishes to clients (IRL V1704): boolean values appear in meta.features, so switching one is a data change
-- only. Never put anything secret here.

CREATE TABLE irl.app_settings (
    key          text PRIMARY KEY CHECK (key ~ '^[a-z][A-Za-z0-9]{1,39}$'),
    value        jsonb NOT NULL,
    description  text,
    updated_at   timestamptz NOT NULL DEFAULT now()
);

INSERT INTO irl.app_settings (key, value, description) VALUES
    ('standInPhotos', 'false', 'Show representative stand-in photos (labelled) where a place or event has no photo of its own.');
