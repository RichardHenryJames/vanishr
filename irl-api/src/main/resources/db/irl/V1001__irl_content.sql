-- IRL Around platform: part 2 of 4. Organizers, venues, events, sources, communities, Squad Plans.

-- ---------------------------------------------------------------- organizers and venues

CREATE TABLE irl.organizers (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id             uuid NOT NULL REFERENCES irl.users (id) ON DELETE RESTRICT,
    city_id              uuid REFERENCES irl.cities (id) ON DELETE SET NULL,
    slug                 text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,60}$'),
    name                 text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
    description          text CHECK (char_length(description) <= 1000),
    logo_media_id        uuid REFERENCES irl.media_assets (id) ON DELETE SET NULL,
    website              text CHECK (char_length(website) <= 200),
    instagram_handle     text CHECK (instagram_handle ~ '^[A-Za-z0-9_.]{1,30}$'),
    verification_status  text NOT NULL DEFAULT 'none' CHECK (verification_status IN ('none', 'pending', 'verified', 'rejected')),
    verified_at          timestamptz,
    verified_by          uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organizers_owner_idx ON irl.organizers (owner_id);
CREATE INDEX organizers_name_trgm_idx ON irl.organizers USING gin (name gin_trgm_ops);

CREATE TABLE irl.organizer_members (
    organizer_id uuid NOT NULL REFERENCES irl.organizers (id) ON DELETE CASCADE,
    user_id      uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    role         text NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organizer_id, user_id)
);
CREATE INDEX organizer_members_user_idx ON irl.organizer_members (user_id);

CREATE TABLE irl.organizer_verification_requests (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id  uuid NOT NULL REFERENCES irl.organizers (id) ON DELETE CASCADE,
    evidence      text NOT NULL CHECK (char_length(evidence) BETWEEN 10 AND 2000),
    status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by   uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    reviewed_at   timestamptz,
    review_note   text,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX organizer_verification_pending_idx ON irl.organizer_verification_requests (organizer_id) WHERE status = 'pending';

CREATE TABLE irl.venues (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id         uuid NOT NULL REFERENCES irl.cities (id) ON DELETE RESTRICT,
    slug            text NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,80}$'),
    name            text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
    description     text CHECK (char_length(description) <= 3000),
    address         text,
    locality        text,
    location        geography(Point, 4326) NOT NULL,
    category_ids    text[] NOT NULL DEFAULT '{}',
    kind            text NOT NULL DEFAULT 'venue' CHECK (kind IN ('venue', 'landmark', 'outdoor')),
    cover_media_id  uuid REFERENCES irl.media_assets (id) ON DELETE SET NULL,
    image_ids       uuid[] NOT NULL DEFAULT '{}',
    website         text CHECK (char_length(website) <= 200),
    instagram_handle text CHECK (instagram_handle ~ '^[A-Za-z0-9_.]{1,30}$'),
    opening_hours   jsonb,
    status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_review', 'hidden')),
    confidence      text NOT NULL DEFAULT 'confirmed' CHECK (confidence IN ('confirmed', 'suggestion', 'demo')),
    created_by      uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    search          tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(locality, '') || ' ' || coalesce(address, '')), 'B') ||
        setweight(to_tsvector('simple', coalesce(description, '')), 'C')) STORED,
    UNIQUE (city_id, slug)
);
CREATE INDEX venues_location_idx ON irl.venues USING gist (location);
CREATE INDEX venues_search_idx ON irl.venues USING gin (search);
CREATE INDEX venues_name_trgm_idx ON irl.venues USING gin (name gin_trgm_ops);
CREATE INDEX venues_city_idx ON irl.venues (city_id) WHERE status = 'active';

CREATE TABLE irl.venue_organizers (
    venue_id      uuid NOT NULL REFERENCES irl.venues (id) ON DELETE CASCADE,
    organizer_id  uuid NOT NULL REFERENCES irl.organizers (id) ON DELETE CASCADE,
    role          text NOT NULL DEFAULT 'manager' CHECK (role IN ('owner', 'manager')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, organizer_id)
);
CREATE INDEX venue_organizers_org_idx ON irl.venue_organizers (organizer_id);

-- ---------------------------------------------------------------- sources and ingestion

CREATE TABLE irl.event_sources (
    id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id                   uuid REFERENCES irl.cities (id) ON DELETE SET NULL,
    kind                      text NOT NULL CHECK (kind IN ('manual', 'organizer', 'admin', 'partner_api', 'public_feed', 'csv', 'editorial', 'demo')),
    name                      text NOT NULL,
    base_url                  text,
    terms_url                 text,
    license_note              text,
    permission_status         text NOT NULL DEFAULT 'unknown' CHECK (permission_status IN ('permitted', 'pending', 'unknown')),
    refresh_interval_minutes  integer CHECK (refresh_interval_minutes IS NULL OR refresh_interval_minutes >= 15),
    enabled                   boolean NOT NULL DEFAULT false,
    config                    jsonb NOT NULL DEFAULT '{}'::jsonb,
    last_synced_at            timestamptz,
    created_at                timestamptz NOT NULL DEFAULT now(),
    CHECK (enabled = false OR permission_status = 'permitted' OR kind IN ('manual', 'organizer', 'admin', 'csv', 'editorial', 'demo'))
);

CREATE TABLE irl.event_source_runs (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id      uuid NOT NULL REFERENCES irl.event_sources (id) ON DELETE CASCADE,
    started_at     timestamptz NOT NULL DEFAULT now(),
    finished_at    timestamptz,
    created_count  integer NOT NULL DEFAULT 0,
    updated_count  integer NOT NULL DEFAULT 0,
    skipped_count  integer NOT NULL DEFAULT 0,
    duplicate_count integer NOT NULL DEFAULT 0,
    error_count    integer NOT NULL DEFAULT 0,
    note           text
);
CREATE INDEX event_source_runs_source_idx ON irl.event_source_runs (source_id, started_at DESC);

-- ---------------------------------------------------------------- events

CREATE TABLE irl.events (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id             uuid NOT NULL REFERENCES irl.cities (id) ON DELETE RESTRICT,
    slug                text NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,90}$'),
    title               text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
    description         text CHECK (char_length(description) <= 8000),
    primary_category_id text NOT NULL REFERENCES irl.categories (id),
    venue_id            uuid REFERENCES irl.venues (id) ON DELETE SET NULL,
    organizer_id        uuid REFERENCES irl.organizers (id) ON DELETE SET NULL,
    created_by          uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    location            geography(Point, 4326),
    location_name       text,
    address             text,
    starts_at           timestamptz,
    ends_at             timestamptz,
    timezone            text NOT NULL DEFAULT 'Asia/Kolkata',
    price_min           numeric(10, 2) CHECK (price_min >= 0),
    price_max           numeric(10, 2) CHECK (price_max >= 0),
    currency            char(3) NOT NULL DEFAULT 'INR',
    is_free             boolean NOT NULL DEFAULT false,
    booking_url         text CHECK (char_length(booking_url) <= 500),
    cover_media_id      uuid REFERENCES irl.media_assets (id) ON DELETE SET NULL,
    image_ids           uuid[] NOT NULL DEFAULT '{}',
    visibility          text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'unlisted')),
    confidence          text NOT NULL DEFAULT 'confirmed' CHECK (confidence IN ('confirmed', 'suggestion', 'demo')),
    status              text NOT NULL DEFAULT 'pending_review'
                        CHECK (status IN ('draft', 'pending_review', 'published', 'cancelled', 'rejected', 'removed', 'completed')),
    cancelled_reason    text,
    source_id           uuid REFERENCES irl.event_sources (id) ON DELETE SET NULL,
    external_id         text,
    source_url          text,
    last_verified_at    timestamptz,
    dedupe_key          text,
    duplicate_of        uuid REFERENCES irl.events (id) ON DELETE SET NULL,
    interested_count    integer NOT NULL DEFAULT 0 CHECK (interested_count >= 0),
    going_count         integer NOT NULL DEFAULT 0 CHECK (going_count >= 0),
    save_count          integer NOT NULL DEFAULT 0 CHECK (save_count >= 0),
    share_count         integer NOT NULL DEFAULT 0 CHECK (share_count >= 0),
    comment_count       integer NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
    published_at        timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    search              tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(location_name, '')), 'B') ||
        setweight(to_tsvector('simple', coalesce(description, '')), 'C')) STORED,
    UNIQUE (city_id, slug),
    CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at),
    CHECK (price_max IS NULL OR price_min IS NULL OR price_max >= price_min),
    CHECK (confidence = 'suggestion' OR starts_at IS NOT NULL)
);
CREATE UNIQUE INDEX events_source_external_idx ON irl.events (source_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX events_location_idx ON irl.events USING gist (location) WHERE status = 'published';
CREATE INDEX events_city_start_idx ON irl.events (city_id, starts_at) WHERE status = 'published' AND visibility = 'public';
CREATE INDEX events_category_start_idx ON irl.events (primary_category_id, starts_at) WHERE status = 'published' AND visibility = 'public';
CREATE INDEX events_search_idx ON irl.events USING gin (search);
CREATE INDEX events_title_trgm_idx ON irl.events USING gin (title gin_trgm_ops);
CREATE INDEX events_organizer_idx ON irl.events (organizer_id, starts_at DESC);
CREATE INDEX events_venue_idx ON irl.events (venue_id, starts_at);
CREATE INDEX events_creator_idx ON irl.events (created_by, created_at DESC);
CREATE INDEX events_status_idx ON irl.events (status, created_at DESC);
CREATE INDEX events_dedupe_idx ON irl.events (city_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE irl.event_categories (
    event_id     uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    category_id  text NOT NULL REFERENCES irl.categories (id) ON DELETE CASCADE,
    PRIMARY KEY (event_id, category_id)
);
CREATE INDEX event_categories_category_idx ON irl.event_categories (category_id);

CREATE TABLE irl.event_attendees (
    event_id    uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    status      text NOT NULL CHECK (status IN ('interested', 'going')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, user_id)
);
CREATE INDEX event_attendees_user_idx ON irl.event_attendees (user_id, updated_at DESC);

CREATE TABLE irl.event_saves (
    event_id    uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, user_id)
);
CREATE INDEX event_saves_user_idx ON irl.event_saves (user_id, created_at DESC);

CREATE TABLE irl.event_shares (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id    uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    user_id     uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    channel     text NOT NULL CHECK (channel IN ('native', 'copy_link', 'whatsapp', 'instagram_story', 'instagram', 'x', 'other')),
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_shares_event_idx ON irl.event_shares (event_id, created_at DESC);

CREATE TABLE irl.event_comments (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id    uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    parent_id   uuid REFERENCES irl.event_comments (id) ON DELETE CASCADE,
    body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
    status      text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')),
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_comments_event_idx ON irl.event_comments (event_id, created_at DESC) WHERE status = 'visible';

CREATE TABLE irl.featured_slots (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id     uuid NOT NULL REFERENCES irl.cities (id) ON DELETE CASCADE,
    event_id    uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    position    integer NOT NULL DEFAULT 0,
    starts_at   timestamptz NOT NULL DEFAULT now(),
    ends_at     timestamptz NOT NULL,
    created_by  uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at > starts_at)
);
CREATE INDEX featured_slots_city_idx ON irl.featured_slots (city_id, starts_at, ends_at);

CREATE TABLE irl.curated_collections (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id      uuid NOT NULL REFERENCES irl.cities (id) ON DELETE CASCADE,
    slug         text NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,80}$'),
    title        text NOT NULL,
    subtitle     text,
    cover_media_id uuid REFERENCES irl.media_assets (id) ON DELETE SET NULL,
    position     integer NOT NULL DEFAULT 0,
    status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (city_id, slug)
);

CREATE TABLE irl.curated_collection_items (
    collection_id uuid NOT NULL REFERENCES irl.curated_collections (id) ON DELETE CASCADE,
    item_type     text NOT NULL CHECK (item_type IN ('event', 'venue', 'community')),
    item_id       uuid NOT NULL,
    position      integer NOT NULL DEFAULT 0,
    PRIMARY KEY (collection_id, item_type, item_id)
);

-- ---------------------------------------------------------------- communities

CREATE TABLE irl.communities (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id         uuid NOT NULL REFERENCES irl.cities (id) ON DELETE RESTRICT,
    slug            text NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,80}$'),
    name            text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
    description     text CHECK (char_length(description) <= 3000),
    category_id     text REFERENCES irl.categories (id) ON DELETE SET NULL,
    cover_media_id  uuid REFERENCES irl.media_assets (id) ON DELETE SET NULL,
    visibility      text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
    join_policy     text NOT NULL DEFAULT 'open' CHECK (join_policy IN ('open', 'approval')),
    owner_id        uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    member_count    integer NOT NULL DEFAULT 0 CHECK (member_count >= 0),
    status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_review', 'hidden', 'removed')),
    confidence      text NOT NULL DEFAULT 'confirmed' CHECK (confidence IN ('confirmed', 'demo')),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    search          tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(description, '')), 'C')) STORED,
    UNIQUE (city_id, slug)
);
CREATE INDEX communities_search_idx ON irl.communities USING gin (search);
CREATE INDEX communities_name_trgm_idx ON irl.communities USING gin (name gin_trgm_ops);
CREATE INDEX communities_city_idx ON irl.communities (city_id, member_count DESC) WHERE status = 'active';

CREATE TABLE irl.community_members (
    community_id uuid NOT NULL REFERENCES irl.communities (id) ON DELETE CASCADE,
    user_id      uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    role         text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'moderator', 'member')),
    status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'banned')),
    joined_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (community_id, user_id)
);
CREATE INDEX community_members_user_idx ON irl.community_members (user_id) WHERE status = 'active';

CREATE TABLE irl.community_posts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id  uuid NOT NULL REFERENCES irl.communities (id) ON DELETE CASCADE,
    author_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    body          text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    media_id      uuid REFERENCES irl.media_assets (id) ON DELETE SET NULL,
    event_id      uuid REFERENCES irl.events (id) ON DELETE SET NULL,
    pinned        boolean NOT NULL DEFAULT false,
    status        text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')),
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX community_posts_community_idx ON irl.community_posts (community_id, created_at DESC) WHERE status = 'visible';

CREATE TABLE irl.community_events (
    community_id uuid NOT NULL REFERENCES irl.communities (id) ON DELETE CASCADE,
    event_id     uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (community_id, event_id)
);
CREATE INDEX community_events_event_idx ON irl.community_events (event_id);

-- ---------------------------------------------------------------- Squad Plans

CREATE TABLE irl.squad_plans (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id         uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    city_id            uuid REFERENCES irl.cities (id) ON DELETE SET NULL,
    title              text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 100),
    description        text CHECK (char_length(description) <= 1000),
    time_label         text CHECK (char_length(time_label) <= 60),   -- "Saturday evening"
    starts_at          timestamptz,
    ends_at            timestamptz,
    status             text NOT NULL DEFAULT 'voting' CHECK (status IN ('voting', 'finalized', 'cancelled', 'completed')),
    chosen_option_id   uuid,
    share_token        text NOT NULL UNIQUE,
    join_policy        text NOT NULL DEFAULT 'link' CHECK (join_policy IN ('link', 'invited_only')),
    max_members        integer NOT NULL DEFAULT 20 CHECK (max_members BETWEEN 2 AND 100),
    voting_closes_at   timestamptz,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
);
CREATE INDEX squad_plans_creator_idx ON irl.squad_plans (creator_id, created_at DESC);
CREATE INDEX squad_plans_status_start_idx ON irl.squad_plans (status, starts_at);

CREATE TABLE irl.squad_plan_options (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id     uuid NOT NULL REFERENCES irl.squad_plans (id) ON DELETE CASCADE,
    title       text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 100),
    note        text CHECK (char_length(note) <= 300),
    event_id    uuid REFERENCES irl.events (id) ON DELETE SET NULL,
    venue_id    uuid REFERENCES irl.venues (id) ON DELETE SET NULL,
    position    integer NOT NULL DEFAULT 0,
    created_by  uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX squad_plan_options_plan_idx ON irl.squad_plan_options (plan_id, position);
ALTER TABLE irl.squad_plans ADD CONSTRAINT squad_plans_chosen_fk FOREIGN KEY (chosen_option_id) REFERENCES irl.squad_plan_options (id) ON DELETE SET NULL;

CREATE TABLE irl.squad_plan_votes (
    plan_id     uuid NOT NULL REFERENCES irl.squad_plans (id) ON DELETE CASCADE,
    option_id   uuid NOT NULL REFERENCES irl.squad_plan_options (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (option_id, user_id)
);
CREATE INDEX squad_plan_votes_plan_idx ON irl.squad_plan_votes (plan_id, user_id);

CREATE TABLE irl.squad_plan_members (
    plan_id     uuid NOT NULL REFERENCES irl.squad_plans (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    role        text NOT NULL DEFAULT 'member' CHECK (role IN ('host', 'member')),
    status      text NOT NULL DEFAULT 'joined' CHECK (status IN ('invited', 'joined', 'declined', 'left')),
    joined_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (plan_id, user_id)
);
CREATE INDEX squad_plan_members_user_idx ON irl.squad_plan_members (user_id, status);

CREATE TABLE irl.invitations (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind             text NOT NULL CHECK (kind IN ('plan', 'event', 'community')),
    inviter_id       uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    invitee_id       uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    plan_id          uuid REFERENCES irl.squad_plans (id) ON DELETE CASCADE,
    event_id         uuid REFERENCES irl.events (id) ON DELETE CASCADE,
    community_id     uuid REFERENCES irl.communities (id) ON DELETE CASCADE,
    message          text CHECK (char_length(message) <= 200),
    status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    responded_at     timestamptz,
    CHECK ((kind = 'plan' AND plan_id IS NOT NULL) OR (kind = 'event' AND event_id IS NOT NULL) OR (kind = 'community' AND community_id IS NOT NULL))
);
CREATE INDEX invitations_invitee_idx ON irl.invitations (invitee_id, status, created_at DESC);
CREATE UNIQUE INDEX invitations_pending_plan_idx ON irl.invitations (plan_id, invitee_id) WHERE status = 'pending' AND plan_id IS NOT NULL;
CREATE UNIQUE INDEX invitations_pending_event_idx ON irl.invitations (event_id, invitee_id, inviter_id) WHERE status = 'pending' AND event_id IS NOT NULL;
CREATE UNIQUE INDEX invitations_pending_community_idx ON irl.invitations (community_id, invitee_id) WHERE status = 'pending' AND community_id IS NOT NULL;
