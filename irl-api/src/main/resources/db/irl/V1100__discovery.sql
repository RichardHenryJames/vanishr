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
