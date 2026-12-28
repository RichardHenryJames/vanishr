package app.irlaround.api.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AdminDemoSeederTest extends AdminTestSupport {
    @Autowired AdminDemoSeeder seeder;
    private final List<UUID> flagged = new ArrayList<>();

    /** Test classes share one database: fixtures flagged 'demo' here must not be counted by the demo-seeder tests elsewhere. */
    @AfterEach
    void unflagFixtures() {
        if (flagged.isEmpty()) return;
        db.update("UPDATE irl.events SET confidence = 'confirmed' WHERE id IN (:ids)", Db.p("ids", flagged));
        db.update("UPDATE irl.communities SET confidence = 'confirmed' WHERE id IN (:ids)", Db.p("ids", flagged));
    }

    @Test
    void seedsFlaggedSampleReportsAndAMonthOfAnalyticsAndIsSafeToRunTwice() throws Exception {
        TestUser owner = newUser("demoowner"), reporter1 = newUser("demoa"), reporter2 = newUser("demob"), mod = moderator();
        UUID event1 = newEvent(owner.id(), "published"), event2 = newEvent(owner.id(), "published"), event3 = newEvent(owner.id(), "published"), real = newEvent(owner.id(), "published");
        db.update("UPDATE irl.events SET confidence = 'demo' WHERE id IN (:a, :b, :c)", Db.p("a", event1, "b", event2, "c", event3));
        UUID community = newCommunity(owner.id(), "active");
        db.update("UPDATE irl.communities SET confidence = 'demo' WHERE id = :c", Db.p("c", community));
        flagged.addAll(List.of(event1, event2, event3, community));

        assertThat(seeder.order()).isEqualTo(70);
        seeder.seed();

        long reports = db.count("SELECT count(*) FROM irl.reports WHERE details LIKE '[Sample report]%'", Db.p());
        assertThat(reports).isGreaterThanOrEqualTo(3);
        assertThat(db.column("SELECT DISTINCT status FROM irl.reports WHERE details LIKE '[Sample report]%'", Db.p(), String.class)).contains("open");
        assertThat(db.column("SELECT DISTINCT target_type FROM irl.reports WHERE details LIKE '[Sample report]%'", Db.p(), String.class)).containsAnyOf("event", "community");
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE details LIKE '[Sample report]%' AND target_id = :r", Db.p("r", real.toString()))).isZero();
        long analytics = db.count("SELECT count(*) FROM irl.analytics_events WHERE jsonb_exists(props, 'demo')", Db.p());
        assertThat(analytics).isGreaterThan(5000);
        assertThat(db.count("SELECT count(DISTINCT occurred_at::date) FROM irl.analytics_events WHERE jsonb_exists(props, 'demo')", Db.p())).isGreaterThanOrEqualTo(29);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_daily WHERE name = 'event_impression' AND day < current_date - 7", Db.p())).isGreaterThan(0);
        // the dashboard has numbers to show
        var summary = get("/v1/admin/analytics", mod).json();
        assertThat(summary.path("impressions").asLong()).isGreaterThan(1000);
        assertThat(summary.path("dau").asLong()).isGreaterThan(10);
        assertThat(summary.path("daily")).hasSize(30);
        assertThat(get("/v1/admin/reports?status=open&limit=50", mod).json().path("items").toString()).contains("Sample report");

        seeder.seed();
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE details LIKE '[Sample report]%'", Db.p())).isEqualTo(reports);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE jsonb_exists(props, 'demo')", Db.p())).isEqualTo(analytics);
    }
}
