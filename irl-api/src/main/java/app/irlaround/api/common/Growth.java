package app.irlaround.api.common;

import java.util.UUID;
import org.springframework.stereotype.Component;

/** Referral conversion: the first meaningful action of a referred user. Call from any module after the action succeeds. */
@Component
public class Growth {
    private final Db db;

    public Growth(Db db) {
        this.db = db;
    }

    /** action: event_interest, event_going, event_save, plan_join, plan_create, community_join, follow, event_create. */
    public void firstAction(UUID user, String action) {
        if (user == null) return;
        db.update("UPDATE irl.referral_signups SET first_action = :a, first_action_at = now() WHERE referee_id = :u AND first_action IS NULL",
                Db.p("u", user, "a", action));
    }
}
