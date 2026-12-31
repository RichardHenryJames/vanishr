package app.irlaround.api.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

class AdminContentTest extends AdminTestSupport {
    // ------------------------------------------------------------------ overview and audit

    @Test
    void overviewCountsTheOpenQueues() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner"), reporter = newUser("rep");
        JsonNode before = get("/v1/admin/overview", mod).json();
        newUser("late");
        newEvent(owner.id(), "pending_review");
        newVenue(owner.id(), "pending_review");
        newCommunity(owner.id(), "pending_review");
        UUID organizer = newOrganizer(owner.id(), "pending");
        db.update("INSERT INTO irl.organizer_verification_requests (organizer_id, evidence) VALUES (:o, 'Our website and registration papers')", Db.p("o", organizer));
        db.update("INSERT INTO irl.reports (reporter_id, target_type, target_id, reason) VALUES (:r, 'user', :t, 'spam')", Db.p("r", reporter.id(), "t", owner.id().toString()));
        JsonNode after = get("/v1/admin/overview", mod).json();
        for (String queue : List.of("eventsPending", "venuesPending", "communitiesPending", "organizerRequests", "reportsOpen"))
            assertThat(after.path("queues").path(queue).asLong()).as(queue).isEqualTo(before.path("queues").path(queue).asLong() + 1);
        assertThat(after.path("counts").path("citiesLive").asLong()).isGreaterThanOrEqualTo(8);
        assertThat(after.path("counts").path("users").asLong()).isGreaterThan(before.path("counts").path("users").asLong());
    }

    @Test
    void auditListsMutationsNewestFirstWithFiltersAndPages() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID event = newEvent(owner.id(), "pending_review");
        post("/v1/admin/events/" + event + "/approve", mod, Map.of());
        post("/v1/admin/events/" + event + "/remove", mod, Map.of("reason", "oops"));
        Result mine = get("/v1/admin/audit?actor=" + mod.id() + "&limit=1", mod);
        assertThat(mine.status()).isEqualTo(200);
        JsonNode newest = first(mine);
        assertThat(newest.path("action").asText()).isEqualTo("event.remove");
        assertThat(newest.path("actor").path("id").asText()).isEqualTo(mod.id().toString());
        assertThat(newest.path("meta").path("reason").asText()).isEqualTo("oops");
        assertThat(mine.json().path("nextCursor").isNull()).isFalse();
        Result next = get("/v1/admin/audit?actor=" + mod.id() + "&limit=1&cursor=" + mine.json().path("nextCursor").asText(), mod);
        assertThat(first(next).path("action").asText()).isEqualTo("event.approve");
        assertThat(get("/v1/admin/audit?action=event.&actor=" + mod.id(), mod).json().path("items")).hasSize(2);
        assertThat(get("/v1/admin/audit?action=event.approve&actor=" + mod.id(), mod).json().path("items")).hasSize(1);
        assertThat(get("/v1/admin/audit?actor=nope", mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/audit?cursor=nope", mod).status()).isEqualTo(400);
    }

    // ------------------------------------------------------------------ venues

    @Test
    void venuesAreListedByStatusSourceAndTypeAndCanBeApprovedHiddenAndEdited() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID pending = newVenue(owner.id(), "pending_review");
        UUID active = newVenue(owner.id(), "active");
        db.update("UPDATE irl.venues SET source = 'osm', venue_type = 'cafe' WHERE id = :v", Db.p("v", active));
        assertThat(ids(get("/v1/admin/venues?status=pending_review&limit=50", mod).json().path("items"), "id")).contains(pending.toString()).doesNotContain(active.toString());
        assertThat(ids(get("/v1/admin/venues?source=osm&type=cafe&status=active&limit=50", mod).json().path("items"), "id")).contains(active.toString()).doesNotContain(pending.toString());
        assertThat(get("/v1/admin/venues?status=bogus", mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/venues?type=bogus", mod).status()).isEqualTo(400);
        assertThat(get("/v1/admin/venues?source=bogus", mod).status()).isEqualTo(400);

        Result approved = post("/v1/admin/venues/" + pending + "/approve", mod, Map.of("reason", "real place"));
        assertThat(approved.status()).isEqualTo(200);
        assertThat(approved.json().path("status").asText()).isEqualTo("active");
        assertThat(post("/v1/admin/venues/" + pending + "/approve", mod, Map.of()).status()).isEqualTo(409);
        assertThat(post("/v1/admin/venues/" + pending + "/hide", mod, Map.of("reason", "closed")).json().path("status").asText()).isEqualTo("hidden");
        assertThat(post("/v1/admin/venues/" + pending + "/hide", mod, Map.of()).status()).isEqualTo(409);
        assertThat(moderationCount("approve", pending)).isEqualTo(1);
        assertThat(moderationCount("hide", pending)).isEqualTo(1);
        assertThat(auditCount("venue.approve", pending)).isEqualTo(1);

        assertThat(patch("/v1/admin/venues/" + pending, mod, Map.of()).status()).isEqualTo(400);
        assertThat(patch("/v1/admin/venues/" + pending, mod, Map.of("venueType", "spaceport")).status()).isEqualTo(400);
        assertThat(patch("/v1/admin/venues/" + pending, mod, Map.of("name", "x")).status()).isEqualTo(400);
        Result edited = patch("/v1/admin/venues/" + pending, mod, Map.of("name", "Corrected Name", "venueType", "museum"));
        assertThat(edited.status()).isEqualTo(200);
        assertThat(edited.json().path("name").asText()).isEqualTo("Corrected Name");
        assertThat(edited.json().path("venueType").asText()).isEqualTo("museum");
        assertThat(auditCount("venue.edit", pending)).isEqualTo(1);
        assertThat(post("/v1/admin/venues/" + UUID.randomUUID() + "/approve", mod, Map.of()).status()).isEqualTo(404);
    }

    // ------------------------------------------------------------------ organizers

    @Test
    void organizerVerificationPublishesWaitingEventsAndNotifies() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner"), staffMember = newUser("editor");
        UUID organizer = newOrganizer(owner.id(), "pending");
        db.update("INSERT INTO irl.organizer_verification_requests (organizer_id, evidence) VALUES (:o, 'Registered company, see our website')", Db.p("o", organizer));
        UUID waiting1 = newEvent(staffMember.id(), "pending_review"), waiting2 = newEvent(owner.id(), "pending_review"), draft = newEvent(owner.id(), "draft");
        UUID elsewhere = newEvent(owner.id(), "pending_review");
        db.update("UPDATE irl.events SET organizer_id = :o WHERE id IN (:a, :b, :c)", Db.p("o", organizer, "a", waiting1, "b", waiting2, "c", draft));

        JsonNode row = null;
        for (JsonNode candidate : get("/v1/admin/organizers?status=pending&limit=50", mod).json().path("items"))
            if (candidate.path("id").asText().equals(organizer.toString())) row = candidate;
        assertThat(row).isNotNull();
        assertThat(row.path("evidence").asText()).isEqualTo("Registered company, see our website");
        assertThat(row.path("owner").path("username").asText()).isEqualTo(owner.username());
        assertThat(row.path("verificationStatus").asText()).isEqualTo("pending");
        assertThat(row.path("eventCount").asInt()).isEqualTo(3);
        assertThat(row.path("owner").has("email")).isFalse();

        Result verified = post("/v1/admin/organizers/" + organizer + "/verify", mod, Map.of("note", "Documents checked"));
        assertThat(verified.status()).isEqualTo(200);
        assertThat(verified.json().path("verificationStatus").asText()).isEqualTo("verified");
        assertThat(verified.json().path("verified").asBoolean()).isTrue();
        assertThat(eventStatus(waiting1)).isEqualTo("published");
        assertThat(eventStatus(waiting2)).isEqualTo("published");
        assertThat(eventStatus(draft)).isEqualTo("draft");
        assertThat(eventStatus(elsewhere)).isEqualTo("pending_review");
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE id IN (:a, :b) AND published_at IS NOT NULL", Db.p("a", waiting1, "b", waiting2))).isEqualTo(2);
        assertThat(notifications(owner.id(), "organizer_verified")).isEqualTo(1);
        assertThat(notifications(owner.id(), "event_approved")).isEqualTo(1);
        assertThat(notifications(staffMember.id(), "event_approved")).isEqualTo(1);
        assertThat(db.value("SELECT status FROM irl.organizer_verification_requests WHERE organizer_id = :o", Db.p("o", organizer), String.class)).isEqualTo("approved");
        assertThat(db.count("SELECT count(*) FROM irl.organizers WHERE id = :o AND verified_by = :m AND verified_at IS NOT NULL", Db.p("o", organizer, "m", mod.id()))).isEqualTo(1);
        assertThat(moderationCount("verify_organizer", organizer)).isEqualTo(1);
        assertThat(auditCount("organizer.verify", organizer)).isEqualTo(1);
        assertThat(post("/v1/admin/organizers/" + organizer + "/verify", mod, Map.of()).status()).isEqualTo(409);
        assertThat(get("/v1/admin/organizers?status=pending&limit=50", mod).json().path("items").toString()).doesNotContain(organizer.toString());
    }

    @Test
    void organizerRejectionNeedsANoteAndLeavesEventsWaiting() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID organizer = newOrganizer(owner.id(), "pending");
        db.update("INSERT INTO irl.organizer_verification_requests (organizer_id, evidence) VALUES (:o, 'Please verify us, thanks')", Db.p("o", organizer));
        UUID waiting = newEvent(owner.id(), "pending_review");
        db.update("UPDATE irl.events SET organizer_id = :o WHERE id = :e", Db.p("o", organizer, "e", waiting));
        String path = "/v1/admin/organizers/" + organizer + "/reject";
        assertThat(post(path, mod, Map.of("note", "")).status()).isEqualTo(400);
        Result rejected = post(path, mod, Map.of("note", "We could not find a public presence"));
        assertThat(rejected.status()).isEqualTo(200);
        assertThat(rejected.json().path("verificationStatus").asText()).isEqualTo("rejected");
        assertThat(eventStatus(waiting)).isEqualTo("pending_review");
        assertThat(db.value("SELECT body FROM irl.notifications WHERE user_id = :u AND type = 'organizer_rejected'", Db.p("u", owner.id()), String.class))
                .contains("We could not find a public presence");
        assertThat(db.value("SELECT status FROM irl.organizer_verification_requests WHERE organizer_id = :o", Db.p("o", organizer), String.class)).isEqualTo("rejected");
        assertThat(post(path, mod, Map.of("note", "again, because")).status()).isEqualTo(409);
        assertThat(moderationCount("reject_organizer", organizer)).isEqualTo(1);
        assertThat(get("/v1/admin/organizers?status=rejected&limit=50", mod).json().path("items").toString()).contains(organizer.toString());
        assertThat(get("/v1/admin/organizers?status=bogus", mod).status()).isEqualTo(400);
    }

    @Test
    void aSuspendedOrganizerCannotBeVerified() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID organizer = newOrganizer(owner.id(), "none");
        db.update("UPDATE irl.organizers SET status = 'suspended' WHERE id = :o", Db.p("o", organizer));
        assertThat(post("/v1/admin/organizers/" + organizer + "/verify", mod, Map.of()).status()).isEqualTo(409);
    }

    // ------------------------------------------------------------------ communities

    @Test
    void communitiesCanBeApprovedHiddenAndRemoved() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID community = newCommunity(owner.id(), "pending_review");
        assertThat(ids(get("/v1/admin/communities?status=pending_review&limit=50", mod).json().path("items"), "id")).contains(community.toString());
        assertThat(get("/v1/admin/communities?status=bogus", mod).status()).isEqualTo(400);
        Result approved = post("/v1/admin/communities/" + community + "/approve", mod, Map.of());
        assertThat(approved.status()).isEqualTo(200);
        assertThat(approved.json().path("status").asText()).isEqualTo("active");
        assertThat(approved.json().path("owner").path("username").asText()).isEqualTo(owner.username());
        assertThat(notifications(owner.id(), "community_update")).isEqualTo(1);
        assertThat(post("/v1/admin/communities/" + community + "/approve", mod, Map.of()).status()).isEqualTo(409);
        assertThat(post("/v1/admin/communities/" + community + "/hide", mod, Map.of("reason", "review")).json().path("status").asText()).isEqualTo("hidden");
        assertThat(post("/v1/admin/communities/" + community + "/hide", mod, Map.of()).status()).isEqualTo(409);
        assertThat(post("/v1/admin/communities/" + community + "/approve", mod, Map.of()).json().path("status").asText()).isEqualTo("active");
        assertThat(notifications(owner.id(), "community_update")).isEqualTo(1);
        assertThat(post("/v1/admin/communities/" + community + "/remove", mod, Map.of("reason", "spam")).json().path("status").asText()).isEqualTo("removed");
        assertThat(post("/v1/admin/communities/" + community + "/remove", mod, Map.of()).status()).isEqualTo(409);
        assertThat(post("/v1/admin/communities/" + community + "/approve", mod, Map.of()).status()).isEqualTo(409);
        assertThat(moderationCount("remove", community)).isEqualTo(1);
        assertThat(auditCount("community.remove", community)).isEqualTo(1);
    }

    // ------------------------------------------------------------------ cities

    @Test
    void anAdminAddsACityWithoutCodeAndSetsItLive() throws Exception {
        TestUser admin = admin(), mod = moderator();
        String slug = ("t" + unique("c").replace("-", "")).substring(0, 10).toLowerCase();
        Map<String, Object> body = Map.of("slug", slug, "name", "Testville", "nameLocal", "टेस्टविल", "countryCode", "IN", "timezone", "Asia/Kolkata",
                "currency", "INR", "center", Map.of("lat", 26.9124, "lng", 75.7873), "radiusKm", 25);
        assertThat(post("/v1/admin/cities", mod, body).status()).isEqualTo(403);
        Result created = post("/v1/admin/cities", admin, body);
        assertThat(created.status()).isEqualTo(201);
        String id = created.json().path("id").asText();
        assertThat(created.json().path("status").asText()).isEqualTo("coming_soon");
        assertThat(created.json().path("center").path("lat").asDouble()).isEqualTo(26.9124);
        assertThat(created.json().path("radiusKm").asInt()).isEqualTo(25);
        assertThat(post("/v1/admin/cities", admin, body).status()).isEqualTo(409);

        try {
            Result live = patch("/v1/admin/cities/" + id, admin, Map.of("status", "live", "radiusKm", 30, "currency", "USD", "center", Map.of("lat", 26.9, "lng", 75.8)));
            assertThat(live.status()).isEqualTo(200);
            assertThat(live.json().path("status").asText()).isEqualTo("live");
            assertThat(live.json().path("radiusKm").asInt()).isEqualTo(30);
            assertThat(live.json().path("currency").asText()).isEqualTo("USD");
            assertThat(live.json().path("center").path("lng").asDouble()).isEqualTo(75.8);
            assertThat(ids(get("/v1/admin/cities?status=live&q=" + slug, admin).json().path("items"), "slug")).containsExactly(slug);
            assertThat(auditCount("city.create", id)).isEqualTo(1);
            assertThat(auditCount("city.update", id)).isEqualTo(1);
            // events can be created in the new city straight away
            assertThat(newEvent(admin.id(), "published", unique("Event in new city"), slug)).isNotNull();
        } finally {
            // the database is shared by every test class, and others count the live cities
            db.update("UPDATE irl.cities SET status = 'hidden' WHERE slug = :s", Db.p("s", slug));
        }
    }

    @Test
    void cityInputIsValidated() throws Exception {
        TestUser admin = admin();
        Map<String, Object> good = Map.of("slug", "zz-ok", "name", "Okayville", "countryCode", "IN", "timezone", "Asia/Kolkata", "currency", "INR",
                "center", Map.of("lat", 20.0, "lng", 78.0));
        for (var bad : List.of(Map.of("slug", "A"), Map.of("slug", "has space"), Map.of("timezone", "Mars/Olympus"), Map.of("timezone", "IST"),
                Map.of("currency", "ZZZ"), Map.of("currency", "inr"), Map.of("countryCode", "India"), Map.of("center", Map.of("lat", 123, "lng", 0)),
                Map.of("center", "somewhere"), Map.of("radiusKm", 0), Map.of("radiusKm", 500), Map.of("status", "open"), Map.of("population", 5))) {
            java.util.HashMap<String, Object> body = new java.util.HashMap<>(good);
            body.putAll(bad);
            assertThat(post("/v1/admin/cities", admin, body).status()).as(bad.toString()).isEqualTo(400);
        }
        assertThat(db.count("SELECT count(*) FROM irl.cities WHERE slug = 'zz-ok'", Db.p())).isZero();
        UUID blr = cityId("blr");
        assertThat(patch("/v1/admin/cities/" + blr, admin, Map.of()).status()).isEqualTo(400);
        assertThat(patch("/v1/admin/cities/" + blr, admin, Map.of("slug", "bom")).status()).isEqualTo(409);
        assertThat(patch("/v1/admin/cities/" + UUID.randomUUID(), admin, Map.of("name", "Nowhere")).status()).isEqualTo(404);
        assertThat(get("/v1/admin/cities?status=bogus", admin).status()).isEqualTo(400);
    }

    @Test
    void cityListPaginates() throws Exception {
        TestUser admin = admin();
        List<String> slugs = new ArrayList<>();
        String cursor = null;
        do {
            Result page = get("/v1/admin/cities?limit=3" + (cursor == null ? "" : "&cursor=" + cursor), admin);
            assertThat(page.status()).isEqualTo(200);
            slugs.addAll(ids(page.json().path("items"), "slug"));
            JsonNode next = page.json().path("nextCursor");
            cursor = next.isNull() || next.isMissingNode() ? null : next.asText();
        } while (cursor != null);
        assertThat(slugs).contains("blr", "bom", "del", "hyd", "pnq", "maa", "ccu", "amd").doesNotHaveDuplicates();
    }

    @Test
    void anAdminAddsACountryWhoseCitiesTakeItsDefaults() throws Exception {
        TestUser admin = admin(), mod = moderator();
        Map<String, Object> country = Map.of("code", "NZ", "names", Map.of("en", "New Zealand", "hi", "न्यूज़ीलैंड"), "currency", "NZD",
                "defaultTimezone", "Pacific/Auckland", "languages", List.of("en"));
        assertThat(post("/v1/admin/countries", mod, country).status()).isEqualTo(403);
        Result created = post("/v1/admin/countries", admin, country);
        assertThat(created.status()).as(created.body()).isEqualTo(201);
        assertThat(created.json().path("status").asText()).isEqualTo("coming_soon");
        assertThat(post("/v1/admin/countries", admin, country).status()).isEqualTo(409);

        String slug = "nz" + unique("c").replace("-", "").substring(1, 8).toLowerCase();
        Map<String, Object> city = new java.util.HashMap<>(Map.of("slug", slug, "name", "Auckland", "countryCode", "NZ",
                "center", Map.of("lat", -36.85, "lng", 174.76), "intro", Map.of("en", "Harbour walks.")));
        Result added = post("/v1/admin/cities", admin, city);
        assertThat(added.status()).as(added.body()).isEqualTo(201);
        try {
            assertThat(added.json().path("timezone").asText()).isEqualTo("Pacific/Auckland");
            assertThat(added.json().path("currency").asText()).isEqualTo("NZD");
            assertThat(added.json().path("intros").path("en").asText()).isEqualTo("Harbour walks.");
            assertThat(patch("/v1/admin/countries/NZ", admin, Map.of("status", "hidden")).status()).isEqualTo(409);
            // admin writes drop the cached catalog, so the new country and city show at once
            JsonNode meta = get("/v1/meta", null).json();
            assertThat(ids(meta.path("countries"), "code")).contains("IN", "NZ");
            assertThat(ids(meta.path("cities"), "slug")).contains(slug);
        } finally {
            patch("/v1/admin/cities/" + added.json().path("id").asText(), admin, Map.of("status", "hidden"));
        }
        assertThat(patch("/v1/admin/countries/NZ", admin, Map.of("status", "hidden")).status()).isEqualTo(200);
        assertThat(patch("/v1/admin/cities/" + added.json().path("id").asText(), admin, Map.of("status", "live")).status()).isEqualTo(400);
        city.put("slug", slug + "x");
        city.put("countryCode", "FR");
        assertThat(post("/v1/admin/cities", admin, city).json().at("/error/fields/countryCode").asText()).isEqualTo("Add the country first.");
        assertThat(ids(get("/v1/meta", null).json().path("countries"), "code")).doesNotContain("NZ");
    }

    // ------------------------------------------------------------------ collections

    @Test
    void collectionsCanBeCreatedChangedAndDeleted() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID event = newEvent(owner.id(), "published"), second = newEvent(owner.id(), "published"), mumbai = newEvent(owner.id(), "published", unique("M"), "bom");
        UUID venue = newVenue(owner.id(), "active"), community = newCommunity(owner.id(), "active");
        String city = cityId("blr").toString();
        Result created = post("/v1/admin/collections", mod, Map.of("cityId", city, "title", "Weekend picks", "subtitle", "Hand picked",
                "items", List.of(Map.of("type", "event", "id", event.toString()), Map.of("type", "venue", "id", venue.toString()),
                        Map.of("type", "community", "id", community.toString()))));
        assertThat(created.status()).isEqualTo(201);
        String id = created.json().path("id").asText();
        assertThat(created.json().path("status").asText()).isEqualTo("draft");
        assertThat(created.json().path("slug").asText()).startsWith("weekend-picks");
        assertThat(created.json().path("items")).hasSize(3);
        assertThat(created.json().path("items").get(0).path("type").asText()).isEqualTo("event");

        assertThat(post("/v1/admin/collections", mod, Map.of("cityId", city, "title", "x")).status()).isEqualTo(400);
        assertThat(post("/v1/admin/collections", mod, Map.of("cityId", UUID.randomUUID().toString(), "title", "Ghost city")).status()).isEqualTo(400);
        assertThat(post("/v1/admin/collections", mod, Map.of("cityId", city, "title", "Wrong city", "items", List.of(Map.of("type", "event", "id", mumbai.toString())))).status()).isEqualTo(400);
        assertThat(post("/v1/admin/collections", mod, Map.of("cityId", city, "title", "Dupes", "items", List.of(Map.of("type", "event", "id", event.toString()),
                Map.of("type", "event", "id", event.toString())))).status()).isEqualTo(400);
        assertThat(post("/v1/admin/collections", mod, Map.of("cityId", city, "title", "Bad type", "items", List.of(Map.of("type", "plan", "id", event.toString())))).status()).isEqualTo(400);

        Result updated = patch("/v1/admin/collections/" + id, mod, Map.of("status", "published", "position", 3, "items", List.of(Map.of("type", "event", "id", second.toString()))));
        assertThat(updated.status()).isEqualTo(200);
        assertThat(updated.json().path("status").asText()).isEqualTo("published");
        assertThat(updated.json().path("items")).hasSize(1);
        assertThat(updated.json().path("items").get(0).path("id").asText()).isEqualTo(second.toString());
        assertThat(patch("/v1/admin/collections/" + id, mod, Map.of()).status()).isEqualTo(400);
        assertThat(patch("/v1/admin/collections/" + id, mod, Map.of("status", "gone")).status()).isEqualTo(400);

        assertThat(ids(get("/v1/admin/collections?city=blr&status=published&limit=50", mod).json().path("items"), "id")).contains(id);
        assertThat(get("/v1/admin/collections/" + id, mod).json().path("title").asText()).isEqualTo("Weekend picks");
        assertThat(delete("/v1/admin/collections/" + id, mod).status()).isEqualTo(204);
        assertThat(get("/v1/admin/collections/" + id, mod).status()).isEqualTo(404);
        assertThat(db.count("SELECT count(*) FROM irl.curated_collection_items WHERE collection_id = :c", Db.p("c", UUID.fromString(id)))).isZero();
        assertThat(auditCount("collection.create", id)).isEqualTo(1);
        assertThat(auditCount("collection.update", id)).isEqualTo(1);
        assertThat(auditCount("collection.delete", id)).isEqualTo(1);
    }
}
