package app.irlaround.api.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.safety.Sanctions;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AdminUsersTest extends AdminTestSupport {
    @Autowired Sanctions sanctions;

    @Test
    void searchFiltersAndPaginates() throws Exception {
        TestUser admin = admin(), mod = moderator();
        String marker = unique("srch").replace("-", "");
        List<TestUser> made = new ArrayList<>();
        for (int i = 0; i < 5; i++) made.add(newUser(marker));
        setStatus(made.get(0).id(), "suspended");
        setRole(made.get(1).id(), "moderator");

        List<String> seen = new ArrayList<>();
        String cursor = null;
        do {
            Result page = get("/v1/admin/users?q=" + marker + "&limit=2" + (cursor == null ? "" : "&cursor=" + cursor), admin);
            assertThat(page.status()).isEqualTo(200);
            assertThat(page.json().path("items").size()).isLessThanOrEqualTo(2);
            seen.addAll(ids(page.json().path("items"), "id"));
            JsonNode next = page.json().path("nextCursor");
            cursor = next.isNull() || next.isMissingNode() ? null : next.asText();
        } while (cursor != null);
        // the suspended user is shown only when asked for (default hides deleted, not suspended)
        assertThat(seen).containsExactlyInAnyOrderElementsOf(made.stream().map(u -> u.id().toString()).toList());
        assertThat(seen).doesNotHaveDuplicates();

        Result suspended = get("/v1/admin/users?q=" + marker + "&status=suspended", admin);
        assertThat(ids(suspended.json().path("items"), "id")).containsExactly(made.get(0).id().toString());
        Result mods = get("/v1/admin/users?q=" + marker + "&role=moderator", admin);
        assertThat(ids(mods.json().path("items"), "id")).containsExactly(made.get(1).id().toString());
        assertThat(get("/v1/admin/users?status=nope", admin).status()).isEqualTo(400);
        assertThat(get("/v1/admin/users?role=nope", mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/users?cursor=zzz", mod).status()).isEqualTo(400);
    }

    @Test
    void emailsAreForAdminsOnly() throws Exception {
        TestUser admin = admin(), mod = moderator(), person = newUser("mailed");
        JsonNode asAdmin = first(get("/v1/admin/users?q=" + person.username(), admin));
        assertThat(asAdmin.path("email").asText()).isEqualTo(person.username() + "@test.invalid");
        JsonNode asMod = first(get("/v1/admin/users?q=" + person.username(), mod));
        assertThat(asMod.path("email").isNull()).isTrue();
        assertThat(get("/v1/admin/users?q=" + person.username() + "@test.invalid", mod).json().path("items")).isEmpty();
        assertThat(get("/v1/admin/users?q=" + person.username() + "@test.invalid", admin).json().path("items")).hasSize(1);
    }

    @Test
    void suspendNeedsAReasonLocksTheAccountAndRestoreUnlocksIt() throws Exception {
        TestUser mod = moderator(), person = newUser("target");
        String path = "/v1/admin/users/" + person.id();
        assertThat(post(path + "/suspend", mod, Map.of("reason", "")).status()).isEqualTo(400);
        Result suspended = post(path + "/suspend", mod, Map.of("reason", "harassing people"));
        assertThat(suspended.status()).isEqualTo(200);
        assertThat(suspended.json().path("status").asText()).isEqualTo("suspended");
        assertThat(get("/v1/admin/reports", person).status()).isEqualTo(401);
        assertThat(post(path + "/suspend", mod, Map.of("reason", "again")).status()).isEqualTo(409);
        assertThat(moderationCount("suspend_user", person.id())).isEqualTo(1);
        assertThat(auditCount("user.suspend", person.id())).isEqualTo(1);

        Result restored = post(path + "/restore", mod, Map.of("reason", "appeal accepted"));
        assertThat(restored.status()).isEqualTo(200);
        assertThat(restored.json().path("status").asText()).isEqualTo("active");
        assertThat(get("/v1/admin/reports", person).status()).isEqualTo(403);
        assertThat(post(path + "/restore", mod, Map.of("reason", "x")).status()).isEqualTo(409);
        assertThat(moderationCount("unsuspend_user", person.id())).isEqualTo(1);
        assertThat(post("/v1/admin/users/" + UUID.randomUUID() + "/suspend", mod, Map.of("reason", "nobody")).status()).isEqualTo(404);
    }

    @Test
    void roleChangesAreAdminOnlyAndStaffAreProtected() throws Exception {
        TestUser admin = admin(), mod = moderator(), person = newUser("target"), otherAdmin = admin();
        assertThat(put("/v1/admin/users/" + person.id() + "/role", mod, Map.of("role", "moderator")).status()).isEqualTo(403);
        assertThat(put("/v1/admin/users/" + person.id() + "/role", admin, Map.of("role", "king")).status()).isEqualTo(400);
        Result promoted = put("/v1/admin/users/" + person.id() + "/role", admin, Map.of("role", "moderator"));
        assertThat(promoted.status()).isEqualTo(200);
        assertThat(promoted.json().path("role").asText()).isEqualTo("moderator");
        assertThat(get("/v1/admin/overview", person).status()).isEqualTo(200);
        assertThat(moderationCount("change_role", person.id())).isEqualTo(1);
        assertThat(auditCount("user.role", person.id())).isEqualTo(1);

        // a moderator can neither suspend nor restore staff
        assertThat(post("/v1/admin/users/" + otherAdmin.id() + "/suspend", mod, Map.of("reason", "not allowed")).status()).isEqualTo(403);
        assertThat(post("/v1/admin/users/" + person.id() + "/suspend", mod, Map.of("reason", "not allowed")).status()).isEqualTo(403);
        // nobody changes their own role or suspends themselves
        assertThat(put("/v1/admin/users/" + admin.id() + "/role", admin, Map.of("role", "user")).status()).isEqualTo(409);
        assertThat(post("/v1/admin/users/" + mod.id() + "/suspend", mod, Map.of("reason", "myself")).status()).isEqualTo(409);
        assertThat(post("/v1/admin/users/" + admin.id() + "/suspend", admin, Map.of("reason", "myself")).status()).isEqualTo(409);
        // an admin may demote another admin while one remains
        assertThat(put("/v1/admin/users/" + otherAdmin.id() + "/role", admin, Map.of("role", "user")).status()).isEqualTo(200);
        assertThat(accounts.role(otherAdmin.id())).isEqualTo("user");
    }

    @Test
    void theLastActiveAdminCanNeitherBeDemotedNorSuspended() {
        TestUser actor = admin(), onlyOther = admin();
        // the acting admin has just been suspended elsewhere: no active admin would remain besides the one being changed
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", actor.id()));
        List<UUID> others = db.column("SELECT id FROM irl.users WHERE role = 'admin' AND status = 'active' AND id <> :a", Db.p("a", onlyOther.id()), UUID.class);
        try {
            others.forEach(id -> db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", id)));
            assertThat(catchApi(() -> sanctions.setRole(actor.id(), onlyOther.id(), "user"))).isEqualTo(409);
            assertThat(catchApi(() -> sanctions.suspend(actor.id(), onlyOther.id(), "reason", null, true))).isEqualTo(409);
            assertThat(db.value("SELECT role FROM irl.users WHERE id = :id", Db.p("id", onlyOther.id()), String.class)).isEqualTo("admin");
            assertThat(db.value("SELECT status FROM irl.users WHERE id = :id", Db.p("id", onlyOther.id()), String.class)).isEqualTo("active");
        } finally {
            others.forEach(id -> db.update("UPDATE irl.users SET status = 'active' WHERE id = :id", Db.p("id", id)));
        }
    }

    private int catchApi(Runnable action) {
        try {
            action.run();
        } catch (ApiException e) {
            return e.status().value();
        }
        return 200;
    }
}
