-- Discovery additions (events, venues, organizers, feed, search). Never edits V1000 to V1003.

-- Organizer announcements: an audit trail and the source for the "3 per event per day" limit.
CREATE TABLE irl.organizer_announcements (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id  uuid NOT NULL REFERENCES irl.organizers (id) ON DELETE CASCADE,
    event_id      uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    author_id     uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    message       text NOT NULL CHECK (char_length(message) BETWEEN 3 AND 500),
    recipients    integer NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organizer_announcements_event_idx ON irl.organizer_announcements (event_id, created_at DESC);

-- Global (all cities) date ordering and the completion and reminder jobs (published events of any visibility).
CREATE INDEX events_published_start_idx ON irl.events (starts_at) WHERE status = 'published';

-- Locality search and suggestions.
CREATE INDEX venues_locality_trgm_idx ON irl.venues USING gin (locality gin_trgm_ops) WHERE status = 'active';

-- Erasure, export and "my" lists.
CREATE INDEX event_comments_user_idx ON irl.event_comments (user_id);
CREATE INDEX event_shares_user_idx ON irl.event_shares (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX venues_created_by_idx ON irl.venues (created_by) WHERE created_by IS NOT NULL;

-- Idempotent seeding and importing of sources by name.
CREATE UNIQUE INDEX event_sources_kind_name_idx ON irl.event_sources (kind, name);

-- Native Hindi descriptions (curated content), shown when the reader's language is Hindi.
ALTER TABLE irl.venues ADD COLUMN description_hi text CHECK (char_length(description_hi) <= 3000);
ALTER TABLE irl.events ADD COLUMN description_hi text CHECK (char_length(description_hi) <= 8000);

-- Whoever changes the English text (owner, organizer, admin, importer) without a new translation drops the old Hindi one.
CREATE FUNCTION irl.drop_stale_hindi() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.description IS DISTINCT FROM OLD.description AND NEW.description_hi IS NOT DISTINCT FROM OLD.description_hi THEN
        NEW.description_hi := NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER venues_stale_hindi BEFORE UPDATE OF description ON irl.venues FOR EACH ROW EXECUTE FUNCTION irl.drop_stale_hindi();
CREATE TRIGGER events_stale_hindi BEFORE UPDATE OF description ON irl.events FOR EACH ROW EXECUTE FUNCTION irl.drop_stale_hindi();
