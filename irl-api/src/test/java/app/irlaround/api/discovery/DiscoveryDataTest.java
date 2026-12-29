package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.events.DiscoveryDataContributor;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Account export and erasure of everything discovery keeps about a person. */
class DiscoveryDataTest extends DiscoveryTestSupport {
    @Autowired DiscoveryDataContributor contributor;
    @Autowired PlatformTransactionManager transactions;

    private String value(String sql, UUID id) {
        return db.one(sql, Db.p("id", id), (rs, i) -> rs.getString(1)).orElse(null);
    }

    private void comment(UUID event, TestUser user, String body) {
        db.update("INSERT INTO irl.event_comments (event_id, user_id, body) VALUES (:e, :u, :b)", Db.p("e", event, "u", user.id(), "b", body));
        db.update("UPDATE irl.events SET comment_count = comment_count + 1 WHERE id = :e", Db.p("e", event));
    }

    private void save(UUID event, TestUser user) {
        db.update("INSERT INTO irl.event_saves (event_id, user_id) VALUES (:e, :u)", Db.p("e", event, "u", user.id()));
        recount(event);
    }

    @Test
    void exportsAndErasesOnePersonsDataWithoutTouchingOthers() {
        City city = newCity("dat");
        TestUser me = newUser("leaver");
        TestUser friend = newUser("stayer");

        UUID theirs = event(city).title("Someone else's show").by(friend).save();
        attend(theirs, me, "going");
        attend(theirs, friend, "going");
        save(theirs, me);
        save(theirs, friend);
        comment(theirs, me, "See you there");
        comment(theirs, friend, "Yes!");
        db.update("INSERT INTO irl.event_shares (event_id, user_id, channel) VALUES (:e, :u, 'whatsapp')", Db.p("e", theirs, "u", me.id()));
        db.update("INSERT INTO irl.reminder_log (user_id, event_id, kind) VALUES (:u, :e, 'two_hours')", Db.p("u", me.id(), "e", theirs));
        db.update("INSERT INTO irl.search_history (user_id, query) VALUES (:u, 'jazz'), (:f, 'yoga')", Db.p("u", me.id(), "f", friend.id()));
        db.update("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, event_id) VALUES ('event', :u, :f, :e), ('event', :f, :u, :e)", Db.p("u", me.id(), "f", friend.id(), "e", theirs));

        UUID shared = organizer(me, "Shared Crew", false);
        addMember(shared, friend);
        UUID solo = organizer(me, "Solo Act", false);
        UUID draft = event(city).by(me).status("draft").save();
        UUID open = event(city).by(me).title("My public meetup").save();
        UUID personal = event(city).by(me).title("My house party").visibility("unlisted").save();
        UUID teamLink = event(city).by(me).organizer(shared).visibility("unlisted").save();
        UUID myVenue = venue(city, "My Listed Spot", city.lat(), city.lng(), "cafe", 0.2);
        UUID waiting = venue(city, "My Waiting Spot", city.lat() + 0.01, city.lng(), "cafe", 0.1, "pending_review", "user");
        db.update("UPDATE irl.venues SET created_by = :u WHERE id IN (:ids)", Db.p("u", me.id(), "ids", List.of(myVenue, waiting)));
        db.update("INSERT INTO irl.organizer_announcements (organizer_id, event_id, author_id, message) VALUES (:o, :e, :u, 'Doors at six')", Db.p("o", shared, "e", open, "u", me.id()));

        JsonNode data = json.valueToTree(contributor.export(me.id()));
        assertEquals(theirs.toString(), data.get("savedEvents").get(0).get("eventId").asText(), data.toString());
        assertEquals("going", data.get("eventAttendance").get(0).get("status").asText());
        assertEquals("See you there", data.get("eventComments").get(0).get("body").asText());
        assertEquals("whatsapp", data.get("eventShares").get(0).get("channel").asText());
        assertEquals(4, data.get("eventsCreated").size());
        assertEquals(2, data.get("venuesCreated").size());
        assertEquals(2, data.get("organizerMemberships").size());
        assertEquals("Doors at six", data.get("organizerAnnouncements").get(0).get("message").asText());
        assertEquals(List.of("jazz"), texts(data.get("searchHistory"), null));
        assertEquals(List.of(), texts(data.get("searchHistory"), null).stream().filter("yoga"::equals).toList());

        new TransactionTemplate(transactions).executeWithoutResult(status -> contributor.erase(me.id()));

        assertEquals(1, intOf("SELECT count(*) FROM irl.events WHERE id = :id AND going_count = 1 AND save_count = 1 AND comment_count = 1", "id", theirs));
        assertEquals(0, intOf("SELECT count(*) FROM irl.event_attendees WHERE user_id = :u", "u", me.id()));
        assertEquals(0, intOf("SELECT count(*) FROM irl.event_saves WHERE user_id = :u", "u", me.id()));
        assertEquals(1, intOf("SELECT count(*) FROM irl.event_comments WHERE user_id = :u AND status = 'removed' AND body = '[deleted]'", "u", me.id()));
        assertEquals(0, intOf("SELECT count(*) FROM irl.event_shares WHERE user_id = :u", "u", me.id()));
        assertEquals(1, intOf("SELECT count(*) FROM irl.event_shares WHERE event_id = :e", "e", theirs), "the share is still counted, without the person");
        assertEquals(0, intOf("SELECT count(*) FROM irl.reminder_log WHERE user_id = :u", "u", me.id()));
        assertEquals(0, intOf("SELECT count(*) FROM irl.search_history WHERE user_id = :u", "u", me.id()));
        assertEquals(0, intOf("SELECT count(*) FROM irl.invitations WHERE inviter_id = :u OR invitee_id = :u", "u", me.id()));
        assertEquals(1, intOf("SELECT count(*) FROM irl.search_history WHERE user_id = :u", "u", friend.id()));

        Map<UUID, String> statuses = Map.of(draft, "removed", open, "published", personal, "removed", teamLink, "published");
        statuses.forEach((id, expected) -> assertEquals(expected, value("SELECT status FROM irl.events WHERE id = :id", id)));
        assertNull(value("SELECT created_by::text FROM irl.events WHERE id = :id", open));
        assertEquals("active", value("SELECT status FROM irl.venues WHERE id = :id", myVenue));
        assertEquals("hidden", value("SELECT status FROM irl.venues WHERE id = :id", waiting));
        assertNull(value("SELECT created_by::text FROM irl.venues WHERE id = :id", myVenue));
        assertEquals(0, intOf("SELECT count(*) FROM irl.organizer_announcements WHERE author_id = :u", "u", me.id()));

        assertEquals(friend.id().toString(), value("SELECT owner_id::text FROM irl.organizers WHERE id = :id", shared), "the team keeps its organiser");
        assertEquals("active", value("SELECT status FROM irl.organizers WHERE id = :id", shared));
        assertEquals("owner", value("SELECT role FROM irl.organizer_members WHERE organizer_id = :id", shared));
        assertEquals("suspended", value("SELECT status FROM irl.organizers WHERE id = :id", solo), "nobody is left to run it");
        assertEquals(0, intOf("SELECT count(*) FROM irl.organizer_members WHERE user_id = :u", "u", me.id()));
    }
}
