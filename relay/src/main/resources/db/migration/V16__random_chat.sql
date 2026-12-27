-- Random chat between adults: people searching at the same moment are paired. The relay only pairs accounts; the chat
-- itself is end-to-end encrypted like any other.

CREATE TABLE random_waiting (
    user_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    nickname VARCHAR(24) NOT NULL CHECK (char_length(nickname) BETWEEN 2 AND 24),
    interests BIGINT NOT NULL DEFAULT 0 CHECK (interests BETWEEN 0 AND 4294967295),
    waiting_since TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX random_waiting_since ON random_waiting(waiting_since);

-- One pairing. It stays until either side ends it, and becomes a friendship only when both keep it.
CREATE TABLE random_sessions (
    id UUID PRIMARY KEY,
    first_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    second_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    first_nickname VARCHAR(24) NOT NULL,
    second_nickname VARCHAR(24) NOT NULL,
    first_interests BIGINT NOT NULL,
    second_interests BIGINT NOT NULL,
    first_ready BOOLEAN NOT NULL DEFAULT FALSE,
    second_ready BOOLEAN NOT NULL DEFAULT FALSE,
    first_keeps BOOLEAN NOT NULL DEFAULT FALSE,
    second_keeps BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    CHECK (first_id <> second_id)
);
CREATE INDEX random_sessions_first ON random_sessions(first_id, created_at);
CREATE INDEX random_sessions_second ON random_sessions(second_id, created_at);
CREATE INDEX random_sessions_created ON random_sessions(created_at);

-- A match now keeps the names both people chose, so a friend is shown by nickname rather than by username.
ALTER TABLE nearby_matches ADD COLUMN low_nickname VARCHAR(24), ADD COLUMN high_nickname VARCHAR(24);
