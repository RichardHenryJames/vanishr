package app.irlaround.api.safety;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.AdminReport;
import app.irlaround.api.model.Dtos.TargetRef;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Resolving a report applies a real effect, records it (moderation_actions and audit_log), closes every open report on the same
 * target and tells the reporters, without ever saying who or what was reported.
 */
@Service
public class ReportResolution {
    public static final List<String> ACTIONS = List.of("dismiss", "hide", "remove", "warn", "suspend");

    /** Body of POST /v1/admin/reports/{id}/resolve. For warn the note is the message the person receives; otherwise it is internal. */
    public record ResolveInput(String action, String note) { }

    private record Report(String targetType, String targetId, String status) { }

    private final Db db;
    private final Targets targets;
    private final ContentModeration content;
    private final Sanctions sanctions;
    private final ModerationLog moderation;
    private final AuditLog audit;
    private final Notices notices;
    private final ReportQueue queue;

    public ReportResolution(Db db, Targets targets, ContentModeration content, Sanctions sanctions, ModerationLog moderation, AuditLog audit,
                            Notices notices, ReportQueue queue) {
        this.db = db;
        this.targets = targets;
        this.content = content;
        this.sanctions = sanctions;
        this.moderation = moderation;
        this.audit = audit;
        this.notices = notices;
        this.queue = queue;
    }

    @Transactional
    public AdminReport resolve(UUID actor, UUID reportId, ResolveInput input) {
        String action = input == null || input.action() == null ? "" : input.action();
        String note = input == null ? null : Text.clean(input.note());
        Text.checks()
                .require(ACTIONS.contains(action), "action", "Choose dismiss, hide, remove, warn or suspend.")
                .require(note == null || note.length() <= 1000, "note", "Use at most 1000 characters.")
                .require(!action.equals("warn") || (note != null && note.length() >= 3), "note", "Write the message the person will receive.")
                .verify();

        Report report = db.one("SELECT target_type, target_id, status FROM irl.reports WHERE id = :id", Db.p("id", reportId),
                (rs, i) -> new Report(rs.getString("target_type"), rs.getString("target_id"), rs.getString("status"))).orElseThrow(ApiException::notFound);
        db.one("SELECT pg_advisory_xact_lock(hashtext(:k))", Db.p("k", "report-target:" + report.targetType() + ":" + report.targetId()), (rs, i) -> 1);
        String status = db.one("SELECT status FROM irl.reports WHERE id = :id FOR UPDATE", Db.p("id", reportId), (rs, i) -> rs.getString("status"))
                .orElseThrow(ApiException::notFound);
        if (!status.equals("open") && !status.equals("reviewing")) throw ApiException.conflict("This report has already been handled.");

        String type = report.targetType();
        String targetId = report.targetId();
        boolean dismiss = action.equals("dismiss");
        var info = targets.info(type, targetId).orElse(null);
        if (!dismiss && info == null) throw ApiException.conflict("The reported item no longer exists. Dismiss the report.");
        if (type.equals("user") && (action.equals("hide") || action.equals("remove")))
            throw ApiException.badRequest("Use warn or suspend for a person.");

        UUID owner = info == null ? null : info.owner();
        // Dismissing a report about something hidden automatically puts it back.
        if (dismiss && db.exists("SELECT 1 FROM irl.moderation_actions a WHERE a.target_type = :t AND a.target_id = :i AND a.action = 'hide' "
                + "AND a.moderator_id IS NULL AND NOT EXISTS (SELECT 1 FROM irl.moderation_actions b WHERE b.target_type = a.target_type "
                + "AND b.target_id = a.target_id AND b.created_at > a.created_at)", Db.p("t", type, "i", targetId)) && content.restore(type, targetId)) {
            moderation.record(actor, "restore", type, targetId, reportId, note);
        }
        switch (action) {
            case "hide", "remove" -> {
                content.apply(type, targetId, action.equals("remove"));
                moderation.record(actor, action, type, targetId, reportId, note);
                notices.send(owner, "moderation", "content_removed", null, null, none(), "report-owner:" + reportId);
            }
            case "warn" -> {
                moderation.record(actor, "warn", type, targetId, reportId, note);
                notices.send(owner, "moderation", "warning", null, note, none(), "report-owner:" + reportId);
            }
            case "suspend" -> {
                if (!type.equals("user")) {
                    content.apply(type, targetId, true);
                    moderation.record(actor, "remove", type, targetId, reportId, note);
                }
                if (owner != null) sanctions.suspend(actor, owner, note, reportId, false);
            }
            default -> { }
        }

        List<UUID[]> closed = db.list("UPDATE irl.reports SET status = :s, resolved_by = :a, resolved_at = now(), resolution_note = :n "
                        + "WHERE target_type = :t AND target_id = :i AND status IN ('open', 'reviewing') RETURNING id, reporter_id",
                Db.p("s", dismiss ? "dismissed" : "actioned", "a", actor, "n", note, "t", type, "i", targetId),
                (rs, i) -> new UUID[]{Db.uuid(rs, "id"), Db.uuid(rs, "reporter_id")});
        if (!dismiss) {
            for (UUID[] pair : closed) notices.send(pair[1], "moderation", "report_actioned", null, null, none(), "report:" + pair[0]);
        }
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("action", action);
        meta.put("targetType", type);
        meta.put("targetId", targetId);
        meta.put("reportsClosed", closed.size());
        if (note != null) meta.put("note", note);
        audit.record(actor, "report.resolve", "report", reportId.toString(), meta);
        return queue.one(reportId);
    }

    private static TargetRef none() {
        return new TargetRef("none", null, null, null, null);
    }
}
