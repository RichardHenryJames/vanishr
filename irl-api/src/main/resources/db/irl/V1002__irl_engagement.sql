-- IRL Around platform: part 3 of 4. Notifications, messaging, safety, analytics, growth.

CREATE TABLE irl.notifications (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    type        text NOT NULL CHECK (type IN (
                    'follow', 'follow_request', 'invitation', 'plan_update', 'plan_vote', 'plan_finalized', 'plan_cancelled',
                    'event_reminder', 'event_changed', 'event_cancelled', 'event_approved', 'event_rejected',
                    'community_update', 'community_join_request', 'organizer_announcement', 'organizer_verified',
                    'organizer_rejected', 'message', 'moderation', 'system')),
    title       text NOT NULL,
    body        text,
    actor_id    uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    target      jsonb NOT NULL DEFAULT '{}'::jsonb,         -- {"kind":"event","id":"...","citySlug":"blr","slug":"..."}
    dedupe_key  text,
    read_at     timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON irl.notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON irl.notifications (user_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX notifications_dedupe_idx ON irl.notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE irl.reminder_log (
    user_id   uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    event_id  uuid NOT NULL REFERENCES irl.events (id) ON DELETE CASCADE,
    kind      text NOT NULL CHECK (kind IN ('day_before', 'two_hours')),
    sent_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, event_id, kind)
);

CREATE TABLE irl.conversations (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind          text NOT NULL CHECK (kind IN ('event', 'plan', 'community', 'dm')),
    event_id      uuid REFERENCES irl.events (id) ON DELETE CASCADE,
    plan_id       uuid REFERENCES irl.squad_plans (id) ON DELETE CASCADE,
    community_id  uuid REFERENCES irl.communities (id) ON DELETE CASCADE,
    dm_key        text UNIQUE,                                  -- "<lowerUuid>:<higherUuid>"
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_message_at timestamptz,
    CHECK ((kind = 'event' AND event_id IS NOT NULL) OR (kind = 'plan' AND plan_id IS NOT NULL)
        OR (kind = 'community' AND community_id IS NOT NULL) OR (kind = 'dm' AND dm_key IS NOT NULL))
);
CREATE UNIQUE INDEX conversations_event_idx ON irl.conversations (event_id) WHERE kind = 'event';
CREATE UNIQUE INDEX conversations_plan_idx ON irl.conversations (plan_id) WHERE kind = 'plan';
CREATE UNIQUE INDEX conversations_community_idx ON irl.conversations (community_id) WHERE kind = 'community';

CREATE TABLE irl.conversation_members (
    conversation_id  uuid NOT NULL REFERENCES irl.conversations (id) ON DELETE CASCADE,
    user_id          uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    last_read_message_id bigint NOT NULL DEFAULT 0,
    muted            boolean NOT NULL DEFAULT false,
    joined_at        timestamptz NOT NULL DEFAULT now(),
    left_at          timestamptz,
    PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX conversation_members_user_idx ON irl.conversation_members (user_id) WHERE left_at IS NULL;

CREATE TABLE irl.messages (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id  uuid NOT NULL REFERENCES irl.conversations (id) ON DELETE CASCADE,
    sender_id        uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    kind             text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'system')),
    body             text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    reply_to_id      bigint REFERENCES irl.messages (id) ON DELETE SET NULL,
    client_msg_id    uuid,
    created_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz
);
CREATE INDEX messages_conversation_idx ON irl.messages (conversation_id, id DESC);
CREATE UNIQUE INDEX messages_client_idx ON irl.messages (conversation_id, sender_id, client_msg_id) WHERE client_msg_id IS NOT NULL;

CREATE TABLE irl.reports (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id   uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    target_type   text NOT NULL CHECK (target_type IN ('user', 'event', 'venue', 'community', 'community_post', 'comment', 'message', 'plan', 'organizer')),
    target_id     text NOT NULL,
    reason        text NOT NULL CHECK (reason IN ('spam', 'harassment', 'hate', 'sexual', 'violence', 'scam', 'misleading', 'illegal', 'underage', 'duplicate', 'other')),
    details       text CHECK (char_length(details) <= 1000),
    status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'actioned', 'dismissed')),
    resolved_by   uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    resolved_at   timestamptz,
    resolution_note text,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reports_open_unique_idx ON irl.reports (reporter_id, target_type, target_id) WHERE status IN ('open', 'reviewing');
CREATE INDEX reports_queue_idx ON irl.reports (status, created_at);
CREATE INDEX reports_target_idx ON irl.reports (target_type, target_id);

CREATE TABLE irl.moderation_actions (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    moderator_id   uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    action         text NOT NULL CHECK (action IN ('hide', 'remove', 'restore', 'approve', 'reject', 'warn', 'suspend_user', 'unsuspend_user',
                                                  'verify_organizer', 'reject_organizer', 'feature', 'unfeature', 'merge_duplicate', 'change_role')),
    target_type    text NOT NULL,
    target_id      text NOT NULL,
    report_id      uuid REFERENCES irl.reports (id) ON DELETE SET NULL,
    reason         text,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_actions_target_idx ON irl.moderation_actions (target_type, target_id, created_at DESC);

CREATE TABLE irl.audit_log (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id    uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    action      text NOT NULL,
    target_type text,
    target_id   text,
    meta        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_created_idx ON irl.audit_log (created_at DESC);

-- ---------------------------------------------------------------- analytics (first party, privacy conscious: no IP, no third-party SDK)

CREATE TABLE irl.analytics_events (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    name         text NOT NULL CHECK (name ~ '^[a-z0-9_]{2,40}$'),
    anon_id      uuid,                    -- random per install or browser, resettable, never a device identifier
    user_id      uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    city_id      uuid REFERENCES irl.cities (id) ON DELETE SET NULL,
    entity_type  text,
    entity_id    uuid,
    surface      text,
    platform     text CHECK (platform IN ('android', 'ios', 'web')),
    props        jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX analytics_events_name_idx ON irl.analytics_events (name, occurred_at);
CREATE INDEX analytics_events_entity_idx ON irl.analytics_events (entity_type, entity_id, occurred_at);
CREATE INDEX analytics_events_user_idx ON irl.analytics_events (user_id, occurred_at) WHERE user_id IS NOT NULL;

CREATE TABLE irl.analytics_daily (
    day          date NOT NULL,
    name         text NOT NULL,
    city_id      uuid,
    platform     text,
    events       bigint NOT NULL,
    users        bigint NOT NULL,
    PRIMARY KEY (day, name, city_id, platform)
);

-- ---------------------------------------------------------------- growth

CREATE TABLE irl.referral_signups (
    referee_id       uuid PRIMARY KEY REFERENCES irl.users (id) ON DELETE CASCADE,
    referrer_id      uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    code             text NOT NULL,
    signed_up_at     timestamptz NOT NULL DEFAULT now(),
    first_action     text,                          -- 'event_interest', 'event_save', 'plan_join', 'community_join', ...
    first_action_at  timestamptz
);
CREATE INDEX referral_signups_referrer_idx ON irl.referral_signups (referrer_id, signed_up_at DESC);

CREATE TABLE irl.city_waitlist (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id     uuid REFERENCES irl.cities (id) ON DELETE CASCADE,
    city_name   text,
    email       citext NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (city_id IS NOT NULL OR city_name IS NOT NULL)
);
CREATE UNIQUE INDEX city_waitlist_unique_idx ON irl.city_waitlist (email, coalesce(city_id::text, lower(city_name)));
