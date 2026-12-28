package app.irlaround.api.social;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sample social graph between the demo users (usernames "demo.*"): everyone follows a few others, one person has a private profile
 * with a pending request, and a few notifications exist so the Activity tab is not empty. Nothing is added without demo users.
 */
@Component
public class SocialDemoSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(SocialDemoSeeder.class);

    private final Db db;

    public SocialDemoSeeder(Db db) {
        this.db = db;
    }

    @Override
    public int order() {
        return 60;
    }

    @Override
    @Transactional
    public void seed() {
        List<UUID> people = db.column("SELECT id FROM irl.users WHERE username LIKE 'demo.%' AND status = 'active' ORDER BY username LIMIT 200", Db.p(), UUID.class);
        if (people.size() < 3) {
            log.info("Demo social graph skipped: fewer than three demo users");
            return;
        }
        int n = people.size();
        for (int i = 0; i < n; i++) {
            for (int step : new int[]{1, 2, 5}) {
                UUID other = people.get((i + step) % n);
                if (other.equals(people.get(i))) continue;
                db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, 'accepted') ON CONFLICT DO NOTHING", Db.p("a", people.get(i), "b", other));
            }
        }
        UUID privateOne = people.get(n - 1);
        db.update("INSERT INTO irl.user_profiles (user_id, visibility) VALUES (:u, 'private') ON CONFLICT (user_id) DO NOTHING", Db.p("u", privateOne));
        db.update("DELETE FROM irl.follows WHERE followee_id = :u AND follower_id = :f", Db.p("u", privateOne, "f", people.get(0)));
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:f, :u, 'pending') ON CONFLICT DO NOTHING", Db.p("f", people.get(0), "u", privateOne));
        int notes = 0;
        for (int i = 0; i < Math.min(n, 6); i++) {
            UUID target = people.get(i);
            UUID actor = people.get((i + 1) % n);
            notes += db.update("INSERT INTO irl.notifications (user_id, type, title, body, actor_id, target, dedupe_key) "
                            + "SELECT :t, 'follow', u.display_name || ' started following you', NULL, u.id, jsonb_build_object('kind', 'user', 'id', u.id, 'username', u.username::text), :key "
                            + "FROM irl.users u WHERE u.id = :a ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING",
                    Db.p("t", target, "a", actor, "key", "demo:follow:" + actor));
        }
        log.info("Demo social graph ready ({} people, {} new notifications)", n, notes);
    }
}
