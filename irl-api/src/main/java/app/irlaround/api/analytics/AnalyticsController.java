package app.irlaround.api.analytics;

import java.util.UUID;
import app.irlaround.api.admin.Staff;
import app.irlaround.api.analytics.AnalyticsIngest.Batch;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.AnalyticsSummary;
import app.irlaround.api.model.Dtos.OrganizerAnalytics;
import app.irlaround.api.security.IrlSecurity;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AnalyticsController {
    public static final int BATCHES_PER_MINUTE = 30;

    private final AnalyticsIngest ingest;
    private final AnalyticsSummaries summaries;
    private final OrganizerStats organizerStats;
    private final Staff staff;
    private final RateLimits limits;

    public AnalyticsController(AnalyticsIngest ingest, AnalyticsSummaries summaries, OrganizerStats organizerStats, Staff staff, RateLimits limits) {
        this.ingest = ingest;
        this.summaries = summaries;
        this.organizerStats = organizerStats;
        this.staff = staff;
        this.limits = limits;
    }

    /** Public. The user id is recorded only when a valid bearer token came with the request; 202 for anything that parses as JSON. */
    @PostMapping("/v1/analytics/events")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void events(@RequestBody Batch batch, HttpServletRequest request) {
        Object client = request.getAttribute("irl.client");
        limits.require("analytics:" + (client != null ? client : IrlSecurity.clientKey(request)), BATCHES_PER_MINUTE, 60);
        ingest.ingest(batch, Viewer.idOrNull());
    }

    @GetMapping("/v1/admin/analytics")
    public AnalyticsSummary summary(@RequestParam(required = false) String from, @RequestParam(required = false) String to,
                                    @RequestParam(required = false) String city) {
        staff.staff();
        return summaries.summary(from, to, city);
    }

    @GetMapping("/v1/organizers/{id}/analytics")
    public OrganizerAnalytics organizer(@PathVariable UUID id, @RequestParam(required = false) Integer days) {
        return organizerStats.get(id, Viewer.require(), days);
    }
}
