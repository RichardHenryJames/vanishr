package app.irlaround.api.users;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * Erasure and export of the base user data: push devices, follows, blocks, notifications, search history, referral, and the rows
 * that only exist for the person (profile, interests, preferences). The users row itself is anonymised by {@link MeDeletion}.
 * Ordered first: {@link MeExport} keeps the first section of each name, and these are the complete ones.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class MeData implements Spi.ErasureContributor, Spi.ExportContributor {
    private static final int NOTIFICATION_LIMIT = 1000;
    private final Db db;

    public MeData(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        var p = Db.p("u", userId);
        db.update("DELETE FROM irl.push_tokens WHERE user_id = :u", p);
        db.update("DELETE FROM irl.user_interests WHERE user_id = :u", p);
        db.update("DELETE FROM irl.user_preferences WHERE user_id = :u", p);
        db.update("DELETE FROM irl.user_profiles WHERE user_id = :u", p);
        db.update("DELETE FROM irl.follows WHERE follower_id = :u OR followee_id = :u", p);
        db.update("DELETE FROM irl.blocks WHERE blocker_id = :u OR blocked_id = :u", p);
        db.update("DELETE FROM irl.notifications WHERE user_id = :u OR actor_id = :u", p);
        db.update("DELETE FROM irl.search_history WHERE user_id = :u", p);
        db.update("DELETE FROM irl.idempotency_keys WHERE user_id = :u", p);
        db.update("DELETE FROM irl.referral_signups WHERE referee_id = :u", p);
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        var p = Db.p("u", userId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pushDevices", db.list("SELECT platform, device_label, created_at, last_seen_at FROM irl.push_tokens WHERE user_id = :u ORDER BY created_at",
                p, (rs, i) -> row("platform", rs.getString("platform"), "deviceLabel", rs.getString("device_label"),
                        "createdAt", Db.instant(rs, "created_at"), "lastSeenAt", Db.instant(rs, "last_seen_at"))));
        out.put("following", db.list("SELECT u.username, u.display_name, f.status, f.created_at FROM irl.follows f JOIN irl.users u ON u.id = f.followee_id "
                        + "WHERE f.follower_id = :u ORDER BY f.created_at DESC", p,
                (rs, i) -> row("username", rs.getString("username"), "displayName", rs.getString("display_name"),
                        "status", rs.getString("status"), "since", Db.instant(rs, "created_at"))));
        out.put("followers", db.list("SELECT u.username, u.display_name, f.status, f.created_at FROM irl.follows f JOIN irl.users u ON u.id = f.follower_id "
                        + "WHERE f.followee_id = :u ORDER BY f.created_at DESC", p,
                (rs, i) -> row("username", rs.getString("username"), "displayName", rs.getString("display_name"),
                        "status", rs.getString("status"), "since", Db.instant(rs, "created_at"))));
        out.put("blocks", db.list("SELECT u.username, b.created_at FROM irl.blocks b JOIN irl.users u ON u.id = b.blocked_id "
                        + "WHERE b.blocker_id = :u ORDER BY b.created_at DESC", p,
                (rs, i) -> row("username", rs.getString("username"), "since", Db.instant(rs, "created_at"))));
        out.put("notifications", db.list("SELECT type, title, body, read_at, created_at FROM irl.notifications WHERE user_id = :u "
                        + "ORDER BY created_at DESC LIMIT " + NOTIFICATION_LIMIT, p,
                (rs, i) -> row("type", rs.getString("type"), "title", rs.getString("title"), "body", rs.getString("body"),
                        "readAt", Db.instant(rs, "read_at"), "createdAt", Db.instant(rs, "created_at"))));
        out.put("searchHistory", db.list("SELECT query, created_at FROM irl.search_history WHERE user_id = :u ORDER BY created_at DESC", p,
                (rs, i) -> row("query", rs.getString("query"), "searchedAt", Db.instant(rs, "created_at"))));
        out.put("referral", db.one("SELECT u.referral_code, "
                        + "(SELECT count(*) FROM irl.referral_signups WHERE referrer_id = u.id) AS signups, "
                        + "(SELECT signed_up_at FROM irl.referral_signups WHERE referee_id = u.id) AS referred_at FROM irl.users u WHERE u.id = :u", p,
                (rs, i) -> row("code", rs.getString("referral_code"), "signups", rs.getLong("signups"), "referredAt", Db.instant(rs, "referred_at")))
                .orElse(Map.of()));
        return out;
    }

    private static Map<String, Object> row(Object... pairs) {
        Map<String, Object> row = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) row.put((String) pairs[i], pairs[i + 1]);
        return row;
    }
}
