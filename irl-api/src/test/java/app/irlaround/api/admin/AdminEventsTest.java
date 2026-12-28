package app.irlaround.api.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

class AdminEventsTest extends AdminTestSupport {
    private List<String> allIds(String query, TestUser staff) throws Exception {
        List<String> seen = new ArrayList<>();
        String cursor = null;
        do {
            Result page = get("/v1/admin/events?" + query + "&limit=3" + (cursor == null ? "" : "&cursor=" + cursor), staff);
            assertThat(page.status()).isEqualTo(200);
            seen.addAll(ids(page.json().path("items"), "id"));
            JsonNode next = page.json().path("nextCursor");
            cursor = next.isNull() || next.isMissingNode() ? null : next.asText();
        } while (cursor != null);
        return seen;
    }

    @Test
    void listFiltersByStatusTitleCityAndSourceAndPaginates() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        String marker = unique("Findme").replace("-", "");
        List<UUID> pending = new ArrayList<>();
        for (int i = 0; i < 4; i++) pending.add(newEvent(owner.id(), "pending_review", marker + " pending " + i, "blr"));
        UUID published = newEvent(owner.id(), "published", marker + " live", "blr");
        UUID mumbai = newEvent(owner.id(), "published", marker + " mumbai", "bom");
        UUID source = UUID.randomUUID();
        db.update("INSERT INTO irl.event_sources (id, kind, name, permission_status) VALUES (:id, 'csv', :n, 'permitted')", Db.p("id", source, "n", marker + " source"));
        db.update("UPDATE irl.events SET source_id = :s WHERE id = :e", Db.p("s", source, "e", published));

        List<String> queue = allIds("status=pending_review&q=" + marker, mod);
        assertThat(queue).containsExactlyElementsOf(pending.stream().map(UUID::toString).toList()); // oldest first, no duplicates across pages
        assertThat(allIds("q=" + marker + "&city=bom", mod)).containsExactly(mumbai.toString());
        assertThat(allIds("q=" + marker + "&source=" + source, mod)).containsExactly(published.toString());
        assertThat(allIds("q=" + marker + "&source=csv", mod)).contains(published.toString()).doesNotContain(mumbai.toString());
        assertThat(allIds("q=" + marker + "&status=published", mod)).containsExactlyInAnyOrder(published.toString(), mumbai.toString());
        assertThat(get("/v1/admin/events?status=bogus", mod).status()).isEqualTo(400);
        JsonNode row = null;
        for (JsonNode candidate : get("/v1/admin/events?q=" + marker + "&status=published", mod).json().path("items"))
            if (candidate.path("id").asText().equals(published.toString())) row = candidate;
        assertThat(row).isNotNull();
        assertThat(row.path("sourceName").asText()).isEqualTo(marker + " source");
        assertThat(row.path("createdBy").path("username").asText()).isEqualTo(owner.username());
        assertThat(row.path("title").asText()).isEqualTo(marker + " live");
    }

    @Test
    void approvePublishesAndNotifiesTheCreator() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID event = newEvent(owner.id(), "pending_review");
        Result result = post("/v1/admin/events/" + event + "/approve", mod, Map.of("reason", "looks good"));
        assertThat(result.status()).isEqualTo(200);
        assertThat(result.json().path("status").asText()).isEqualTo("published");
        assertThat(eventStatus(event)).isEqualTo("published");
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE id = :e AND published_at IS NOT NULL", Db.p("e", event))).isEqualTo(1);
        assertThat(notifications(owner.id(), "event_approved")).isEqualTo(1);
        assertThat(moderationCount("approve", event)).isEqualTo(1);
        assertThat(auditCount("event.approve", event)).isEqualTo(1);
        assertThat(post("/v1/admin/events/" + event + "/approve", mod, Map.of()).status()).isEqualTo(409);
        assertThat(notifications(owner.id(), "event_approved")).isEqualTo(1);
        assertThat(post("/v1/admin/events/" + UUID.randomUUID() + "/approve", mod, Map.of()).status()).isEqualTo(404);
    }

    @Test
    void rejectNeedsAReasonAndTellsTheCreator() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID event = newEvent(owner.id(), "pending_review");
        String path = "/v1/admin/events/" + event + "/reject";
        assertThat(post(path, mod, Map.of("reason", "")).status()).isEqualTo(400);
        assertThat(post(path, mod, Map.of("reason", "x".repeat(501))).status()).isEqualTo(400);
        assertThat(eventStatus(event)).isEqualTo("pending_review");
        assertThat(post(path, mod, Map.of("reason", "Add a clear venue address")).status()).isEqualTo(200);
        assertThat(eventStatus(event)).isEqualTo("rejected");
        assertThat(db.value("SELECT body FROM irl.notifications WHERE user_id = :u AND type = 'event_rejected'", Db.p("u", owner.id()), String.class))
                .contains("Add a clear venue address");
        assertThat(post(path, mod, Map.of("reason", "again please")).status()).isEqualTo(409);
        // a rejected event can still be approved after the organiser fixes it
        assertThat(post("/v1/admin/events/" + event + "/approve", mod, Map.of()).status()).isEqualTo(200);
    }

    @Test
    void removeAndRestoreKeepAnAuditTrail() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID live = newEvent(owner.id(), "published");
        UUID fresh = newEvent(owner.id(), "pending_review");
        assertThat(post("/v1/admin/events/" + live + "/remove", mod, Map.of("reason", "scam")).status()).isEqualTo(200);
        assertThat(eventStatus(live)).isEqualTo("removed");
        assertThat(notifications(owner.id(), "moderation")).isEqualTo(1);
        assertThat(post("/v1/admin/events/" + live + "/remove", mod, Map.of()).status()).isEqualTo(409);
        assertThat(post("/v1/admin/events/" + live + "/restore", mod, Map.of()).status()).isEqualTo(200);
        assertThat(eventStatus(live)).isEqualTo("published");
        assertThat(post("/v1/admin/events/" + live + "/restore", mod, Map.of()).status()).isEqualTo(409);
        // never published: restoring goes back to review, not to the public
        assertThat(post("/v1/admin/events/" + fresh + "/remove", mod, Map.of()).status()).isEqualTo(200);
        assertThat(post("/v1/admin/events/" + fresh + "/restore", mod, Map.of()).status()).isEqualTo(200);
        assertThat(eventStatus(fresh)).isEqualTo("pending_review");
        assertThat(moderationCount("remove", live)).isEqualTo(1);
        assertThat(moderationCount("restore", live)).isEqualTo(1);
        assertThat(auditCount("event.remove", live)).isEqualTo(1);
        assertThat(auditCount("event.restore", live)).isEqualTo(1);
    }

    @Test
    void patchChangesOnlyTheFieldsSentAndValidatesThem() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID event = newEvent(owner.id(), "published", "Original title", "blr");
        String path = "/v1/admin/events/" + event;
        assertThat(patch(path, mod, Map.of()).status()).isEqualTo(400);
        assertThat(patch(path, mod, Map.of("status", "published")).status()).isEqualTo(400);
        assertThat(patch(path, mod, Map.of("title", "ab")).status()).isEqualTo(400);
        assertThat(patch(path, mod, Map.of("categoryId", "no-such-category")).status()).isEqualTo(400);
        assertThat(patch(path, mod, Map.of("bookingUrl", "http://insecure.example")).status()).isEqualTo(400);
        assertThat(patch(path, mod, Map.of("priceMin", 500, "priceMax", 100)).status()).isEqualTo(400);
        assertThat(patch(path, mod, Map.of("endsAt", "2000-01-01T00:00:00Z")).status()).isEqualTo(400);
        assertThat(db.value("SELECT title FROM irl.events WHERE id = :e", Db.p("e", event), String.class)).isEqualTo("Original title");

        Result ok = patch(path, mod, Map.of("title", "Fixed title", "description", "Now with details", "categoryId", "comedy", "priceMin", 100, "priceMax", 250,
                "isFree", false, "bookingUrl", "https://tickets.example/e", "location", Map.of("lat", 12.97, "lng", 77.59), "locationName", "Town Hall"));
        assertThat(ok.status()).isEqualTo(200);
        assertThat(ok.json().path("title").asText()).isEqualTo("Fixed title");
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE id = :e AND primary_category_id = 'comedy' AND price_max = 250 AND location IS NOT NULL "
                + "AND location_name = 'Town Hall' AND dedupe_key IS NOT NULL", Db.p("e", event))).isEqualTo(1);
        assertThat(auditCount("event.patch", event)).isEqualTo(1);
        // the title feeds the dedupe key, so renaming back changes it again
        String before = db.value("SELECT dedupe_key FROM irl.events WHERE id = :e", Db.p("e", event), String.class);
        assertThat(patch(path, mod, Map.of("title", "A different title")).status()).isEqualTo(200);
        assertThat(db.value("SELECT dedupe_key FROM irl.events WHERE id = :e", Db.p("e", event), String.class)).isNotEqualTo(before);
    }

    @Test
    void featuredSlotsValidateAndAreAudited() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        UUID live = newEvent(owner.id(), "published");
        UUID pending = newEvent(owner.id(), "pending_review");
        UUID bomEvent = newEvent(owner.id(), "published", unique("Mumbai"), "bom");
        UUID blr = cityId("blr");
        String ends = java.time.Instant.now().plusSeconds(86400).toString();
        assertThat(post("/v1/admin/featured", mod, Map.of("cityId", blr.toString(), "eventId", pending.toString(), "endsAt", ends)).status()).isEqualTo(400);
        assertThat(post("/v1/admin/featured", mod, Map.of("cityId", blr.toString(), "eventId", bomEvent.toString(), "endsAt", ends)).status()).isEqualTo(400);
        assertThat(post("/v1/admin/featured", mod, Map.of("cityId", blr.toString(), "eventId", live.toString(), "endsAt", "2001-01-01T00:00:00Z")).status()).isEqualTo(400);
        assertThat(post("/v1/admin/featured", mod, Map.of("cityId", blr.toString(), "eventId", UUID.randomUUID().toString(), "endsAt", ends)).status()).isEqualTo(404);
        Result created = post("/v1/admin/featured", mod, Map.of("cityId", blr.toString(), "eventId", live.toString(), "endsAt", ends, "position", 2));
        assertThat(created.status()).isEqualTo(201);
        String slot = created.json().path("id").asText();
        assertThat(created.json().path("active").asBoolean()).isTrue();
        assertThat(created.json().path("event").path("id").asText()).isEqualTo(live.toString());
        assertThat(get("/v1/admin/featured?city=blr&active=true", mod).json().path("items").toString()).contains(slot);
        assertThat(patch("/v1/admin/featured/" + slot, mod, Map.of("position", 5)).json().path("position").asInt()).isEqualTo(5);
        assertThat(patch("/v1/admin/featured/" + slot, mod, Map.of("position", 99)).status()).isEqualTo(400);
        assertThat(moderationCount("feature", live)).isEqualTo(1);
        assertThat(delete("/v1/admin/featured/" + slot, mod).status()).isEqualTo(204);
        assertThat(delete("/v1/admin/featured/" + slot, mod).status()).isEqualTo(404);
        assertThat(moderationCount("unfeature", live)).isEqualTo(1);
        assertThat(auditCount("featured.create", slot)).isEqualTo(1);
        assertThat(auditCount("featured.delete", slot)).isEqualTo(1);
    }

    @Test
    void duplicateGroupsListAndMergeMovesEverythingWithoutLosingOrDoubleCounting() throws Exception {
        TestUser mod = moderator(), owner = newUser("owner");
        TestUser a = newUser("a"), b = newUser("b"), c = newUser("c");
        UUID winner = newEvent(owner.id(), "published", unique("Dup party"), "blr");
        UUID loser = newEvent(owner.id(), "published", unique("Dup party"), "blr");
        String key = unique("dedupe").replace("-", "");
        db.update("UPDATE irl.events SET dedupe_key = :k WHERE id IN (:a, :b)", Db.p("k", key, "a", winner, "b", loser));

        // attendance: a is 'interested' on the winner and 'going' on the loser (conflict, going wins); b only on the loser; c only on the winner
        db.update("INSERT INTO irl.event_attendees (event_id, user_id, status) VALUES (:w, :a, 'interested'), (:w, :c, 'going'), (:l, :a, 'going'), (:l, :b, 'interested')",
                Db.p("w", winner, "l", loser, "a", a.id(), "b", b.id(), "c", c.id()));
        db.update("INSERT INTO irl.event_saves (event_id, user_id) VALUES (:w, :a), (:l, :a), (:l, :b)", Db.p("w", winner, "l", loser, "a", a.id(), "b", b.id()));
        db.update("INSERT INTO irl.event_shares (event_id, channel) VALUES (:l, 'whatsapp'), (:w, 'native')", Db.p("w", winner, "l", loser));
        newComment(winner, a.id());
        newComment(loser, b.id());
        newComment(loser, c.id());
        db.update("UPDATE irl.events e SET interested_count = (SELECT count(*) FROM irl.event_attendees WHERE event_id = e.id AND status = 'interested'), "
                + "going_count = (SELECT count(*) FROM irl.event_attendees WHERE event_id = e.id AND status = 'going') WHERE e.id IN (:w, :l)", Db.p("w", winner, "l", loser));
        UUID community = newCommunity(owner.id(), "active");
        db.update("INSERT INTO irl.community_events (community_id, event_id) VALUES (:c, :w), (:c, :l)", Db.p("c", community, "w", winner, "l", loser));

        // the group is listed with both events
        JsonNode group = null;
        String cursor = null;
        do {
            Result page = get("/v1/admin/duplicates?city=blr&limit=50" + (cursor == null ? "" : "&cursor=" + cursor), mod);
            assertThat(page.status()).isEqualTo(200);
            for (JsonNode g : page.json().path("items")) if (g.path("key").asText().equals(key)) group = g;
            JsonNode next = page.json().path("nextCursor");
            cursor = next.isNull() || next.isMissingNode() ? null : next.asText();
        } while (cursor != null && group == null);
        assertThat(group).isNotNull();
        assertThat(ids(group.path("events"), "id")).containsExactlyInAnyOrder(winner.toString(), loser.toString());

        assertThat(post("/v1/admin/events/" + loser + "/merge", mod, Map.of("intoId", loser.toString())).status()).isEqualTo(400);
        assertThat(post("/v1/admin/events/" + loser + "/merge", mod, Map.of("intoId", UUID.randomUUID().toString())).status()).isEqualTo(404);
        UUID elsewhere = newEvent(owner.id(), "published", unique("Other city"), "bom");
        assertThat(post("/v1/admin/events/" + loser + "/merge", mod, Map.of("intoId", elsewhere.toString())).status()).isEqualTo(409);

        Result merged = post("/v1/admin/events/" + loser + "/merge", mod, Map.of("intoId", winner.toString()));
        assertThat(merged.status()).isEqualTo(200);
        assertThat(merged.json().path("id").asText()).isEqualTo(winner.toString());

        assertThat(db.count("SELECT count(*) FROM irl.event_attendees WHERE event_id = :l", Db.p("l", loser))).isZero();
        assertThat(db.column("SELECT user_id::text || ':' || status FROM irl.event_attendees WHERE event_id = :w ORDER BY 1", Db.p("w", winner), String.class))
                .containsExactlyInAnyOrder(a.id() + ":going", b.id() + ":interested", c.id() + ":going");
        assertThat(db.count("SELECT count(*) FROM irl.event_saves WHERE event_id = :w", Db.p("w", winner))).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.event_comments WHERE event_id = :w", Db.p("w", winner))).isEqualTo(3);
        assertThat(db.count("SELECT count(*) FROM irl.event_shares WHERE event_id = :w", Db.p("w", winner))).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.community_events WHERE event_id = :w AND community_id = :c", Db.p("w", winner, "c", community))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.community_events WHERE event_id = :l", Db.p("l", loser))).isZero();
        assertThat(db.count("SELECT count(*) FROM irl.events WHERE id = :w AND going_count = 2 AND interested_count = 1 AND save_count = 2 AND share_count = 2 "
                + "AND comment_count = 3", Db.p("w", winner))).isEqualTo(1);
        assertThat(eventStatus(loser)).isEqualTo("removed");
        assertThat(db.value("SELECT duplicate_of FROM irl.events WHERE id = :l", Db.p("l", loser), UUID.class)).isEqualTo(winner);
        assertThat(moderationCount("merge_duplicate", loser)).isEqualTo(1);
        assertThat(auditCount("event.merge", loser)).isEqualTo(1);
        assertThat(post("/v1/admin/events/" + loser + "/merge", mod, Map.of("intoId", winner.toString())).status()).isEqualTo(409);
    }
}
