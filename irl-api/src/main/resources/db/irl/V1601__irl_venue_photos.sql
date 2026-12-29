-- Visitors' own photos of places (IRL V1601). The oldest visible one is the cover of a place without its own picture, so hiding or
-- erasing a photo falls back by itself.

CREATE TABLE irl.venue_photos (
    media_id   uuid PRIMARY KEY REFERENCES irl.media_assets (id) ON DELETE CASCADE,
    venue_id   uuid NOT NULL REFERENCES irl.venues (id) ON DELETE CASCADE,
    user_id    uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    status     text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX venue_photos_venue_idx ON irl.venue_photos (venue_id, created_at) WHERE status = 'visible';
CREATE INDEX venue_photos_user_idx ON irl.venue_photos (user_id);

CREATE OR REPLACE FUNCTION irl.venue_cover(own uuid, venue uuid, venue_type text, category_ids text[]) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE AS
$$
    SELECT coalesce(own,
                    (SELECT p.media_id FROM irl.venue_photos p WHERE p.venue_id = venue AND p.status = 'visible' ORDER BY p.created_at, p.media_id LIMIT 1),
                    irl.stock_cover(venue, 'type:' || coalesce(venue_type, 'other'), 'category:' || coalesce(category_ids[1], 'other'), 'default'))
$$;

CREATE OR REPLACE FUNCTION irl.event_cover(own uuid, venue uuid, event uuid, category text) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE AS
$$
    SELECT coalesce(own, (SELECT v.cover_media_id FROM irl.venues v WHERE v.id = venue),
                    (SELECT p.media_id FROM irl.venue_photos p WHERE p.venue_id = venue AND p.status = 'visible' ORDER BY p.created_at, p.media_id LIMIT 1),
                    irl.stock_cover(event, 'category:' || coalesce(category, 'other'), 'default'))
$$;

ALTER TABLE irl.reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE irl.reports ADD CONSTRAINT reports_target_type_check CHECK (target_type IN
    ('user', 'event', 'venue', 'venue_photo', 'community', 'community_post', 'comment', 'message', 'plan', 'organizer'));
