package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import org.junit.jupiter.api.Test;

/** Notifications from the going feature: going_friend and going_match, their caps, dedupe, privacy and language. */
class GoingNotificationsTest extends PlacesIntegrationTest {
    record Note(String type, String title, String body, UUID actor, String targetKind, UUID targetId, String dedupe) { }

    List<Note> notes(TestUser user, String type) {
        return db.list("SELECT type, title, body, actor_id, target ->> 'kind' AS kind, (target ->> 'id') AS target_id, dedupe_key FROM irl.notifications WHERE user_id = :u "
                        + "AND type = :t ORDER BY created_at", Db.p("u", user.id(), "t", type),
                (rs, i) -> new Note(rs.getString("type"), rs.getString("title"), rs.getString("body"), Db.uuid(rs, "actor_id"), rs.getString("kind"),
                        rs.getString("target_id") == null ? null : UUID.fromString(rs.getString("target_id")), rs.getString("dedupe_key")));
    }

    @Test
    void followersAreToldAboutSharedEntriesInTheirOwnLanguage() throws Exception {
        UUID venue = newVenue(newCity(IST), "Toit Notify", "pub", 0.5);
        TestUser aanya = newUser("Aanya");
        db.update("UPDATE irl.users SET display_name = 'Aanya' WHERE id = :u", Db.p("u", aanya.id()));
        TestUser english = newUser("english");
        TestUser hindi = newUser("hindi");
        TestUser stranger = newUser("stranger");
        TestUser fan = newUser("fan");
        friends(english, aanya);
        friends(hindi, aanya);
        follow(fan, aanya);
        setLocale(hindi, "hi");
        LocalDate date = today(IST).plusDays(1);
        assertEquals(200, going(aanya, venue, date, "followers").status());
        assertEquals(0, notes(fan, "going_friend").size(), "a follower who is not followed back hears nothing about a friends-only plan");

        List<Note> en = notes(english, "going_friend");
        assertEquals(1, en.size());
        assertEquals("Aanya is going to Toit Notify tomorrow", en.get(0).title());
        assertEquals("See who else is going.", en.get(0).body());
        assertEquals(aanya.id(), en.get(0).actor());
        assertEquals("venue", en.get(0).targetKind());
        assertEquals(venue, en.get(0).targetId());
        assertEquals("going:" + aanya.id() + ":" + venue + ":" + date, en.get(0).dedupe());

        List<Note> hi = notes(hindi, "going_friend");
        assertEquals(1, hi.size());
        assertEquals("Aanya का कल Toit Notify जाने का प्लान है", hi.get(0).title());
        assertEquals("और कौन-कौन जा रहा है, देखिए।", hi.get(0).body());
        assertEquals(0, notes(stranger, "going_friend").size(), "only followers hear about it");
        assertEquals(0, notes(aanya, "going_friend").size(), "never the person themselves");
    }

    @Test
    void nothingIsSentForPrivateEntriesAndRepeatsAreDeduplicated() throws Exception {
        UUID venue = newVenue(newCity(IST), "Quiet Notify", "cafe", 0.5);
        TestUser person = newUser("quietperson");
        TestUser follower = newUser("follower");
        friends(follower, person);
        LocalDate date = today(IST).plusDays(3);
        assertEquals(200, going(person, venue, date, "private").status());
        assertEquals(0, notes(follower, "going_friend").size(), "private is counted but never announced");
        assertEquals(200, going(person, venue, date, "followers").status());
        assertEquals(1, notes(follower, "going_friend").size(), "switching from private to shared announces it once");
        assertEquals(200, going(person, venue, date, "public").status());
        assertEquals(200, put("/v1/venues/" + venue + "/going", person, Map.of("date", date.toString(), "visibility", "public", "note", "changed")).status());
        assertEquals(1, notes(follower, "going_friend").size(), "edits do not notify again");
        assertEquals(200, delete("/v1/venues/" + venue + "/going?date=" + date, person).status());
        assertEquals(200, going(person, venue, date, "followers").status());
        assertEquals(1, notes(follower, "going_friend").size(), "the dedupe key stops a delete and re-add from notifying again");
    }

    @Test
    void aFollowerWithTheSamePlanGetsAMatchInsteadOfAFriendNotice() throws Exception {
        UUID venue = newVenue(newCity(IST), "Match Notify", "cafe", 0.5);
        TestUser aanya = newUser("Aanya");
        db.update("UPDATE irl.users SET display_name = 'Aanya' WHERE id = :u", Db.p("u", aanya.id()));
        TestUser rohan = newUser("rohan");
        TestUser meera = newUser("meera");
        friends(rohan, aanya);
        friends(meera, aanya);
        setLocale(meera, "hi");
        LocalDate date = today(IST).plusDays(2);
        assertEquals(200, going(rohan, venue, date, "private").status());
        assertEquals(200, going(meera, venue, date, "followers").status());
        assertEquals(200, going(aanya, venue, date, "followers").status());

        assertEquals(0, notes(rohan, "going_friend").size());
        List<Note> match = notes(rohan, "going_match");
        assertEquals(1, match.size(), "a private entry still matches, and only its owner is told");
        assertTrue(match.get(0).title().startsWith("You and Aanya are both going to Match Notify on "), match.get(0).title());
        assertEquals("Make it a plan?", match.get(0).body());
        assertEquals("venue", match.get(0).targetKind());
        assertEquals(venue, match.get(0).targetId());
        List<Note> hindiMatch = notes(meera, "going_match");
        assertEquals(1, hindiMatch.size());
        assertTrue(hindiMatch.get(0).title().startsWith("आप और Aanya दोनों "), hindiMatch.get(0).title());
        assertEquals("क्यों न साथ चलने का प्लान बना लें?", hindiMatch.get(0).body());
        assertEquals(0, notes(aanya, "going_match").size(), "the person who just added the plan is not notified");
    }

    @Test
    void atMostThreeFriendNoticesPerPersonPerDay() throws Exception {
        UUID city = newCity(IST);
        TestUser follower = newUser("popular");
        LocalDate date = today(IST).plusDays(2);
        List<TestUser> visitors = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            TestUser visitor = newUser("visitor");
            friends(follower, visitor);
            visitors.add(visitor);
            assertEquals(200, going(visitor, newVenue(city, "Cap Cafe " + i, "cafe", 0.5), date, "followers").status());
        }
        assertEquals(3, notes(follower, "going_friend").size(), "the fourth and fifth are held back");
        assertEquals(0, notes(follower, "going_match").size());
    }

    @Test
    void theDailyCapUsesTheCityDay() throws Exception {
        UUID city = newCity(IST);
        TestUser follower = newUser("capped");
        LocalDate date = today(IST).plusDays(2);
        for (int i = 0; i < 4; i++) {
            TestUser visitor = newUser("v");
            friends(follower, visitor);
            assertEquals(200, going(visitor, newVenue(city, "Day One Cafe " + i, "cafe", 0.5), date, "followers").status());
        }
        assertEquals(3, notes(follower, "going_friend").size());
        Instant cityDayStart = today(IST).atStartOfDay(java.time.ZoneId.of(IST)).toInstant();
        // yesterday evening in Kolkata: the allowance for the new day is back
        db.update("UPDATE irl.notifications SET created_at = :t WHERE user_id = :u", Db.p("t", cityDayStart.minusSeconds(1), "u", follower.id()));
        TestUser fifth = newUser("fifth");
        friends(follower, fifth);
        assertEquals(200, going(fifth, newVenue(city, "Day Two Cafe", "cafe", 0.5), date, "followers").status());
        assertEquals(4, notes(follower, "going_friend").size());
        // everything at the very start of the city's day counts towards today
        db.update("UPDATE irl.notifications SET created_at = :t WHERE user_id = :u", Db.p("t", cityDayStart, "u", follower.id()));
        TestUser sixth = newUser("sixth");
        friends(follower, sixth);
        assertEquals(200, going(sixth, newVenue(city, "Day Three Cafe", "cafe", 0.5), date, "followers").status());
        assertEquals(4, notes(follower, "going_friend").size());
    }

    @Test
    void blockedAndPendingFollowersAreNeverNotified() throws Exception {
        UUID venue = newVenue(newCity(IST), "Blocked Notify", "cafe", 0.5);
        TestUser person = newUser("person");
        TestUser blocked = newUser("blocked");
        TestUser blocker = newUser("blocker");
        TestUser pending = newUser("pending");
        follow(blocked, person);
        follow(blocker, person);
        block(person, blocked);
        block(blocker, person);
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, 'pending')", Db.p("a", pending.id(), "b", person.id()));
        assertEquals(200, going(person, venue, today(IST).plusDays(1), "public").status());
        for (TestUser u : List.of(blocked, blocker, pending)) assertEquals(0, notes(u, "going_friend").size(), u.username());
    }

    @Test
    void goingCountsAsTheFirstActionOfAReferredUser() throws Exception {
        UUID venue = newVenue(newCity(IST), "Referral Cafe", "cafe", 0.5);
        TestUser referrer = newUser("referrer");
        TestUser referee = newUser("referee");
        db.update("INSERT INTO irl.referral_signups (referee_id, referrer_id, code) VALUES (:a, :b, 'CODE1234')", Db.p("a", referee.id(), "b", referrer.id()));
        assertEquals(200, going(referee, venue, today(IST).plusDays(1), "followers").status());
        assertEquals("going", db.value("SELECT first_action FROM irl.referral_signups WHERE referee_id = :a", Db.p("a", referee.id()), String.class));
        assertNotNull(db.value("SELECT first_action_at FROM irl.referral_signups WHERE referee_id = :a", Db.p("a", referee.id()), java.time.OffsetDateTime.class));
        assertEquals(200, going(referee, venue, today(IST).plusDays(2), "followers").status());
        assertFalse(db.value("SELECT first_action FROM irl.referral_signups WHERE referee_id = :a", Db.p("a", referee.id()), String.class).isBlank());
    }

    @Test
    void wordsAreWrittenForEachLanguage() {
        LocalDate today = LocalDate.of(2026, 12, 28); // a Monday
        assertEquals("today", GoingTexts.when("en", today, today));
        assertEquals("tomorrow", GoingTexts.when("en", today.plusDays(1), today));
        assertEquals("on Saturday", GoingTexts.when("en", today.plusDays(5), today));
        assertEquals("on Sat 9 Jan", GoingTexts.when("en", today.plusDays(12), today));
        assertEquals("आज", GoingTexts.when("hi", today, today));
        assertEquals("कल", GoingTexts.when("hi", today.plusDays(1), today));
        assertEquals("शनिवार को", GoingTexts.when("hi", today.plusDays(5), today));
        assertEquals("9 जनवरी (शनिवार) को", GoingTexts.when("hi", today.plusDays(12), today));
        assertEquals("Aanya is going to Toit on Saturday", GoingTexts.friendTitle("en", "Aanya", "Toit", "on Saturday"));
        assertEquals("You and Aanya are both going to Toit on Saturday", GoingTexts.matchTitle("en", "Aanya", "Toit", "on Saturday"));
        assertEquals("Aanya का शनिवार को Toit जाने का प्लान है", GoingTexts.friendTitle("hi", "Aanya", "Toit", "शनिवार को"));
        assertEquals("आप और Aanya दोनों शनिवार को Toit जा रहे हैं", GoingTexts.matchTitle("hi", "Aanya", "Toit", "शनिवार को"));
    }
}
