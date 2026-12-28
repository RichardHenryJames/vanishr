-- IRL Around platform: part 1 of 4. Extensions, reference data tables, identity and social graph.
-- All platform tables live in schema "irl". Legacy relay tables stay in "public" and are never touched.
-- Versions from V1000 belong to the platform; the legacy relay keeps V1..V999.

-- Extensions live in "public" so their types and functions resolve on every connection's default search_path.
CREATE EXTENSION IF NOT EXISTS postgis SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;
CREATE EXTENSION IF NOT EXISTS citext SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA public;

CREATE SCHEMA IF NOT EXISTS irl;

-- ---------------------------------------------------------------- reference data

CREATE TABLE irl.cities (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,24}$'),
    name          text NOT NULL,
    name_local    text,
    country_code  char(2) NOT NULL,
    timezone      text NOT NULL,
    currency      char(3) NOT NULL,
    locale        text NOT NULL DEFAULT 'en',
    center        geography(Point, 4326) NOT NULL,
    radius_km     integer NOT NULL DEFAULT 40 CHECK (radius_km BETWEEN 1 AND 200),
    status        text NOT NULL DEFAULT 'coming_soon' CHECK (status IN ('live', 'coming_soon', 'hidden')),
    sort_order    integer NOT NULL DEFAULT 100,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE irl.categories (
    id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
    name_en     text NOT NULL,
    name_hi     text NOT NULL,
    icon        text NOT NULL,
    color       text NOT NULL CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
    sort_order  integer NOT NULL DEFAULT 100
);

CREATE TABLE irl.interests (
    id           text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
    category_id  text REFERENCES irl.categories (id) ON DELETE SET NULL,
    name_en      text NOT NULL,
    name_hi      text NOT NULL,
    sort_order   integer NOT NULL DEFAULT 100
);

-- ---------------------------------------------------------------- identity

CREATE TABLE irl.users (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email                citext UNIQUE,
    email_verified_at    timestamptz,
    username             citext NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.]{3,30}$'),
    display_name         text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 60),
    avatar_media_id      uuid,
    role                 text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
    status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
    locale               text NOT NULL DEFAULT 'en',
    city_id              uuid REFERENCES irl.cities (id) ON DELETE SET NULL,
    referral_code        text NOT NULL UNIQUE,
    referred_by          uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    adult_confirmed_at   timestamptz,
    onboarding_done_at   timestamptz,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    last_seen_at         timestamptz,
    deleted_at           timestamptz
);
CREATE INDEX users_city_idx ON irl.users (city_id) WHERE status = 'active';
CREATE INDEX users_created_idx ON irl.users (created_at);
CREATE INDEX users_name_trgm_idx ON irl.users USING gin ((username::text || ' ' || display_name) gin_trgm_ops) WHERE status = 'active';

CREATE TABLE irl.auth_identities (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    provider    text NOT NULL CHECK (provider IN ('google', 'apple', 'email')),
    subject     text NOT NULL,
    email       citext,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, subject)
);
CREATE INDEX auth_identities_user_idx ON irl.auth_identities (user_id);

CREATE TABLE irl.refresh_tokens (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    family_id     uuid NOT NULL,
    token_hash    bytea NOT NULL UNIQUE,
    device_label  text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    rotated_at    timestamptz,
    revoked_at    timestamptz
);
CREATE INDEX refresh_tokens_user_idx ON irl.refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON irl.refresh_tokens (family_id);
CREATE INDEX refresh_tokens_expiry_idx ON irl.refresh_tokens (expires_at);

CREATE TABLE irl.email_otps (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email        citext NOT NULL,
    code_hash    bytea NOT NULL,
    attempts     smallint NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    consumed_at  timestamptz
);
CREATE INDEX email_otps_email_idx ON irl.email_otps (email, created_at DESC);

-- ---------------------------------------------------------------- media

CREATE TABLE irl.media_assets (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    content_type    text NOT NULL DEFAULT 'image/jpeg',
    width           integer NOT NULL,
    height          integer NOT NULL,
    bytes           integer NOT NULL,
    sha256          text NOT NULL,
    dominant_color  text CHECK (dominant_color ~ '^#[0-9A-Fa-f]{6}$'),
    object_keys     jsonb NOT NULL,                 -- {"sm":"...","md":"...","lg":"..."}
    alt_text        text,
    attribution     text,                           -- required for third-party licensed photos
    status          text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'removed')),
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_assets_owner_idx ON irl.media_assets (owner_id, created_at DESC);
CREATE UNIQUE INDEX media_assets_owner_sha_idx ON irl.media_assets (owner_id, sha256);

ALTER TABLE irl.users ADD CONSTRAINT users_avatar_fk FOREIGN KEY (avatar_media_id) REFERENCES irl.media_assets (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------- profile, preferences, social graph

CREATE TABLE irl.user_profiles (
    user_id          uuid PRIMARY KEY REFERENCES irl.users (id) ON DELETE CASCADE,
    bio              text CHECK (char_length(bio) <= 280),
    website          text CHECK (char_length(website) <= 200),
    instagram_handle text CHECK (instagram_handle ~ '^[A-Za-z0-9_.]{1,30}$'),
    visibility       text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers', 'private')),
    activity_visibility text NOT NULL DEFAULT 'followers' CHECK (activity_visibility IN ('public', 'followers', 'private')),
    show_attended    boolean NOT NULL DEFAULT false,
    updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE irl.user_interests (
    user_id      uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    interest_id  text NOT NULL REFERENCES irl.interests (id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, interest_id)
);
CREATE INDEX user_interests_interest_idx ON irl.user_interests (interest_id);

CREATE TABLE irl.user_preferences (
    user_id       uuid PRIMARY KEY REFERENCES irl.users (id) ON DELETE CASCADE,
    notifications jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"follows":true,"invites":true,"plans":true,"reminders":true,"community":true,"organizer":true,"messages":true,"email":false}
    units         text NOT NULL DEFAULT 'metric' CHECK (units IN ('metric', 'imperial')),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE irl.follows (
    follower_id  uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    followee_id  uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    status       text NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'pending')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (follower_id, followee_id),
    CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON irl.follows (followee_id, created_at DESC);

CREATE TABLE irl.blocks (
    blocker_id  uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    blocked_id  uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked_idx ON irl.blocks (blocked_id);

CREATE TABLE irl.push_tokens (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    platform     text NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    token        text NOT NULL UNIQUE,
    device_label text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    disabled_at  timestamptz
);
CREATE INDEX push_tokens_user_idx ON irl.push_tokens (user_id) WHERE disabled_at IS NULL;

CREATE TABLE irl.search_history (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    query       text NOT NULL CHECK (char_length(query) BETWEEN 1 AND 80),
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX search_history_user_query_idx ON irl.search_history (user_id, lower(query));
CREATE INDEX search_history_user_idx ON irl.search_history (user_id, created_at DESC);

CREATE TABLE irl.idempotency_keys (
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    key         text NOT NULL CHECK (char_length(key) BETWEEN 8 AND 80),
    endpoint    text NOT NULL,
    status      integer NOT NULL,
    response    jsonb,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, key)
);
CREATE INDEX idempotency_keys_created_idx ON irl.idempotency_keys (created_at);
