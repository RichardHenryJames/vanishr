package app.irlaround.api.admin;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import app.irlaround.api.analytics.AnalyticsRollups;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/**
 * Sample moderation queue and about 30 days of synthetic analytics so the admin dashboards have something to show in development
 * (order 70: after users, content and the social graph exist). Everything is flagged: reports start with "[Sample report]" and
 * target only demo content, analytics rows carry {"demo": true} in props. Safe to run twice.
 */
@Component
public class AdminDemoSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(AdminDemoSeeder.class);
    static final String MARKER = "[Sample report]";
    static final int DAYS = 30;

    private record Target(String type, UUID id, UUID owner) { }

    private final Db db;
    private final AnalyticsRollups rollups;

    public AdminDemoSeeder(Db db, AnalyticsRollups rollups) {
        this.db = db;
        this.rollups = rollups;
    }

    @Override
    public int order() {
        return 70;
    }

    @Override
    public void seed() {
        int reports = seedReports();
        int events = seedAnalytics();
        log.info("Demo admin data: {} sample reports, {} sample analytics events", reports, events);
    }

    private int seedReports() {
        if (db.exists("SELECT 1 FROM irl.reports WHERE details LIKE :m", Db.p("m", MARKER + "%"))) return 0;
        List<Target> targets = new ArrayList<>();
        db.list("SELECT id, created_by FROM irl.events WHERE confidence = 'demo' AND status = 'published' ORDER BY created_at, id LIMIT 4", Db.p(),
                (rs, i) -> targets.add(new Target("event", Db.uuid(rs, "id"), Db.uuid(rs, "created_by"))));
        db.list("SELECT id, owner_id FROM irl.communities WHERE confidence = 'demo' AND status = 'active' ORDER BY created_at, id LIMIT 2", Db.p(),
                (rs, i) -> targets.add(new Target("community", Db.uuid(rs, "id"), Db.uuid(rs, "owner_id"))));
        List<UUID> people = db.column("SELECT id FROM irl.users WHERE status = 'active' AND role = 'user' ORDER BY created_at, id LIMIT 12", Db.p(), UUID.class);
        UUID staff = db.column("SELECT id FROM irl.users WHERE status = 'active' AND role IN ('admin', 'moderator') ORDER BY role, created_at LIMIT 1", Db.p(), UUID.class)
                .stream().findFirst().orElse(null);
        if (targets.isEmpty() || people.size() < 2) return 0;
        String[] reasons = {"spam", "misleading", "scam", "duplicate", "other", "harassment"};
        String[] states = {"open", "open", "reviewing", "actioned", "dismissed", "open"};
        int created = 0;
        for (int i = 0; i < Math.min(targets.size(), states.length); i++) {
            Target target = targets.get(i);
            UUID reporter = people.stream().filter(p -> !p.equals(target.owner())).skip(i % 3).findFirst().orElse(null);
            if (reporter == null) continue;
            String status = states[i];
            boolean closed = status.equals("actioned") || status.equals("dismissed");
            created += db.update("INSERT INTO irl.reports (reporter_id, target_type, target_id, reason, details, status, resolved_by, resolved_at, resolution_note) "
                            + "VALUES (:r, :t, :i, :reason, :d, :s, :by, :at, :n) ON CONFLICT DO NOTHING",
                    Db.p("r", reporter, "t", target.type(), "i", target.id().toString(), "reason", reasons[i % reasons.length],
                            "d", MARKER + " Looks like a " + reasons[i % reasons.length] + " listing.", "s", status, "by", closed ? staff : null,
                            "at", closed ? Instant.now() : null, "n", closed ? "Sample resolution for the demo queue." : null));
        }
        return created;
    }

    private int seedAnalytics() {
        if (db.exists("SELECT 1 FROM irl.analytics_events WHERE jsonb_exists(props, 'demo')", Db.p())) return 0;
        List<UUID> cities = db.column("SELECT id FROM irl.cities WHERE status = 'live' ORDER BY sort_order LIMIT 8", Db.p(), UUID.class);
        List<UUID> events = db.column("SELECT id FROM irl.events WHERE confidence = 'demo' AND status = 'published' ORDER BY created_at, id LIMIT 40", Db.p(), UUID.class);
        List<UUID> users = db.column("SELECT id FROM irl.users WHERE status = 'active' AND role = 'user' ORDER BY created_at, id LIMIT 15", Db.p(), UUID.class);
        if (cities.isEmpty()) return 0;
        Random random = new Random(70);
        LocalDate today = rollups.today();
        String[] platforms = {"android", "android", "ios", "web"};
        List<MapSqlParameterSource> rows = new ArrayList<>();
        for (int back = DAYS - 1; back >= 0; back--) {
            LocalDate day = today.minusDays(back);
            int actors = 20 + (DAYS - 1 - back) * 2 + random.nextInt(8);
            for (int a = 0; a < actors; a++) {
                UUID anon = UUID.nameUUIDFromBytes(("demo-install-" + a).getBytes(StandardCharsets.UTF_8));
                UUID user = a < users.size() && a % 3 == 0 ? users.get(a) : null;
                UUID city = cities.get(a % cities.size());
                String platform = platforms[a % platforms.length];
                int second = 3600 * 8 + random.nextInt(3600 * 14);
                Instant at = day.atStartOfDay().toInstant(ZoneOffset.UTC).plusSeconds(second);
                if (at.isAfter(Instant.now())) at = Instant.now().minusSeconds(60);
                rows.add(row(at, "app_open", anon, user, city, platform, null, null));
                int views = 2 + random.nextInt(6);
                for (int v = 0; v < views && !events.isEmpty(); v++) {
                    UUID event = events.get(random.nextInt(events.size()));
                    rows.add(row(at.plusSeconds(10 + v * 5L), "event_impression", anon, user, city, platform, "event", event));
                    if (random.nextInt(4) == 0) rows.add(row(at.plusSeconds(12 + v * 5L), "event_click", anon, user, city, platform, "event", event));
                    if (random.nextInt(10) == 0) rows.add(row(at.plusSeconds(40 + v), "event_save", anon, user, city, platform, "event", event));
                    if (random.nextInt(12) == 0) rows.add(row(at.plusSeconds(45 + v), "event_interested", anon, user, city, platform, "event", event));
                    if (random.nextInt(40) == 0) rows.add(row(at.plusSeconds(50 + v), "event_going", anon, user, city, platform, "event", event));
                    if (random.nextInt(60) == 0) rows.add(row(at.plusSeconds(55 + v), "event_share", anon, user, city, platform, "event", event));
                }
                if (user != null && random.nextInt(8) == 0) rows.add(row(at.plusSeconds(90), "going_set", anon, user, city, platform, null, null));
                if (user != null && random.nextInt(15) == 0) rows.add(row(at.plusSeconds(95), "plan_created", anon, user, city, platform, null, null));
            }
        }
        for (int from = 0; from < rows.size(); from += 2000)
            db.batch("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, user_id, city_id, entity_type, entity_id, surface, platform, props) "
                    + "VALUES (:at, :name, :anon, :user, :city, :et, :ei, 'demo', :platform, '{\"demo\": true}'::jsonb)", rows.subList(from, Math.min(rows.size(), from + 2000)));
        for (int back = DAYS; back >= 1; back--) rollups.rollupDay(today.minusDays(back));
        return rows.size();
    }

    private static MapSqlParameterSource row(Instant at, String name, UUID anon, UUID user, UUID city, String platform, String entityType, UUID entity) {
        return Db.p("at", at, "name", name, "anon", anon, "user", user, "city", city, "platform", platform, "et", entityType, "ei", entity);
    }
}
