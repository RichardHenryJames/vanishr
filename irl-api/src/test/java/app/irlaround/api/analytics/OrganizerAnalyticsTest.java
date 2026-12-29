package app.irlaround.api.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class OrganizerAnalyticsTest extends AdminTestSupport {
    @Autowired AnalyticsRollups rollups;

    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    private void raw(LocalDate day, String name, UUID event, int times) {
        Instant at = day.atTime(12, 0).toInstant(ZoneOffset.UTC);
        for (int i = 0; i < times; i++)
            db.update("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, entity_type, entity_id, platform, props) VALUES (:at, :n, :a, 'event', :e, 'web', '{}'::jsonb)",
                    Db.p("at", at, "n", name, "a", UUID.randomUUID(), "e", event));
    }

    @Test
    void membersSeeTheirEventsNumbersAndNobodyElsesAndOldDaysComeFromRollups() throws Exception {
        TestUser owner = newUser("owner"), editor = newUser("editor"), outsider = newUser("outsider"), rival = newUser("rival");
        UUID organizer = newOrganizer(owner.id(), "verified"), rivalOrganizer = newOrganizer(rival.id(), "verified");
        db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'editor')", Db.p("o", organizer, "u", editor.id()));
        UUID e1 = newEvent(owner.id(), "published", unique("Mine one"), "blr"), e2 = newEvent(owner.id(), "published", unique("Mine two"), "blr");
        UUID removed = newEvent(owner.id(), "removed", unique("Mine removed"), "blr"), theirs = newEvent(rival.id(), "published", unique("Theirs"), "blr");
        db.update("UPDATE irl.events SET organizer_id = :o WHERE id IN (:a, :b, :c)", Db.p("o", organizer, "a", e1, "b", e2, "c", removed));
        db.update("UPDATE irl.events SET organizer_id = :o WHERE id = :e", Db.p("o", rivalOrganizer, "e", theirs));
        raw(today, "event_impression", e1, 3);
        raw(today, "event_view", e1, 2);
        raw(today, "event_save", e1, 1);
        raw(today, "event_interested", e1, 1);
        raw(today, "event_going", e1, 1);
        raw(today, "event_share", e1, 1);
        raw(today, "event_impression", e2, 1);
        raw(today, "event_impression", theirs, 5);
        raw(today.minusDays(10), "event_impression", e1, 2);
        raw(today.minusDays(10), "event_view", e2, 4);
        LocalDate old = today.minusDays(10);
        rollups.rollupDay(old);
        db.update("DELETE FROM irl.analytics_events WHERE entity_id IN (:a, :b) AND occurred_at < :s", Db.p("a", e1, "b", e2, "s", old.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC)));

        Result month = get("/v1/organizers/" + organizer + "/analytics?days=30", owner);
        assertThat(month.status()).isEqualTo(200);
        JsonNode totals = month.json().path("totals");
        assertThat(totals.path("impressions").asLong()).isEqualTo(6);
        assertThat(totals.path("views").asLong()).isEqualTo(6);
        assertThat(totals.path("saves").asLong()).isEqualTo(1);
        assertThat(totals.path("interested").asLong()).isEqualTo(1);
        assertThat(totals.path("going").asLong()).isEqualTo(1);
        assertThat(totals.path("shares").asLong()).isEqualTo(1);
        assertThat(ids(month.json().path("events"), "eventId")).containsExactlyInAnyOrder(e1.toString(), e2.toString());
        JsonNode one = null;
        for (JsonNode event : month.json().path("events")) if (event.path("eventId").asText().equals(e1.toString())) one = event;
        assertThat(one.path("title").asText()).startsWith("Mine one");
        assertThat(one.path("citySlug").asText()).isEqualTo("blr");
        assertThat(one.path("slug").asText()).isEqualTo(db.value("SELECT slug FROM irl.events WHERE id = :e", Db.p("e", e1), String.class));
        assertThat(one.path("status").asText()).isEqualTo("published");
        assertThat(one.path("impressions").asLong()).isEqualTo(5);
        assertThat(one.path("views").asLong()).isEqualTo(2);
        assertThat(one.path("saves").asLong()).isEqualTo(1);

        JsonNode week = get("/v1/organizers/" + organizer + "/analytics?days=5", editor).json();
        assertThat(week.path("totals").path("impressions").asLong()).isEqualTo(4);
        assertThat(week.path("totals").path("views").asLong()).isEqualTo(2);
        assertThat(get("/v1/organizers/" + organizer + "/analytics", editor).json().path("totals").path("impressions").asLong()).isEqualTo(6);
    }

    @Test
    void onlyMembersMayReadAndTheDaysAreChecked() throws Exception {
        TestUser owner = newUser("owner"), outsider = newUser("outsider"), mod = moderator();
        UUID organizer = newOrganizer(owner.id(), "none");
        String path = "/v1/organizers/" + organizer + "/analytics";
        assertThat(get(path, null).status()).isEqualTo(401);
        assertThat(get(path, outsider).status()).isEqualTo(403);
        assertThat(get(path, mod).status()).isEqualTo(403);
        assertThat(get("/v1/organizers/" + UUID.randomUUID() + "/analytics", owner).status()).isEqualTo(404);
        assertThat(get(path + "?days=0", owner).status()).isEqualTo(400);
        assertThat(get(path + "?days=366", owner).status()).isEqualTo(400);
        assertThat(get(path + "?days=abc", owner).status()).isEqualTo(400);
        Result empty = get(path + "?days=365", owner);
        assertThat(empty.status()).isEqualTo(200);
        assertThat(empty.json().path("totals").path("impressions").asLong()).isZero();
        assertThat(empty.json().path("events")).isEmpty();
        // a member removed from the organizer loses access at once
        db.update("DELETE FROM irl.organizer_members WHERE organizer_id = :o AND user_id = :u", Db.p("o", organizer, "u", owner.id()));
        assertThat(get(path, owner).status()).isEqualTo(403);
    }
}
