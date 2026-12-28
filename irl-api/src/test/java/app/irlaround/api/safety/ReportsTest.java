package app.irlaround.api.safety;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class ReportsTest extends AdminTestSupport {
    private UUID fileReport(TestUser reporter, String type, Object id) {
        UUID report = UUID.randomUUID();
        db.update("INSERT INTO irl.reports (id, reporter_id, target_type, target_id, reason) VALUES (:id, :r, :t, :i, 'spam')",
                Db.p("id", report, "r", reporter.id(), "t", type, "i", String.valueOf(id)));
        return report;
    }

    private String reportStatus(UUID report) {
        return db.value("SELECT status FROM irl.reports WHERE id = :id", Db.p("id", report), String.class);
    }

    private Result resolve(TestUser staff, UUID report, String action, String note) throws Exception {
        return post("/v1/admin/reports/" + report + "/resolve", staff, Map.of("action", action, "note", note == null ? "" : note));
    }

    // ------------------------------------------------------------------ filing

    @Test
    void filingNeedsSignInAndStoresTheReport() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep");
        UUID event = newEvent(owner.id(), "published");
        assertThat(post("/v1/reports", null, Map.of("targetType", "event", "targetId", event.toString(), "reason", "spam")).status()).isEqualTo(401);
        Result ok = post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", event.toString(), "reason", "scam", "details", "Looks fake"));
        assertThat(ok.status()).isEqualTo(204);
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE reporter_id = :r AND target_id = :t AND reason = 'scam' AND status = 'open'",
                Db.p("r", reporter.id(), "t", event.toString()))).isEqualTo(1);
    }

    @Test
    void everyTargetTypeCanBeReported() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep");
        UUID event = newEvent(owner.id(), "published");
        UUID community = newCommunity(owner.id(), "active");
        joinCommunity(community, reporter.id());
        Map<String, String> targets = Map.of(
                "user", owner.id().toString(),
                "event", event.toString(),
                "venue", newVenue(owner.id(), "active").toString(),
                "community", community.toString(),
                "community_post", newPost(community, owner.id()).toString(),
                "comment", newComment(event, owner.id()).toString(),
                "message", String.valueOf(newMessage(owner.id(), reporter.id())),
                "plan", newPlan(owner.id(), reporter.id()).toString(),
                "organizer", newOrganizer(owner.id(), "none").toString());
        for (var target : targets.entrySet()) {
            assertThat(post("/v1/reports", reporter, Map.of("targetType", target.getKey(), "targetId", target.getValue(), "reason", "other")).status())
                    .as(target.getKey()).isEqualTo(204);
        }
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE reporter_id = :r", Db.p("r", reporter.id()))).isEqualTo(9);
    }

    @Test
    void ownContentAndYourselfCannotBeReported() throws Exception {
        TestUser owner = newUser("owner");
        UUID event = newEvent(owner.id(), "published");
        Result own = post("/v1/reports", owner, Map.of("targetType", "event", "targetId", event.toString(), "reason", "spam"));
        assertThat(own.status()).isEqualTo(400);
        assertThat(own.json().path("error").path("fields").has("targetId")).isTrue();
        assertThat(post("/v1/reports", owner, Map.of("targetType", "user", "targetId", owner.id().toString(), "reason", "spam")).status()).isEqualTo(400);
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE reporter_id = :r", Db.p("r", owner.id()))).isZero();
    }

    @Test
    void unseeableMissingAndBlockedTargetsAre404() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep");
        UUID pending = newEvent(owner.id(), "pending_review");
        UUID removed = newEvent(owner.id(), "removed");
        UUID blockedEvent = newEvent(owner.id(), "published");
        block(owner.id(), reporter.id());
        UUID privateCommunity = newCommunity(owner.id(), "active");
        db.update("UPDATE irl.communities SET visibility = 'private' WHERE id = :c", Db.p("c", privateCommunity));
        TestUser other = newUser("other");
        for (var target : List.of(Map.of("targetType", "event", "targetId", pending.toString()),
                Map.of("targetType", "event", "targetId", removed.toString()),
                Map.of("targetType", "event", "targetId", blockedEvent.toString()),
                Map.of("targetType", "event", "targetId", UUID.randomUUID().toString()),
                Map.of("targetType", "event", "targetId", "not-an-id"),
                Map.of("targetType", "user", "targetId", owner.id().toString()),
                Map.of("targetType", "message", "targetId", "999999999"))) {
            Map<String, String> body = new java.util.HashMap<>(target);
            body.put("reason", "spam");
            assertThat(post("/v1/reports", reporter, body).status()).as(target.toString()).isEqualTo(404);
        }
        assertThat(post("/v1/reports", other, Map.of("targetType", "community", "targetId", privateCommunity.toString(), "reason", "spam")).status())
                .isEqualTo(404);
    }

    @Test
    void validationAndDuplicates() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep");
        UUID event = newEvent(owner.id(), "published");
        String id = event.toString();
        assertThat(post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", id, "reason", "nope")).status()).isEqualTo(400);
        assertThat(post("/v1/reports", reporter, Map.of("targetType", "galaxy", "targetId", id, "reason", "spam")).status()).isEqualTo(400);
        assertThat(post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", id, "reason", "spam", "details", "x".repeat(1001))).status())
                .isEqualTo(400);
        assertThat(post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", id, "reason", "spam", "details", "x".repeat(1000))).status())
                .isEqualTo(204);
        Result again = post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", id, "reason", "scam"));
        assertThat(again.status()).isEqualTo(409);
        assertThat(again.json().path("error").path("code").asText()).isEqualTo("duplicate");
        assertThat(again.body()).doesNotContain(id);
        // a different reporter may report the same target
        assertThat(post("/v1/reports", newUser("rep2"), Map.of("targetType", "event", "targetId", id, "reason", "spam")).status()).isEqualTo(204);
    }

    @Test
    void aClosedReportCanBeFiledAgain() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep"), staff = moderator();
        UUID event = newEvent(owner.id(), "published");
        UUID report = fileReport(reporter, "event", event);
        assertThat(resolve(staff, report, "dismiss", null).status()).isEqualTo(200);
        assertThat(post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", event.toString(), "reason", "spam")).status()).isEqualTo(204);
    }

    @Test
    void tenReportsADayThenRateLimited() throws Exception {
        TestUser reporter = newUser("rep");
        TestUser owner = newUser("owner");
        for (int i = 0; i < 10; i++) {
            UUID event = newEvent(owner.id(), "published");
            assertThat(post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", event.toString(), "reason", "spam")).status()).isEqualTo(204);
        }
        UUID eleventh = newEvent(owner.id(), "published");
        Result limited = post("/v1/reports", reporter, Map.of("targetType", "event", "targetId", eleventh.toString(), "reason", "spam"));
        assertThat(limited.status()).isEqualTo(429);
        assertThat(limited.header("Retry-After")).isNotNull();
    }

    @Test
    void idempotencyKeyReplaysTheFirstResult() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep");
        UUID event = newEvent(owner.id(), "published");
        Map<String, String> body = Map.of("targetType", "event", "targetId", event.toString(), "reason", "spam");
        String key = "report-key-" + UUID.randomUUID();
        for (int i = 0; i < 2; i++) {
            Result result = call(MockMvcRequestBuilders.post("/v1/reports").header("Idempotency-Key", key), reporter, body);
            assertThat(result.status()).isEqualTo(204);
        }
        assertThat(db.count("SELECT count(*) FROM irl.reports WHERE reporter_id = :r AND target_id = :t", Db.p("r", reporter.id(), "t", event.toString())))
                .isEqualTo(1);
    }

    // ------------------------------------------------------------------ queue

    @Test
    void queueIsForStaffOnly() throws Exception {
        assertThat(get("/v1/admin/reports", null).status()).isEqualTo(401);
        assertThat(get("/v1/admin/reports", newUser("plain")).status()).isEqualTo(403);
        assertThat(get("/v1/admin/reports", moderator()).status()).isEqualTo(200);
        assertThat(get("/v1/admin/reports", admin()).status()).isEqualTo(200);
        TestUser plain = newUser("plain");
        assertThat(post("/v1/admin/reports/" + UUID.randomUUID() + "/resolve", plain, Map.of("action", "dismiss", "note", "")).status()).isEqualTo(403);
        assertThat(post("/v1/admin/reports/" + UUID.randomUUID() + "/resolve", null, Map.of("action", "dismiss", "note", "")).status()).isEqualTo(401);
    }

    @Test
    void queueShowsPreviewReporterAndOpenCounts() throws Exception {
        TestUser owner = newUser("owner"), r1 = newUser("r1"), r2 = newUser("r2"), staff = moderator();
        UUID event = newEvent(owner.id(), "published", "Queue preview event", "blr");
        UUID first = fileReport(r1, "event", event);
        fileReport(r2, "event", event);
        JsonNode item = null;
        // the queue is shared with other tests, so find ours by walking the pages
        String cursor = null;
        while (item == null) {
            Result page = get("/v1/admin/reports?targetType=event&limit=50" + (cursor == null ? "" : "&cursor=" + cursor), staff);
            for (JsonNode candidate : page.json().path("items")) if (candidate.path("id").asText().equals(first.toString())) item = candidate;
            JsonNode next = page.json().path("nextCursor");
            if (next.isNull() || next.isMissingNode()) break;
            cursor = next.asText();
        }
        assertThat(item).isNotNull();
        assertThat(item.path("openReportsOnTarget").asInt()).isEqualTo(2);
        assertThat(item.path("targetPreview").path("title").asText()).isEqualTo("Queue preview event");
        assertThat(item.path("reporter").path("username").asText()).isEqualTo(r1.username());
        assertThat(item.path("reporter").has("email")).isFalse();
        assertThat(item.path("status").asText()).isEqualTo("open");
    }

    @Test
    void queuePaginatesByKeysetAndFilters() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep"), staff = moderator();
        List<String> mine = new ArrayList<>();
        for (int i = 0; i < 5; i++) mine.add(fileReport(reporter, "organizer", newOrganizer(owner.id(), "none")).toString());
        List<String> seen = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            Result page = get("/v1/admin/reports?status=open&targetType=organizer&limit=2" + (cursor == null ? "" : "&cursor=" + cursor), staff);
            assertThat(page.status()).isEqualTo(200);
            assertThat(page.json().path("items").size()).isLessThanOrEqualTo(2);
            seen.addAll(ids(page.json().path("items"), "id"));
            JsonNode next = page.json().path("nextCursor");
            cursor = next.isNull() || next.isMissingNode() ? null : next.asText();
            pages++;
        } while (cursor != null && pages < 500);
        assertThat(seen).containsAll(mine);
        assertThat(seen).doesNotHaveDuplicates();
        // the open queue is oldest first
        List<Integer> positions = mine.stream().map(seen::indexOf).toList();
        assertThat(positions).isSorted();
        assertThat(get("/v1/admin/reports?status=bogus", staff).status()).isEqualTo(400);
        assertThat(get("/v1/admin/reports?targetType=bogus", staff).status()).isEqualTo(400);
        assertThat(get("/v1/admin/reports?cursor=garbage", staff).status()).isEqualTo(400);
    }

    // ------------------------------------------------------------------ resolving

    @Test
    void hideAndRemoveHaveTheRealEffectOnEveryKindOfContent() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep"), staff = moderator();
        UUID event = newEvent(owner.id(), "published");
        UUID comment = newComment(event, owner.id());
        UUID community = newCommunity(owner.id(), "active");
        UUID post = newPost(community, owner.id());
        UUID venue = newVenue(owner.id(), "active");
        UUID organizer = newOrganizer(owner.id(), "none");
        long message = newMessage(owner.id(), reporter.id());
        UUID plan = newPlan(owner.id(), reporter.id());

        // hide
        assertThat(resolve(staff, fileReport(reporter, "event", event), "hide", "off topic").status()).isEqualTo(200);
        assertThat(eventStatus(event)).isEqualTo("pending_review");
        UUID commentReport = fileReport(reporter, "comment", comment);
        assertThat(resolve(staff, commentReport, "hide", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.event_comments WHERE id = :id", Db.p("id", comment), String.class)).isEqualTo("hidden");
        assertThat(db.value("SELECT comment_count FROM irl.events WHERE id = :id", Db.p("id", event), Integer.class)).isZero();
        assertThat(resolve(staff, fileReport(reporter, "community_post", post), "hide", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.community_posts WHERE id = :id", Db.p("id", post), String.class)).isEqualTo("hidden");
        assertThat(resolve(staff, fileReport(reporter, "community", community), "hide", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", community), String.class)).isEqualTo("hidden");
        assertThat(resolve(staff, fileReport(reporter, "venue", venue), "hide", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.venues WHERE id = :id", Db.p("id", venue), String.class)).isEqualTo("hidden");

        // remove
        UUID event2 = newEvent(owner.id(), "published");
        assertThat(resolve(staff, fileReport(reporter, "event", event2), "remove", "scam").status()).isEqualTo(200);
        assertThat(eventStatus(event2)).isEqualTo("removed");
        UUID comment2 = newComment(event2, owner.id());
        assertThat(resolve(staff, fileReport(reporter, "comment", comment2), "remove", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.event_comments WHERE id = :id", Db.p("id", comment2), String.class)).isEqualTo("removed");
        UUID community2 = newCommunity(owner.id(), "active");
        UUID post2 = newPost(community2, owner.id());
        assertThat(resolve(staff, fileReport(reporter, "community_post", post2), "remove", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.community_posts WHERE id = :id", Db.p("id", post2), String.class)).isEqualTo("removed");
        assertThat(resolve(staff, fileReport(reporter, "community", community2), "remove", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", community2), String.class)).isEqualTo("removed");
        assertThat(resolve(staff, fileReport(reporter, "message", message), "remove", null).status()).isEqualTo(200);
        assertThat(db.count("SELECT count(*) FROM irl.messages WHERE id = :id AND deleted_at IS NOT NULL", Db.p("id", message))).isEqualTo(1);
        assertThat(resolve(staff, fileReport(reporter, "plan", plan), "remove", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.squad_plans WHERE id = :id", Db.p("id", plan), String.class)).isEqualTo("cancelled");
        assertThat(notifications(reporter.id(), "plan_cancelled")).isEqualTo(1);
        assertThat(resolve(staff, fileReport(reporter, "organizer", organizer), "remove", null).status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.organizers WHERE id = :id", Db.p("id", organizer), String.class)).isEqualTo("suspended");

        assertThat(moderationCount("hide", event)).isEqualTo(1);
        assertThat(moderationCount("remove", event2)).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.moderation_actions WHERE moderator_id = :m AND report_id IS NOT NULL", Db.p("m", staff.id())))
                .isEqualTo(12);
        assertThat(db.count("SELECT count(*) FROM irl.audit_log WHERE actor_id = :m AND action = 'report.resolve'", Db.p("m", staff.id()))).isEqualTo(12);
        assertThat(notifications(owner.id(), "moderation")).isEqualTo(12);
    }

    @Test
    void resolvingClosesEveryOpenReportAndThanksReportersWithoutNamingAnyone() throws Exception {
        TestUser owner = newUser("Zeldaculprit"), r1 = newUser("r1"), r2 = newUser("r2"), staff = moderator();
        UUID event = newEvent(owner.id(), "published", "Totally fine party", "blr");
        UUID first = fileReport(r1, "event", event);
        UUID second = fileReport(r2, "event", event);
        Result result = resolve(staff, first, "remove", "spam listing");
        assertThat(result.status()).isEqualTo(200);
        assertThat(result.json().path("status").asText()).isEqualTo("actioned");
        assertThat(reportStatus(first)).isEqualTo("actioned");
        assertThat(reportStatus(second)).isEqualTo("actioned");
        assertThat(db.value("SELECT resolved_by FROM irl.reports WHERE id = :id", Db.p("id", second), UUID.class)).isEqualTo(staff.id());
        for (TestUser reporter : List.of(r1, r2)) {
            assertThat(notifications(reporter.id(), "moderation")).isEqualTo(1);
            String text = db.value("SELECT title || ' ' || coalesce(body, '') || ' ' || target::text FROM irl.notifications WHERE user_id = :u AND type = 'moderation'",
                    Db.p("u", reporter.id()), String.class);
            assertThat(text).doesNotContain("Zeldaculprit").doesNotContain(owner.username()).doesNotContain("Totally fine party").doesNotContain(event.toString());
        }
        assertThat(resolve(staff, second, "dismiss", null).status()).isEqualTo(409);
    }

    @Test
    void dismissChangesNothingAndStaysQuiet() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep"), staff = moderator();
        UUID event = newEvent(owner.id(), "published");
        UUID report = fileReport(reporter, "event", event);
        assertThat(resolve(staff, report, "dismiss", "not a problem").status()).isEqualTo(200);
        assertThat(reportStatus(report)).isEqualTo("dismissed");
        assertThat(eventStatus(event)).isEqualTo("published");
        assertThat(notifications(reporter.id(), "moderation")).isZero();
        assertThat(notifications(owner.id(), "moderation")).isZero();
        assertThat(auditCount("report.resolve", report)).isEqualTo(1);
    }

    @Test
    void warnTellsThePersonWithTheModeratorsMessage() throws Exception {
        TestUser offender = newUser("offender"), reporter = newUser("rep"), staff = moderator();
        UUID report = fileReport(reporter, "user", offender.id());
        assertThat(resolve(staff, report, "warn", "").status()).isEqualTo(400);
        assertThat(resolve(staff, report, "warn", "Please keep it kind").status()).isEqualTo(200);
        assertThat(notifications(offender.id(), "moderation")).isEqualTo(1);
        assertThat(db.value("SELECT body FROM irl.notifications WHERE user_id = :u AND type = 'moderation'", Db.p("u", offender.id()), String.class))
                .contains("Please keep it kind");
        assertThat(db.value("SELECT status FROM irl.users WHERE id = :u", Db.p("u", offender.id()), String.class)).isEqualTo("active");
        assertThat(moderationCount("warn", offender.id())).isEqualTo(1);
    }

    @Test
    void suspendLocksTheAccountAndRevokesSessions() throws Exception {
        TestUser offender = newUser("offender"), reporter = newUser("rep"), staff = moderator();
        db.update("INSERT INTO irl.refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES (:u, gen_random_uuid(), :h, now() + interval '30 days')",
                Db.p("u", offender.id(), "h", UUID.randomUUID().toString().getBytes()));
        assertThat(get("/v1/admin/reports", offender).status()).isEqualTo(403);
        UUID report = fileReport(reporter, "user", offender.id());
        assertThat(resolve(staff, report, "suspend", "repeated harassment").status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.users WHERE id = :u", Db.p("u", offender.id()), String.class)).isEqualTo("suspended");
        assertThat(db.count("SELECT count(*) FROM irl.refresh_tokens WHERE user_id = :u AND revoked_at IS NULL", Db.p("u", offender.id()))).isZero();
        assertThat(get("/v1/admin/reports", offender).status()).isEqualTo(401);
        assertThat(moderationCount("suspend_user", offender.id())).isEqualTo(1);
        assertThat(auditCount("user.suspend", offender.id())).isEqualTo(1);
    }

    @Test
    void suspendOnContentRemovesItAndSuspendsTheOwner() throws Exception {
        TestUser offender = newUser("offender"), reporter = newUser("rep"), staff = moderator();
        UUID event = newEvent(offender.id(), "published");
        assertThat(resolve(staff, fileReport(reporter, "event", event), "suspend", "scam event").status()).isEqualTo(200);
        assertThat(eventStatus(event)).isEqualTo("removed");
        assertThat(db.value("SELECT status FROM irl.users WHERE id = :u", Db.p("u", offender.id()), String.class)).isEqualTo("suspended");
    }

    @Test
    void peopleCannotBeHiddenAndStaffAreProtected() throws Exception {
        TestUser reporter = newUser("rep"), mod = moderator(), otherMod = moderator(), admin = admin();
        UUID userReport = fileReport(reporter, "user", newUser("target").id());
        assertThat(resolve(mod, userReport, "hide", null).status()).isEqualTo(400);
        assertThat(resolve(mod, userReport, "remove", null).status()).isEqualTo(400);
        assertThat(resolve(mod, userReport, "explode", null).status()).isEqualTo(400);
        UUID againstMod = fileReport(reporter, "user", otherMod.id());
        assertThat(resolve(mod, againstMod, "suspend", "nope").status()).isEqualTo(403);
        assertThat(db.value("SELECT status FROM irl.users WHERE id = :u", Db.p("u", otherMod.id()), String.class)).isEqualTo("active");
        assertThat(resolve(admin, againstMod, "suspend", "rule break").status()).isEqualTo(200);
        assertThat(db.value("SELECT status FROM irl.users WHERE id = :u", Db.p("u", otherMod.id()), String.class)).isEqualTo("suspended");
    }

    @Test
    void aVanishedTargetCanOnlyBeDismissed() throws Exception {
        TestUser owner = newUser("owner"), reporter = newUser("rep"), staff = moderator();
        UUID event = newEvent(owner.id(), "published");
        UUID report = fileReport(reporter, "event", event);
        db.update("DELETE FROM irl.events WHERE id = :id", Db.p("id", event));
        assertThat(resolve(staff, report, "remove", null).status()).isEqualTo(409);
        assertThat(resolve(staff, report, "dismiss", null).status()).isEqualTo(200);
        assertThat(resolve(staff, UUID.randomUUID(), "dismiss", null).status()).isEqualTo(404);
    }
}
