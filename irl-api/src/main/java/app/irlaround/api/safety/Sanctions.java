package app.irlaround.api.safety;

import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Db;
import app.irlaround.api.security.Accounts;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Account-level sanctions shared by the user admin endpoints and report resolution: suspend, restore and role changes, with
 * the safeguards (nobody acts on themselves, only admins act on staff, the last admin is protected).
 */
@Component
public class Sanctions {
    public static final java.util.List<String> ROLES = java.util.List.of("user", "moderator", "admin");

    private record Row(String role, String status) { }

    private final Db db;
    private final Accounts accounts;
    private final AuditLog audit;
    private final ModerationLog moderation;

    public Sanctions(Db db, Accounts accounts, AuditLog audit, ModerationLog moderation) {
        this.db = db;
        this.accounts = accounts;
        this.audit = audit;
        this.moderation = moderation;
    }

    /** @return false when the person was already suspended and {@code failIfAlready} is off */
    @Transactional
    public boolean suspend(UUID actor, UUID target, String reason, UUID reportId, boolean failIfAlready) {
        Row row = lock(target);
        guard(actor, target, row);
        if ("suspended".equals(row.status())) {
            if (failIfAlready) throw ApiException.conflict("That account is already suspended.");
            return false;
        }
        if (!"active".equals(row.status())) throw ApiException.notFound();
        if ("admin".equals(row.role())) requireAnotherAdmin(target);
        db.update("UPDATE irl.users SET status = 'suspended', updated_at = now() WHERE id = :id", Db.p("id", target));
        db.update("UPDATE irl.refresh_tokens SET revoked_at = now() WHERE user_id = :id AND revoked_at IS NULL", Db.p("id", target));
        invalidate(target);
        moderation.record(actor, "suspend_user", "user", target.toString(), reportId, reason);
        audit.record(actor, "user.suspend", "user", target.toString(), meta(reason, reportId));
        return true;
    }

    @Transactional
    public void restore(UUID actor, UUID target, String reason) {
        Row row = lock(target);
        guard(actor, target, row);
        if (!"suspended".equals(row.status())) throw ApiException.conflict("That account is not suspended.");
        db.update("UPDATE irl.users SET status = 'active', updated_at = now() WHERE id = :id", Db.p("id", target));
        invalidate(target);
        moderation.record(actor, "unsuspend_user", "user", target.toString(), null, reason);
        audit.record(actor, "user.restore", "user", target.toString(), meta(reason, null));
    }

    /** Admin only (the caller checks); an admin cannot change their own role, and the last active admin cannot be demoted. */
    @Transactional
    public void setRole(UUID actor, UUID target, String role) {
        if (!ROLES.contains(role)) throw ApiException.invalid("role", "Choose user, moderator or admin.");
        if (!"admin".equals(accounts.role(actor))) throw ApiException.forbidden();
        if (actor.equals(target)) throw ApiException.conflict("You can't change your own role.");
        Row row = lock(target);
        if (row == null || "deleted".equals(row.status())) throw ApiException.notFound();
        if (row.role().equals(role)) return;
        if ("admin".equals(row.role())) requireAnotherAdmin(target);
        db.update("UPDATE irl.users SET role = :r, updated_at = now() WHERE id = :id", Db.p("r", role, "id", target));
        invalidate(target);
        moderation.record(actor, "change_role", "user", target.toString(), null, row.role() + " -> " + role);
        audit.record(actor, "user.role", "user", target.toString(), Map.of("from", row.role(), "to", role));
    }

    private Row lock(UUID target) {
        return db.one("SELECT role, status FROM irl.users WHERE id = :id FOR UPDATE", Db.p("id", target),
                (rs, i) -> new Row(rs.getString("role"), rs.getString("status"))).orElseThrow(ApiException::notFound);
    }

    private void guard(UUID actor, UUID target, Row row) {
        if (actor.equals(target)) throw ApiException.conflict("You can't do that to your own account.");
        boolean targetIsStaff = "admin".equals(row.role()) || "moderator".equals(row.role());
        if (targetIsStaff && !"admin".equals(accounts.role(actor))) throw ApiException.forbidden("Only an admin can do that to staff.");
        if ("deleted".equals(row.status())) throw ApiException.notFound();
    }

    /** Locks the active admins so two simultaneous changes cannot both remove the last one. */
    private void requireAnotherAdmin(UUID target) {
        long others = db.list("SELECT id FROM irl.users WHERE role = 'admin' AND status = 'active' AND id <> :id FOR UPDATE", Db.p("id", target),
                (rs, i) -> Db.uuid(rs, "id")).size();
        if (others == 0) throw ApiException.conflict("That is the last admin. Make someone else an admin first.");
    }

    private void invalidate(UUID target) {
        accounts.invalidate(target);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { accounts.invalidate(target); }
            });
        }
    }

    private static Map<String, Object> meta(String reason, UUID reportId) {
        Map<String, Object> meta = new java.util.LinkedHashMap<>();
        if (reason != null) meta.put("reason", reason);
        if (reportId != null) meta.put("reportId", reportId.toString());
        return meta;
    }
}
