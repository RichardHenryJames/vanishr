package app.irlaround.api.jobs;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.analytics.AnalyticsData;
import app.irlaround.api.common.Db;
import app.irlaround.api.safety.SafetyData;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

class JobsTest extends AdminTestSupport {
    @Autowired RetentionJobs retention;
    @Autowired JobRunner runner;
    @Autowired SafetyData safety;
    @Autowired AnalyticsData analytics;
    @Autowired(required = false) ThreadPoolTaskScheduler scheduler;

    @Test
    void rawAnalyticsPastTheRetentionWindowIsDeletedInChunksAndRecentRowsStay() {
        String marker = unique("retention").replace("-", "");
        db.update("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, platform, props) "
                + "SELECT now() - interval '70 days' - (g * interval '1 second'), 'app_open', gen_random_uuid(), 'web', jsonb_build_object('t', cast(:m AS text)) "
                + "FROM generate_series(1, 25000) g", Db.p("m", marker));
        db.update("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, platform, props) "
                + "SELECT now() - interval '5 days' - (g * interval '1 minute'), 'app_open', gen_random_uuid(), 'web', jsonb_build_object('t', cast(:m AS text)) "
                + "FROM generate_series(1, 10) g", Db.p("m", marker));
        db.update("INSERT INTO irl.analytics_actor_days (day, actor, is_user) VALUES (current_date - 130, gen_random_uuid(), false), (current_date - 5, gen_random_uuid(), false)", Db.p());
        db.update("INSERT INTO irl.analytics_entity_days (day, entity_type, entity_id, name, events) VALUES (current_date - 410, 'event', gen_random_uuid(), 'event_view', 1), "
                + "(current_date - 20, 'event', gen_random_uuid(), 'event_view', 1)", Db.p());
        Map<String, Long> counts = retention.purgeAnalytics();
        assertThat(counts.get("rawDeleted")).isGreaterThanOrEqualTo(25_000);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE props ->> 't' = :m AND occurred_at < now() - interval '60 days'", Db.p("m", marker))).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE props ->> 't' = :m", Db.p("m", marker))).isEqualTo(10);
        assertThat(counts.get("actorDaysDeleted")).isGreaterThanOrEqualTo(1);
        assertThat(counts.get("entityDaysDeleted")).isGreaterThanOrEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_actor_days WHERE day = current_date - 5", Db.p())).isGreaterThanOrEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_entity_days WHERE day = current_date - 20", Db.p())).isGreaterThanOrEqualTo(1);
        // nothing left to do the second time
        assertThat(retention.purgeAnalytics().get("rawDeleted")).isZero();
    }

    @Test
    void expiredCodesTokenFamiliesAndKeysAreRemovedAndLiveOnesKept() {
        TestUser user = newUser("tokens");
        UUID expiredFamily = UUID.randomUUID(), mixedFamily = UUID.randomUUID();
        db.update("INSERT INTO irl.email_otps (email, code_hash, expires_at) VALUES (:e1, :h, now() - interval '1 hour'), (:e2, :h, now() + interval '1 hour')",
                Db.p("e1", unique("old") + "@test.invalid", "e2", unique("new") + "@test.invalid", "h", new byte[]{1, 2, 3}));
        String[][] tokens = {{expiredFamily.toString(), "-3 days"}, {expiredFamily.toString(), "-1 days"}, {mixedFamily.toString(), "-2 days"}, {mixedFamily.toString(), "20 days"}};
        for (String[] token : tokens)
            db.update("INSERT INTO irl.refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES (:u, :f, :h, now() + cast(:d AS interval))",
                    Db.p("u", user.id(), "f", UUID.fromString(token[0]), "h", UUID.randomUUID().toString().getBytes(), "d", token[1]));
        db.update("INSERT INTO irl.idempotency_keys (user_id, key, endpoint, status, created_at) VALUES (:u, 'old-key-12345', 'x', 200, now() - interval '2 days'), "
                + "(:u, 'new-key-12345', 'x', 200, now())", Db.p("u", user.id()));
        Map<String, Long> counts = retention.purgeExpired();
        assertThat(counts.get("emailCodes")).isGreaterThanOrEqualTo(1);
        assertThat(counts.get("refreshTokens")).isGreaterThanOrEqualTo(2);
        assertThat(counts.get("idempotencyKeys")).isGreaterThanOrEqualTo(1);
        assertThat(counts).containsKey("notifications");
        assertThat(db.count("SELECT count(*) FROM irl.refresh_tokens WHERE family_id = :f", Db.p("f", expiredFamily))).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.refresh_tokens WHERE family_id = :f", Db.p("f", mixedFamily))).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.idempotency_keys WHERE user_id = :u", Db.p("u", user.id()))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.email_otps WHERE expires_at > now()", Db.p())).isGreaterThanOrEqualTo(1);
    }

    @Test
    void anonymisedAccountsAreHardDeletedAfter30DaysUnlessTheyAnchorSomething() {
        TestUser gone = newUser("gone"), recent = newUser("recent"), commenter = newUser("commenter"), organizerOwner = newUser("owner"), reporter = newUser("reporter"),
                active = newUser("active"), plain = newUser("plain"), target = newUser("target");
        for (TestUser user : new TestUser[]{gone, commenter, organizerOwner, reporter, plain})
            db.update("UPDATE irl.users SET status = 'deleted', deleted_at = now() - interval '31 days' WHERE id = :u", Db.p("u", user.id()));
        db.update("UPDATE irl.users SET status = 'deleted', deleted_at = now() - interval '10 days' WHERE id = :u", Db.p("u", recent.id()));
        UUID event = newEvent(active.id(), "published");
        newComment(event, commenter.id());
        newOrganizer(organizerOwner.id(), "none");
        db.update("INSERT INTO irl.reports (reporter_id, target_type, target_id, reason, status) VALUES (:r, 'user', :t, 'spam', 'actioned')",
                Db.p("r", reporter.id(), "t", target.id().toString()));
        // a deleted person's follows, tokens and the like go with the row
        db.update("INSERT INTO irl.follows (follower_id, followee_id) VALUES (:a, :b)", Db.p("a", gone.id(), "b", active.id()));
        Map<String, Long> counts = retention.deleteAnonymisedAccounts();
        assertThat(counts.get("accountsDeleted")).isGreaterThanOrEqualTo(2);
        assertThat(exists(gone)).isFalse();
        assertThat(exists(plain)).isFalse();
        for (TestUser user : new TestUser[]{recent, commenter, organizerOwner, reporter, active, target}) assertThat(exists(user)).as(user.username()).isTrue();
        assertThat(db.count("SELECT count(*) FROM irl.follows WHERE follower_id = :a", Db.p("a", gone.id()))).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE reporter_id = :r AND status = 'actioned'", Db.p("r", reporter.id()))).isEqualTo(1);
    }

    private boolean exists(TestUser user) {
        return db.exists("SELECT 1 FROM irl.users WHERE id = :u", Db.p("u", user.id()));
    }

    @Test
    void aJobThatThrowsIsLoggedAndNeverEscapes() {
        assertThat(runner.run("explodes", () -> { throw new IllegalStateException("secret detail"); })).isEmpty();
        assertThat(runner.run("works", () -> Map.of("rows", 3L))).containsEntry("rows", 3L);
    }

    @Test
    void jobsShareASmallPoolOfTwoThreads() {
        assertThat(scheduler).isNotNull();
        assertThat(scheduler.getScheduledThreadPoolExecutor().getCorePoolSize()).isEqualTo(2);
        assertThat(scheduler.getThreadNamePrefix()).isEqualTo("irl-jobs-");
    }

    // ------------------------------------------------------------------ erasure and export

    @Test
    void erasingAnAccountRemovesUnactionedReportsAndUnlinksAnalyticsButKeepsActionedReports() {
        TestUser leaving = newUser("leaving"), other = newUser("other"), staff = moderator();
        UUID open = report(leaving, other, "open"), dismissed = report(leaving, newUser("t2"), "dismissed"), actioned = report(leaving, newUser("t3"), "actioned");
        UUID aboutHer = report(other, leaving, "open");
        db.update("INSERT INTO irl.moderation_actions (moderator_id, action, target_type, target_id, reason) VALUES (:m, 'warn', 'user', :t, 'internal note')", Db.p("m", staff.id(), "t", leaving.id().toString()));
        db.update("INSERT INTO irl.audit_log (actor_id, action, target_type, target_id) VALUES (:m, 'user.warn', 'user', :t)", Db.p("m", staff.id(), "t", leaving.id().toString()));
        db.update("INSERT INTO irl.analytics_events (name, user_id, anon_id, platform) VALUES ('app_open', :u, gen_random_uuid(), 'web'), ('event_view', :u, gen_random_uuid(), 'web')", Db.p("u", leaving.id()));
        db.update("INSERT INTO irl.analytics_actor_days (day, actor, is_user) VALUES (current_date - 3, :u, true)", Db.p("u", leaving.id()));

        safety.erase(leaving.id());
        analytics.erase(leaving.id());

        assertThat(db.exists("SELECT 1 FROM irl.reports WHERE id = :r", Db.p("r", open))).isFalse();
        assertThat(db.exists("SELECT 1 FROM irl.reports WHERE id = :r", Db.p("r", dismissed))).isFalse();
        assertThat(db.exists("SELECT 1 FROM irl.reports WHERE id = :r AND reporter_id = :u", Db.p("r", actioned, "u", leaving.id()))).isTrue();
        assertThat(db.exists("SELECT 1 FROM irl.reports WHERE id = :r", Db.p("r", aboutHer))).isTrue();
        assertThat(moderationCount("warn", leaving.id())).isEqualTo(1);
        assertThat(auditCount("user.warn", leaving.id())).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.audit_log WHERE actor_id = :m AND action = 'user.warn'", Db.p("m", staff.id()))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE user_id = :u", Db.p("u", leaving.id()))).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.analytics_actor_days WHERE actor = :u", Db.p("u", leaving.id()))).isZero();
    }

    @SuppressWarnings("unchecked")
    @Test
    void theExportListsWhatIsStoredAboutThePerson() {
        TestUser person = newUser("exported"), other = newUser("other"), staff = moderator();
        report(person, other, "actioned");
        db.update("INSERT INTO irl.moderation_actions (moderator_id, action, target_type, target_id) VALUES (:m, 'warn', 'user', :t)", Db.p("m", staff.id(), "t", person.id().toString()));
        db.update("INSERT INTO irl.analytics_events (name, user_id, platform, surface) VALUES ('app_open', :u, 'ios', 'home')", Db.p("u", person.id()));
        Map<String, Object> safetySection = (Map<String, Object>) safety.export(person.id()).get("safety");
        assertThat((java.util.List<Object>) safetySection.get("reportsFiled")).hasSize(1);
        assertThat((java.util.List<Object>) safetySection.get("moderationActionsAboutYou")).hasSize(1);
        assertThat(safetySection.toString()).doesNotContain("internal");
        Map<String, Object> analyticsSection = (Map<String, Object>) analytics.export(person.id()).get("analytics");
        assertThat(analyticsSection.get("eventsRecorded")).isEqualTo(1L);
        assertThat((java.util.List<Object>) analyticsSection.get("mostRecent")).hasSize(1);
    }

    private UUID report(TestUser reporter, TestUser target, String status) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.reports (id, reporter_id, target_type, target_id, reason, status) VALUES (:id, :r, 'user', :t, 'spam', :s)",
                Db.p("id", id, "r", reporter.id(), "t", target.id().toString(), "s", status));
        return id;
    }
}
