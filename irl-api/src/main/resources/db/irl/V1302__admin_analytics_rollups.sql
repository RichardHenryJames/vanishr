-- Admin stream: compact rollups so the dashboards never scan the raw analytics table beyond the last 7 days.
-- Raw rows (analytics_events) are kept for irl.analytics-retention-days (default 60) and dominate database size; these two tables
-- are what the nightly job writes before the raw rows are deleted.

-- One row per person per day: the user id when signed in, else the install's random anon id. Gives MAU and retention cohorts
-- without touching raw events. Kept 120 days.
CREATE TABLE irl.analytics_actor_days (
    day      date    NOT NULL,
    actor    uuid    NOT NULL,
    is_user  boolean NOT NULL,
    city_id  uuid,
    PRIMARY KEY (day, actor)
);
CREATE INDEX analytics_actor_days_actor_idx ON irl.analytics_actor_days (actor, day);

-- One row per entity, event name and day: top events and organizer statistics beyond the raw window. Kept 400 days.
CREATE TABLE irl.analytics_entity_days (
    day          date   NOT NULL,
    entity_type  text   NOT NULL,
    entity_id    uuid   NOT NULL,
    name         text   NOT NULL,
    events       bigint NOT NULL,
    PRIMARY KEY (day, entity_type, entity_id, name)
);
CREATE INDEX analytics_entity_days_entity_idx ON irl.analytics_entity_days (entity_id, day);
