-- Opt-in "people nearby" discovery for adults. The relay only ever holds a coarse grid cell (about 5.5 km across)
-- chosen on the phone, never coordinates, a fixed list of interests and "up for" activities, and a nickname.

CREATE TABLE nearby_profiles (
    user_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    cell_x INTEGER NOT NULL CHECK (cell_x BETWEEN 0 AND 7200),
    cell_y INTEGER NOT NULL CHECK (cell_y BETWEEN 0 AND 3600),
    nickname VARCHAR(24) NOT NULL CHECK (char_length(nickname) BETWEEN 2 AND 24),
    interests BIGINT NOT NULL DEFAULT 0 CHECK (interests BETWEEN 0 AND 4294967295),
    activity SMALLINT CHECK (activity BETWEEN 0 AND 15),
    activity_until TIMESTAMPTZ,
    adult_confirmed_at TIMESTAMPTZ NOT NULL,
    visible_until TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((activity IS NULL) = (activity_until IS NULL))
);
CREATE INDEX nearby_profiles_cell ON nearby_profiles(cell_y, cell_x, visible_until);
CREATE INDEX nearby_profiles_expiry ON nearby_profiles(visible_until);

-- One person saying hi to another. A wave back turns the pair into a match and removes both waves.
CREATE TABLE nearby_waves (
    from_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    to_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (from_id, to_id),
    CHECK (from_id <> to_id)
);
CREATE INDEX nearby_waves_to ON nearby_waves(to_id, created_at DESC);
CREATE INDEX nearby_waves_expiry ON nearby_waves(expires_at);

CREATE TABLE nearby_matches (
    low_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    high_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (low_id, high_id),
    CHECK (low_id < high_id)
);
CREATE INDEX nearby_matches_high ON nearby_matches(high_id, low_id);
