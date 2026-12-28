package app.irlaround.api.admin;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.AdminUserRow;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.safety.Sanctions;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;

/** User administration: search, suspend, restore and roles. The rules live in {@link Sanctions}. */
@Service
public class AdminUsers {
    private static final List<String> STATUSES = List.of("active", "suspended", "deleted");

    private record Row(UUID id, String email, String role, String status, String citySlug, Instant createdAt, Instant lastSeenAt, long reports) { }

    private final Db db;
    private final Users users;
    private final Sanctions sanctions;
    private final Staff staff;

    public AdminUsers(Db db, Users users, Sanctions sanctions, Staff staff) {
        this.db = db;
        this.users = users;
        this.sanctions = sanctions;
        this.staff = staff;
    }

    /** Emails are only shown to admins, and only admins can search by email. */
    public Cursors.Page<AdminUserRow> list(UUID caller, String q, String status, String role, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !STATUSES.contains(status)) throw ApiException.invalid("status", "Use active, suspended or deleted.");
        if (role != null && !role.isBlank() && !Sanctions.ROLES.contains(role)) throw ApiException.invalid("role", "Use user, moderator or admin.");
        boolean admin = staff.isAdmin(caller);
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (status != null && !status.isBlank()) {
            sql.append(" AND u.status = :status");
            Db.add(p, "status", status);
        } else {
            sql.append(" AND u.status <> 'deleted'");
        }
        if (role != null && !role.isBlank()) {
            sql.append(" AND u.role = :role");
            Db.add(p, "role", role);
        }
        String term = Text.clean(q);
        if (term != null) {
            Db.add(p, "q", "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            sql.append(" AND (u.username::text ILIKE :q ESCAPE '\\' OR u.display_name ILIKE :q ESCAPE '\\'")
                    .append(admin ? " OR u.email::text ILIKE :q ESCAPE '\\')" : ")");
        }
        Keyset.after(sql, p, cursor, "u.created_at", "u.id", false, true);
        sql.append(Keyset.order("u.created_at", "u.id", false)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, AdminUsers::row);
        return Keyset.page(rows, limit, Row::createdAt, Row::id, shown -> map(shown, admin));
    }

    public AdminUserRow one(UUID caller, UUID id) {
        List<Row> rows = db.list(select() + " WHERE u.id = :id", Db.p("id", id), AdminUsers::row);
        if (rows.isEmpty()) throw ApiException.notFound();
        return map(rows, staff.isAdmin(caller)).get(0);
    }

    public AdminUserRow suspend(UUID actor, UUID target, String reason) {
        String cleaned = Text.clean(reason);
        Text.checks().require(cleaned != null && cleaned.length() >= 3, "reason", "Say why. The person's account stays locked until it is restored.")
                .require(cleaned == null || cleaned.length() <= 500, "reason", "Use at most 500 characters.").verify();
        sanctions.suspend(actor, target, cleaned, null, true);
        return one(actor, target);
    }

    public AdminUserRow restore(UUID actor, UUID target, String reason) {
        String cleaned = Text.clean(reason);
        Text.checks().require(cleaned == null || cleaned.length() <= 500, "reason", "Use at most 500 characters.").verify();
        sanctions.restore(actor, target, cleaned);
        return one(actor, target);
    }

    public AdminUserRow changeRole(UUID actor, UUID target, String role) {
        sanctions.setRole(actor, target, role);
        return one(actor, target);
    }

    private static String select() {
        return "SELECT u.id, u.email::text AS email, u.role, u.status, c.slug AS city_slug, u.created_at, u.last_seen_at, "
                + "(SELECT count(*) FROM irl.reports r WHERE r.target_type = 'user' AND r.target_id = u.id::text AND r.status <> 'dismissed') AS reports "
                + "FROM irl.users u LEFT JOIN irl.cities c ON c.id = u.city_id";
    }

    private static Row row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Row(Db.uuid(rs, "id"), rs.getString("email"), rs.getString("role"), rs.getString("status"), rs.getString("city_slug"),
                Db.instant(rs, "created_at"), Db.instant(rs, "last_seen_at"), rs.getLong("reports"));
    }

    private List<AdminUserRow> map(List<Row> rows, boolean admin) {
        Map<UUID, UserSummary> summaries = users.summaries(rows.stream().map(Row::id).toList());
        return rows.stream().map(r -> new AdminUserRow(summaries.get(r.id()), admin ? r.email() : null, r.role(), r.status(), r.citySlug(),
                r.createdAt(), r.lastSeenAt(), r.reports())).toList();
    }
}
