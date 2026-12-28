-- IRL Around platform: social stream additions (V1200-V1299). Social graph, communities, plans, messaging, notifications.

-- ---------------------------------------------------------------- Squad Plans: job bookkeeping

ALTER TABLE irl.squad_plans
    ADD COLUMN deadline_handled_at timestamptz,   -- set once the voting deadline was processed (auto-finalised or host notified)
    ADD COLUMN reminder_24h_at     timestamptz,
    ADD COLUMN reminder_2h_at      timestamptz,
    ADD COLUMN closed_at           timestamptz;   -- when the plan was cancelled or completed (chat stays writable 7 days after completion)

CREATE INDEX squad_plans_deadline_idx ON irl.squad_plans (voting_closes_at)
    WHERE status = 'voting' AND deadline_handled_at IS NULL AND voting_closes_at IS NOT NULL;
CREATE INDEX squad_plans_finalized_idx ON irl.squad_plans (starts_at) WHERE status = 'finalized';
CREATE INDEX squad_plans_city_voting_idx ON irl.squad_plans (city_id, created_at DESC) WHERE status = 'voting';

-- ---------------------------------------------------------------- social graph

CREATE INDEX follows_follower_idx ON irl.follows (follower_id, created_at DESC);
CREATE INDEX follows_pending_idx ON irl.follows (followee_id, created_at DESC) WHERE status = 'pending';

-- ---------------------------------------------------------------- communities

CREATE INDEX community_members_list_idx ON irl.community_members (community_id, status, joined_at, user_id);
CREATE INDEX community_members_user_all_idx ON irl.community_members (user_id, status);
CREATE INDEX community_posts_pinned_idx ON irl.community_posts (community_id) WHERE pinned AND status = 'visible';
CREATE INDEX communities_owner_idx ON irl.communities (owner_id) WHERE owner_id IS NOT NULL;

-- ---------------------------------------------------------------- messaging

ALTER TABLE irl.conversations
    ADD COLUMN created_by uuid REFERENCES irl.users (id) ON DELETE SET NULL,
    ADD COLUMN outreach   boolean NOT NULL DEFAULT false;   -- a direct thread started with someone the creator has no follow relationship with

CREATE INDEX conversations_dm_outreach_idx ON irl.conversations (created_by, created_at) WHERE kind = 'dm' AND outreach;

-- ---------------------------------------------------------------- notifications

-- BRIN on purpose: it serves the nightly purge, but unlike a btree it cannot tempt the per-user list into walking everyone's rows by time.
CREATE INDEX notifications_created_idx ON irl.notifications USING brin (created_at);
