package app.irlaround.api.admin;

import java.time.Instant;
import app.irlaround.api.common.Db;
import org.springframework.stereotype.Service;

/** GET /v1/admin/overview: platform counts and the open queues, one query. */
@Service
public class AdminOverview {
    public record Counts(long users, long activeUsers, long suspendedUsers, long eventsPublished, long upcomingEvents, long venues,
                         long communities, long organizers, long verifiedOrganizers, long citiesLive, long sourcesEnabled) { }

    public record Queues(long eventsPending, long reportsOpen, long organizerRequests, long venuesPending, long communitiesPending) { }

    public record Overview(Instant generatedAt, Counts counts, Queues queues) { }

    private final Db db;

    public AdminOverview(Db db) {
        this.db = db;
    }

    public Overview get() {
        return db.one("SELECT "
                + "(SELECT count(*) FROM irl.users WHERE status <> 'deleted') AS users, "
                + "(SELECT count(*) FROM irl.users WHERE status = 'active') AS active_users, "
                + "(SELECT count(*) FROM irl.users WHERE status = 'suspended') AS suspended_users, "
                + "(SELECT count(*) FROM irl.events WHERE status = 'published') AS events_published, "
                + "(SELECT count(*) FROM irl.events WHERE status = 'published' AND starts_at >= now()) AS upcoming_events, "
                + "(SELECT count(*) FROM irl.venues WHERE status = 'active') AS venues, "
                + "(SELECT count(*) FROM irl.communities WHERE status = 'active') AS communities, "
                + "(SELECT count(*) FROM irl.organizers WHERE status = 'active') AS organizers, "
                + "(SELECT count(*) FROM irl.organizers WHERE verification_status = 'verified') AS verified_organizers, "
                + "(SELECT count(*) FROM irl.cities WHERE status = 'live') AS cities_live, "
                + "(SELECT count(*) FROM irl.event_sources WHERE enabled) AS sources_enabled, "
                + "(SELECT count(*) FROM irl.events WHERE status = 'pending_review') AS events_pending, "
                + "(SELECT count(*) FROM irl.reports WHERE status IN ('open', 'reviewing')) AS reports_open, "
                + "(SELECT count(*) FROM irl.organizer_verification_requests WHERE status = 'pending') AS organizer_requests, "
                + "(SELECT count(*) FROM irl.venues WHERE status = 'pending_review') AS venues_pending, "
                + "(SELECT count(*) FROM irl.communities WHERE status = 'pending_review') AS communities_pending", Db.p(),
                (rs, i) -> new Overview(Instant.now(),
                        new Counts(rs.getLong("users"), rs.getLong("active_users"), rs.getLong("suspended_users"), rs.getLong("events_published"),
                                rs.getLong("upcoming_events"), rs.getLong("venues"), rs.getLong("communities"), rs.getLong("organizers"),
                                rs.getLong("verified_organizers"), rs.getLong("cities_live"), rs.getLong("sources_enabled")),
                        new Queues(rs.getLong("events_pending"), rs.getLong("reports_open"), rs.getLong("organizer_requests"),
                                rs.getLong("venues_pending"), rs.getLong("communities_pending")))).orElseThrow();
    }
}
