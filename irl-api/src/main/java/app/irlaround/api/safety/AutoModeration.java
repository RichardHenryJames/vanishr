package app.irlaround.api.safety;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Moderation that does not wait for a person: members' content goes live unless the account recently had something taken down,
 * and content reported by several established accounts is hidden until someone looks. Admins are told either way and can restore.
 */
@Component
public class AutoModeration {
    private static final String TAKEN_DOWN = "('hide', 'remove', 'reject', 'warn', 'suspend_user')";

    private final Db db;
    private final ContentModeration content;
    private final ModerationLog log;
    private final Notices notices;
    private final IrlProperties.Moderation settings;

    public AutoModeration(Db db, ContentModeration content, ModerationLog log, Notices notices, IrlProperties properties) {
        this.db = db;
        this.content = content;
        this.log = log;
        this.notices = notices;
        this.settings = properties.moderation();
    }

    /** May this account's new content go live without review? */
    public boolean publishes(UUID user) {
        return settings.autoPublish() && inGoodStanding(user);
    }

    /** Nothing of this account's was taken down, and it was not warned or suspended, in the last 90 days. */
    public boolean inGoodStanding(UUID user) {
        return !db.exists("SELECT 1 FROM irl.moderation_actions a WHERE a.created_at > now() - interval '90 days' "
                + "AND a.action IN " + TAKEN_DOWN + " AND ((a.target_type = 'user' AND a.target_id = :id) "
                + "OR (a.target_type = 'event' AND EXISTS (SELECT 1 FROM irl.events e WHERE e.id::text = a.target_id AND e.created_by = :u)) "
                + "OR (a.target_type = 'venue' AND EXISTS (SELECT 1 FROM irl.venues v WHERE v.id::text = a.target_id AND v.created_by = :u)) "
                + "OR (a.target_type = 'venue_photo' AND EXISTS (SELECT 1 FROM irl.venue_photos p WHERE p.media_id::text = a.target_id AND p.user_id = :u)) "
                + "OR (a.target_type = 'community' AND EXISTS (SELECT 1 FROM irl.communities c WHERE c.id::text = a.target_id AND c.owner_id = :u)))",
                Db.p("id", user.toString(), "u", user));
    }

    /**
     * Called after a report is stored. Accounts younger than a day do not count, so a burst of new accounts cannot take anything
     * down. Sexual content and underage users hide one report earlier.
     */
    @Transactional
    public void reported(String type, String id, String reason, UUID owner) {
        boolean urgent = "sexual".equals(reason) || "underage".equals(reason);
        int needed = Math.max(1, settings.hideAfterReports() - (urgent ? 1 : 0));
        long reporters = db.count("SELECT count(DISTINCT r.reporter_id) FROM irl.reports r JOIN irl.users u ON u.id = r.reporter_id "
                + "WHERE r.target_type = :t AND r.target_id = :i AND r.status IN ('open', 'reviewing') AND u.created_at < now() - interval '1 day'",
                Db.p("t", type, "i", id));
        boolean hidden = false;
        // People are never suspended automatically; plans would be cancelled and messages deleted for good, so those wait too.
        if (reporters >= needed && !List.of("user", "message", "plan").contains(type) && content.apply(type, id, false)) {
            hidden = true;
            log.record(null, "hide", type, id, null, "hidden automatically after " + reporters + " reports");
            notices.send(owner, "moderation", "content_hidden", null, null, null, "auto-hide:" + type + ":" + id);
        }
        if (hidden || urgent) alertAdmins(type, id, hidden);
    }

    private void alertAdmins(String type, String id, boolean hidden) {
        List<UUID> admins = db.column("SELECT id FROM irl.users WHERE role = 'admin' AND status = 'active'", Db.p(), UUID.class);
        for (UUID admin : admins) {
            notices.send(admin, "moderation", hidden ? "admin_hidden" : "admin_urgent", null, null, (TargetRef) null,
                    "report-alert:" + type + ":" + id + ":" + hidden);
        }
    }
}
