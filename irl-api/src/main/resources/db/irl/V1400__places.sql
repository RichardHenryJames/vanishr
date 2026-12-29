-- IRL Around platform: places stream (V1400-V1499).
-- Importer bookkeeping on venues, plus one covering index for "who is going on <date>" queries.

ALTER TABLE irl.venues
    ADD COLUMN import_hash        text,                                  -- hash of the content fields as the importer last wrote them; a different value means a person edited the row
    ADD COLUMN osm_missed_imports smallint NOT NULL DEFAULT 0 CHECK (osm_missed_imports >= 0),   -- consecutive imports that did not contain this place
    ADD COLUMN import_hidden      boolean NOT NULL DEFAULT false;        -- hidden by the importer (not by an admin), shown again when OSM lists the place again

CREATE INDEX venue_visits_date_venue_idx ON irl.venue_visits (visit_date, venue_id);
CREATE INDEX venues_city_osm_idx ON irl.venues (city_id) WHERE source = 'osm';
