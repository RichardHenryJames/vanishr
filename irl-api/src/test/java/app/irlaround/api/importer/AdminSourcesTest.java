package app.irlaround.api.importer;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

class AdminSourcesTest extends AdminTestSupport {
    private Result create(TestUser staff, Map<String, Object> body) throws Exception {
        return post("/v1/admin/sources", staff, body);
    }

    @Test
    void aSourceWithoutPermissionCanNeverBeSwitchedOn() throws Exception {
        TestUser mod = moderator();
        for (String kind : List.of("partner_api", "public_feed", "csv", "editorial", "manual", "admin")) {
            Result created = create(mod, Map.of("kind", kind, "name", unique("Source " + kind)));
            assertThat(created.status()).as(kind).isEqualTo(201);
            assertThat(created.json().path("enabled").asBoolean()).isFalse();
            assertThat(created.json().path("permissionStatus").asText()).isEqualTo("unknown");
            String id = created.json().path("id").asText();
            Result refused = patch("/v1/admin/sources/" + id, mod, Map.of("enabled", true));
            assertThat(refused.status()).as(kind).isEqualTo(409);
            assertThat(refused.json().path("error").path("message").asText()).contains("permission");
            assertThat(db.count("SELECT count(*) FROM irl.event_sources WHERE id = :i AND enabled", Db.p("i", UUID.fromString(id)))).isZero();
            // permission and the switch together are fine, and pending is as bad as unknown
            assertThat(patch("/v1/admin/sources/" + id, mod, Map.of("permissionStatus", "pending", "enabled", true)).status()).isEqualTo(409);
            Result on = patch("/v1/admin/sources/" + id, mod, Map.of("permissionStatus", "permitted", "enabled", true, "licenseNote", "Written permission 12 Dec"));
            assertThat(on.status()).isEqualTo(200);
            assertThat(on.json().path("enabled").asBoolean()).isTrue();
            assertThat(on.json().path("licenseNote").asText()).isEqualTo("Written permission 12 Dec");
            // permission cannot be withdrawn while the source is on
            assertThat(patch("/v1/admin/sources/" + id, mod, Map.of("permissionStatus", "pending")).status()).isEqualTo(409);
            assertThat(patch("/v1/admin/sources/" + id, mod, Map.of("permissionStatus", "pending", "enabled", false)).status()).isEqualTo(200);
        }
        assertThat(create(mod, Map.of("kind", "partner_api", "name", unique("Eager"), "enabled", true)).status()).isEqualTo(409);
        assertThat(create(mod, Map.of("kind", "csv", "name", unique("Eager ok"), "enabled", true, "permissionStatus", "permitted")).status()).isEqualTo(201);
    }

    @Test
    void theDatabaseConstraintStillHoldsUnderneath() {
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> db.update(
                "INSERT INTO irl.event_sources (kind, name, permission_status, enabled) VALUES ('partner_api', 'sneaky', 'unknown', true)", Db.p()))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    void inputIsValidated() throws Exception {
        TestUser mod = moderator();
        String name = unique("Valid");
        for (Map<String, Object> bad : List.<Map<String, Object>>of(
                Map.of("kind", "demo", "name", name), Map.of("kind", "organizer", "name", name), Map.of("kind", "csv", "name", "x"),
                Map.of("name", name), Map.of("kind", "csv", "name", name, "permissionStatus", "maybe"),
                Map.of("kind", "csv", "name", name, "baseUrl", "http://insecure.example"), Map.of("kind", "csv", "name", name, "termsUrl", "not a url"),
                Map.of("kind", "csv", "name", name, "refreshIntervalMinutes", 5), Map.of("kind", "csv", "name", name, "cityId", UUID.randomUUID().toString()),
                Map.of("kind", "csv", "name", name, "licenseNote", "x".repeat(501)))) {
            assertThat(create(mod, bad).status()).as(bad.toString()).isEqualTo(400);
        }
        Result ok = create(mod, Map.of("kind", "csv", "name", name, "baseUrl", "https://events.example", "termsUrl", "https://events.example/terms",
                "refreshIntervalMinutes", 60, "cityId", cityId("blr").toString()));
        assertThat(ok.status()).isEqualTo(201);
        assertThat(ok.json().path("baseUrl").asText()).isEqualTo("https://events.example");
        assertThat(ok.json().path("eventCount").asInt()).isZero();
        assertThat(ok.json().path("termsUrl").asText()).isEqualTo("https://events.example/terms");
        assertThat(ok.json().path("refreshIntervalMinutes").asInt()).isEqualTo(60);
        assertThat(ok.json().path("cityId").asText()).isEqualTo(cityId("blr").toString());
        String id = ok.json().path("id").asText();
        assertThat(patch("/v1/admin/sources/" + id, mod, Map.of("kind", "partner_api")).status()).isEqualTo(400);
        assertThat(patch("/v1/admin/sources/" + id, mod, Map.of("name", "y")).status()).isEqualTo(400);
        assertThat(patch("/v1/admin/sources/" + id, mod, Map.of("baseUrl", "")).json().path("baseUrl").asText("")).isEmpty();
        assertThat(patch("/v1/admin/sources/" + UUID.randomUUID(), mod, Map.of("name", "Nothing")).status()).isEqualTo(404);
        assertThat(auditCount("source.create", id)).isEqualTo(1);
        assertThat(auditCount("source.update", id)).isEqualTo(1);
    }

    @Test
    void listFiltersPaginatesAndShowsEventCounts() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        List<String> made = new ArrayList<>();
        for (int i = 0; i < 4; i++) made.add(create(mod, Map.of("kind", "public_feed", "name", unique("Feed"), "permissionStatus", i % 2 == 0 ? "permitted" : "pending"))
                .json().path("id").asText());
        UUID withEvents = UUID.fromString(made.get(0));
        newEvent(owner.id(), "published");
        db.update("UPDATE irl.events SET source_id = :s WHERE id = (SELECT id FROM irl.events WHERE created_by = :u)", Db.p("s", withEvents, "u", owner.id()));

        List<String> seen = new ArrayList<>();
        String cursor = null;
        do {
            Result page = get("/v1/admin/sources?kind=public_feed&limit=2" + (cursor == null ? "" : "&cursor=" + cursor), mod);
            assertThat(page.status()).isEqualTo(200);
            assertThat(page.json().path("items").size()).isLessThanOrEqualTo(2);
            seen.addAll(ids(page.json().path("items"), "id"));
            JsonNode next = page.json().path("nextCursor");
            cursor = next.isNull() || next.isMissingNode() ? null : next.asText();
        } while (cursor != null);
        assertThat(seen).containsAll(made).doesNotHaveDuplicates();
        JsonNode permitted = get("/v1/admin/sources?kind=public_feed&permission=permitted&limit=50", mod).json().path("items");
        assertThat(ids(permitted, "id")).contains(made.get(0), made.get(2)).doesNotContain(made.get(1), made.get(3));
        assertThat(get("/v1/admin/sources/" + made.get(0), mod).json().path("eventCount").asInt()).isEqualTo(1);
        assertThat(get("/v1/admin/sources?kind=bogus", mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/sources?permission=bogus", mod).status()).isEqualTo(400);
        assertThat(ids(get("/v1/admin/sources?enabled=true&kind=public_feed&limit=50", mod).json().path("items"), "id")).doesNotContainAnyElementsOf(made);
    }

    @Test
    void aSourceWithEventsCannotBeDeletedAndRunsAreListed() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID busy = UUID.fromString(create(mod, Map.of("kind", "csv", "name", unique("Busy"))).json().path("id").asText());
        UUID idle = UUID.fromString(create(mod, Map.of("kind", "csv", "name", unique("Idle"))).json().path("id").asText());
        UUID event = newEvent(owner.id(), "published");
        db.update("UPDATE irl.events SET source_id = :s WHERE id = :e", Db.p("s", busy, "e", event));
        db.update("INSERT INTO irl.event_source_runs (source_id, created_count, skipped_count, note) VALUES (:s, 3, 1, 'first'), (:s, 5, 0, 'second')", Db.p("s", busy));
        Result runs = get("/v1/admin/sources/" + busy + "/runs?limit=1", mod);
        assertThat(runs.status()).isEqualTo(200);
        assertThat(runs.json().path("items")).hasSize(1);
        assertThat(runs.json().path("nextCursor").isNull()).isFalse();
        assertThat(get("/v1/admin/sources/" + busy + "/runs?limit=1&cursor=" + runs.json().path("nextCursor").asText(), mod).json().path("items")).hasSize(1);
        assertThat(get("/v1/admin/sources/" + UUID.randomUUID() + "/runs", mod).status()).isEqualTo(404);
        assertThat(delete("/v1/admin/sources/" + busy, mod).status()).isEqualTo(409);
        assertThat(delete("/v1/admin/sources/" + idle, mod).status()).isEqualTo(204);
        assertThat(delete("/v1/admin/sources/" + idle, mod).status()).isEqualTo(404);
        assertThat(auditCount("source.delete", idle)).isEqualTo(1);
    }
}
