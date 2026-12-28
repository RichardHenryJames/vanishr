package app.irlaround.api.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Every admin endpoint: anonymous 401, signed-in user 403, moderator allowed (except admin-only ones), admin allowed. */
class AdminAuthorizationTest extends AdminTestSupport {
    private record Endpoint(String method, String path, Object body, boolean adminOnly) {
        @Override public String toString() { return method + " " + path; }
    }

    private static Endpoint staff(String method, String path, Object body) { return new Endpoint(method, path, body, false); }
    private static Endpoint admin(String method, String path, Object body) { return new Endpoint(method, path, body, true); }

    static List<Endpoint> endpoints() {
        String id = UUID.randomUUID().toString();
        Map<String, String> reason = Map.of("reason", "because");
        List<Endpoint> all = new ArrayList<>();
        for (String path : List.of("overview", "audit", "users", "events", "featured", "duplicates", "venues", "organizers", "communities", "collections",
                "reports", "sources", "analytics")) all.add(staff("GET", "/v1/admin/" + path, null));
        all.add(staff("GET", "/v1/admin/collections/" + id, null));
        all.add(staff("POST", "/v1/admin/users/" + id + "/suspend", reason));
        all.add(staff("POST", "/v1/admin/users/" + id + "/restore", reason));
        all.add(admin("PUT", "/v1/admin/users/" + id + "/role", Map.of("role", "user")));
        for (String action : List.of("approve", "reject", "remove", "restore")) all.add(staff("POST", "/v1/admin/events/" + id + "/" + action, reason));
        all.add(staff("POST", "/v1/admin/events/" + id + "/merge", Map.of("intoId", UUID.randomUUID().toString())));
        all.add(staff("PATCH", "/v1/admin/events/" + id, Map.of("title", "A new title")));
        all.add(staff("POST", "/v1/admin/featured", Map.of("cityId", id, "eventId", id, "endsAt", "2099-01-01T00:00:00Z")));
        all.add(staff("PATCH", "/v1/admin/featured/" + id, Map.of("position", 1)));
        all.add(staff("DELETE", "/v1/admin/featured/" + id, null));
        all.add(staff("POST", "/v1/admin/venues/" + id + "/approve", reason));
        all.add(staff("POST", "/v1/admin/venues/" + id + "/hide", reason));
        all.add(staff("PATCH", "/v1/admin/venues/" + id, Map.of("name", "Renamed")));
        all.add(staff("POST", "/v1/admin/organizers/" + id + "/verify", Map.of("note", "ok")));
        all.add(staff("POST", "/v1/admin/organizers/" + id + "/reject", Map.of("note", "not enough evidence")));
        for (String action : List.of("approve", "hide", "remove")) all.add(staff("POST", "/v1/admin/communities/" + id + "/" + action, reason));
        all.add(staff("POST", "/v1/admin/collections", Map.of("cityId", id, "title", "Weekend picks")));
        all.add(staff("PATCH", "/v1/admin/collections/" + id, Map.of("title", "Other")));
        all.add(staff("DELETE", "/v1/admin/collections/" + id, null));
        all.add(staff("POST", "/v1/admin/reports/" + id + "/resolve", Map.of("action", "dismiss", "note", "")));
        all.add(admin("GET", "/v1/admin/cities", null));
        all.add(admin("POST", "/v1/admin/cities", Map.of("slug", "zz-test")));
        all.add(admin("PATCH", "/v1/admin/cities/" + id, Map.of("name", "Renamed")));
        all.add(staff("POST", "/v1/admin/sources", Map.of("kind", "csv", "name", "x")));
        all.add(staff("PATCH", "/v1/admin/sources/" + id, Map.of("name", "y")));
        all.add(staff("DELETE", "/v1/admin/sources/" + id, null));
        all.add(staff("POST", "/v1/admin/imports/csv?sourceId=" + id + "&cityId=" + id + "&dryRun=true", "title\n"));
        return all;
    }

    private Result call(Endpoint endpoint, TestUser user) throws Exception {
        MockHttpServletRequestBuilder request = switch (endpoint.method()) {
            case "GET" -> MockMvcRequestBuilders.get(endpoint.path());
            case "POST" -> MockMvcRequestBuilders.post(endpoint.path());
            case "PUT" -> MockMvcRequestBuilders.put(endpoint.path());
            case "PATCH" -> MockMvcRequestBuilders.patch(endpoint.path());
            default -> MockMvcRequestBuilders.delete(endpoint.path());
        };
        if (endpoint.path().contains("/imports/csv")) {
            request.contentType("text/csv");
            if (user != null) request.header("Authorization", "Bearer " + user.token());
            request.content("title\n");
            var result = mvc.perform(request).andReturn();
            return new Result(result.getResponse().getStatus(), result.getResponse().getContentAsString(), result.getResponse(), json);
        }
        return call(request, user, endpoint.body());
    }

    @Test
    void anonymousCallersGet401AndPlainUsersGet403OnEveryEndpoint() throws Exception {
        TestUser user = newUser("plain");
        for (Endpoint endpoint : endpoints()) {
            assertThat(call(endpoint, null).status()).as("anonymous " + endpoint).isEqualTo(401);
            assertThat(call(endpoint, user).status()).as("user " + endpoint).isEqualTo(403);
        }
    }

    @Test
    void moderatorsAreRefusedOnlyOnAdminOnlyEndpoints() throws Exception {
        TestUser mod = moderator();
        for (Endpoint endpoint : endpoints()) {
            int status = call(endpoint, mod).status();
            if (endpoint.adminOnly()) assertThat(status).as("moderator " + endpoint).isEqualTo(403);
            else assertThat(status).as("moderator " + endpoint).isNotIn(401, 403);
        }
    }

    @Test
    void adminsAreNeverRefused() throws Exception {
        TestUser admin = admin();
        for (Endpoint endpoint : endpoints()) assertThat(call(endpoint, admin).status()).as("admin " + endpoint).isNotIn(401, 403);
    }

    @Test
    void theRoleIsReadFromTheDatabaseNotTheToken() throws Exception {
        TestUser person = newUser("temp", "moderator");
        assertThat(get("/v1/admin/overview", person).status()).isEqualTo(200);
        setRole(person.id(), "user");
        assertThat(get("/v1/admin/overview", person).status()).isEqualTo(403);
        setRole(person.id(), "admin");
        assertThat(get("/v1/admin/cities", person).status()).isEqualTo(200);
    }
}
