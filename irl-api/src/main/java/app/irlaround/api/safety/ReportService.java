package app.irlaround.api.safety;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

/** Filing a report: validation, visibility, self-report and duplicate checks, and the daily limit. */
@Service
public class ReportService {
    public static final int DAILY_LIMIT = 10;
    public static final int MAX_DETAILS = 1000;

    /** Body of POST /v1/reports (types.ts ReportInput). */
    public record ReportInput(String targetType, String targetId, String reason, String details) { }

    private final Db db;
    private final Targets targets;
    private final AutoModeration auto;

    public ReportService(Db db, Targets targets, AutoModeration auto) {
        this.db = db;
        this.targets = targets;
        this.auto = auto;
    }

    public void file(UUID reporter, ReportInput input) {
        if (input == null) throw ApiException.badRequest("The report is not valid.");
        String type = input.targetType() == null ? "" : input.targetType();
        String reason = input.reason() == null ? "" : input.reason();
        String details = Text.clean(input.details());
        Text.checks()
                .require(Targets.TYPES.contains(type), "targetType", "Choose what you are reporting.")
                .require(Targets.REASONS.contains(reason), "reason", "Choose a reason.")
                .require(input.targetId() != null && !input.targetId().isBlank() && input.targetId().length() <= 64, "targetId", "Say what you are reporting.")
                .require(details == null || details.codePointCount(0, details.length()) <= MAX_DETAILS, "details", "Use at most " + MAX_DETAILS + " characters.")
                .verify();
        String targetId = Targets.canonical(type, input.targetId().strip());
        if (targetId == null) throw ApiException.notFound();

        requireUnderDailyLimit(reporter);
        var hit = targets.visible(type, targetId, reporter).orElseThrow(ApiException::notFound);
        if (hit.own()) throw ApiException.invalid("targetId", type.equals("user") ? "You can't report yourself." : "You can't report your own content.");
        if (db.exists("SELECT 1 FROM irl.reports WHERE reporter_id = :r AND target_type = :t AND target_id = :i AND status IN ('open', 'reviewing')",
                Db.p("r", reporter, "t", type, "i", targetId)))
            throw ApiException.duplicate("You already reported this. We'll look at it soon.");
        try {
            db.update("INSERT INTO irl.reports (reporter_id, target_type, target_id, reason, details) VALUES (:r, :t, :i, :reason, :d)",
                    Db.p("r", reporter, "t", type, "i", targetId, "reason", reason, "d", details));
        } catch (DuplicateKeyException e) {
            throw ApiException.duplicate("You already reported this. We'll look at it soon.");
        }
        auto.reported(type, targetId, reason, hit.owner());
    }

    private void requireUnderDailyLimit(UUID reporter) {
        var window = db.one("SELECT count(*) AS n, min(created_at) AS oldest FROM irl.reports WHERE reporter_id = :r AND created_at > now() - interval '24 hours'",
                Db.p("r", reporter), (rs, i) -> new Object[]{rs.getLong("n"), Db.instant(rs, "oldest")}).orElseThrow();
        if ((Long) window[0] >= DAILY_LIMIT) {
            Instant oldest = (Instant) window[1];
            long wait = oldest == null ? 3600 : Math.max(60, Duration.between(Instant.now(), oldest.plus(Duration.ofHours(24))).toSeconds());
            throw ApiException.rateLimited(wait);
        }
    }
}
