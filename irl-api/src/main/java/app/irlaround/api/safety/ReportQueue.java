package app.irlaround.api.safety;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.Keyset;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.AdminReport;
import app.irlaround.api.model.Dtos.TargetPreview;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** The moderation queue: reports with the reporter, a preview of the target and how many open reports it has. */
@Component
public class ReportQueue {
    private static final List<String> STATUSES = List.of("open", "reviewing", "actioned", "dismissed", "all");

    private record Row(UUID id, UUID reporter, String targetType, String targetId, String reason, String details, String status,
                       java.time.Instant createdAt, long openOnTarget) { }

    private final Db db;
    private final Users users;
    private final Targets targets;

    public ReportQueue(Db db, Users users, Targets targets) {
        this.db = db;
        this.users = users;
        this.targets = targets;
    }

    /**
     * @param status open (also includes reviewing; oldest first, it is the work queue), reviewing, actioned, dismissed or all (newest first)
     */
    public Cursors.Page<AdminReport> page(String status, String targetType, String cursor, Integer requestedLimit) {
        String wanted = status == null || status.isBlank() ? "open" : status;
        if (!STATUSES.contains(wanted)) throw ApiException.invalid("status", "Use open, reviewing, actioned, dismissed or all.");
        if (targetType != null && !targetType.isBlank() && !Targets.TYPES.contains(targetType)) throw ApiException.invalid("targetType", "Unknown target type.");
        int limit = Cursors.limit(requestedLimit);
        boolean ascending = wanted.equals("open");
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (wanted.equals("open")) sql.append(" AND r.status IN ('open', 'reviewing')");
        else if (!wanted.equals("all")) {
            sql.append(" AND r.status = :status");
            Db.add(p, "status", wanted);
        }
        if (targetType != null && !targetType.isBlank()) {
            sql.append(" AND r.target_type = :tt");
            Db.add(p, "tt", targetType);
        }
        Keyset.after(sql, p, cursor, "r.created_at", "r.id", ascending, true);
        sql.append(Keyset.order("r.created_at", "r.id", ascending)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, ReportQueue::row);
        return Keyset.page(rows, limit, Row::createdAt, Row::id, this::map);
    }

    public AdminReport one(UUID id) {
        List<Row> rows = db.list(select() + " WHERE r.id = :id", Db.p("id", id), ReportQueue::row);
        if (rows.isEmpty()) throw ApiException.notFound();
        return map(rows).get(0);
    }

    private static String select() {
        return "SELECT r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at, "
                + "(SELECT count(*) FROM irl.reports x WHERE x.target_type = r.target_type AND x.target_id = r.target_id AND x.status IN ('open', 'reviewing')) AS open_on_target "
                + "FROM irl.reports r";
    }

    private static Row row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Row(Db.uuid(rs, "id"), Db.uuid(rs, "reporter_id"), rs.getString("target_type"), rs.getString("target_id"), rs.getString("reason"),
                rs.getString("details"), rs.getString("status"), Db.instant(rs, "created_at"), rs.getLong("open_on_target"));
    }

    private List<AdminReport> map(List<Row> rows) {
        Map<UUID, UserSummary> reporters = users.summaries(rows.stream().map(Row::reporter).toList());
        return rows.stream().map(r -> new AdminReport(r.id(), reporters.get(r.reporter()), r.targetType(), r.targetId(), r.reason(), r.details(),
                r.status(), r.createdAt(), targets.info(r.targetType(), r.targetId()).map(i -> new TargetPreview(i.title(), i.path())).orElse(null),
                r.openOnTarget())).toList();
    }
}
