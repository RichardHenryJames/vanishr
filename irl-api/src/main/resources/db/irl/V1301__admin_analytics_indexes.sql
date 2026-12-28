-- Admin stream: indexes for the analytics summary, the nightly rollup and the retention job.
-- analytics_events had no index that starts with occurred_at, so "all events in a window" (distinct active users, rollups, chunked
-- retention deletes) would scan the whole table.
CREATE INDEX analytics_events_time_idx ON irl.analytics_events (occurred_at);
