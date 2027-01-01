-- A real place listed twice (IRL V1803): the extra listing is hidden and points at the one kept, so that later curated loads
-- reuse the kept place instead of creating the duplicate again (places/SamePlaces).
ALTER TABLE irl.venues ADD COLUMN merged_into uuid REFERENCES irl.venues (id) ON DELETE SET NULL;
