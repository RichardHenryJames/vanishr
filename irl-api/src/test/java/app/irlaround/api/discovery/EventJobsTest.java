package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import app.irlaround.api.common.Db;
import org.junit.jupiter.api.Test;

class EventJobsTest extends DiscoveryTestSupport {
    private String status(UUID id) {
        return db.value("SELECT status FROM irl.events WHERE id = :e", Db.p("e", id), String.class);
    }

    @Test
    void endedEventsBecomeCompletedAndOthersAreUntouched() {
        City city = newCity("job");
        Instant now = Instant.now();
        UUID endedWithEnd = event(city).at(now.minus(Duration.ofHours(8))).ends(now.minus(Duration.ofHours(2))).save();
        UUID endedWithoutEnd = event(city).at(now.minus(Duration.ofHours(7))).save();
        UUID underWay = event(city).at(now.minus(Duration.ofHours(1))).ends(now.plus(Duration.ofHours(3))).save();
        UUID noEndYet = event(city).at(now.minus(Duration.ofHours(5))).save();
        UUID future = event(city).at(now.plus(Duration.ofDays(1))).save();
        UUID unlistedEnded = event(city).visibility("unlisted").at(now.minus(Duration.ofDays(2))).save();
        UUID suggestion = event(city).suggestion().save();
        UUID cancelled = event(city).status("cancelled").at(now.minus(Duration.ofDays(2))).save();
        UUID pending = event(city).status("pending_review").at(now.minus(Duration.ofDays(2))).save();
        int changed = eventJobs.completeEnded(now);
        assertTrue(changed >= 3, "at least the three ended events changed: " + changed);
        assertEquals("completed", status(endedWithEnd));
        assertEquals("completed", status(endedWithoutEnd));
        assertEquals("completed", status(unlistedEnded));
        assertEquals("published", status(underWay));
        assertEquals("published", status(noEndYet), "5 h after the start with no end it is still inside the 6 h window");
        assertEquals("published", status(future));
        assertEquals("published", status(suggestion));
        assertEquals("cancelled", status(cancelled));
        assertEquals("pending_review", status(pending));
        assertEquals(0, eventJobs.completeEnded(now), "a second run finds nothing");
        assertEquals(1, eventJobs.completeEnded(now.plus(Duration.ofHours(2))) >= 1 ? 1 : 0);
        assertEquals("completed", status(noEndYet), "once 6 h have passed since the start it is completed");
    }

    @Test
    void completionIsSafeToRunFromTwoThreadsAtOnce() throws Exception {
        City city = newCity("job2");
        Instant now = Instant.now();
        UUID[] ids = new UUID[40];
        for (int i = 0; i < ids.length; i++) ids[i] = event(city).at(now.minus(Duration.ofDays(1))).ends(now.minus(Duration.ofHours(3))).save();
        Thread a = new Thread(() -> eventJobs.completeEnded(now));
        Thread b = new Thread(() -> eventJobs.completeEnded(now));
        a.start();
        b.start();
        a.join();
        b.join();
        for (UUID id : ids) assertEquals("completed", status(id));
    }

    @Test
    void reminders24HoursAheadGoToGoingAndInterestedOnceAndTwoHoursAheadOnlyToGoing() {
        City city = newCity("rem");
        Instant now = Instant.now();
        UUID dayAhead = event(city).title("Day ahead show").at(now.plus(Duration.ofHours(20))).place("The Hall").save();
        UUID soon = event(city).title("Soon show").at(now.plus(Duration.ofMinutes(90))).save();
        UUID farAway = event(city).title("Far away show").at(now.plus(Duration.ofDays(3))).save();
        UUID cancelled = event(city).status("cancelled").at(now.plus(Duration.ofHours(10))).save();
        TestUser going = newUser("going");
        TestUser interested = newUser("interested");
        TestUser hindi = newUser("hindi");
        db.update("UPDATE irl.users SET locale = 'hi' WHERE id = :u", Db.p("u", hindi.id()));
        attend(dayAhead, going, "going");
        attend(dayAhead, interested, "interested");
        attend(dayAhead, hindi, "going");
        attend(soon, going, "going");
        attend(soon, interested, "interested");
        attend(farAway, going, "going");
        attend(cancelled, going, "going");
        eventJobs.sendReminders(now);
        assertEquals(1, reminders(going, dayAhead), "going person gets the 24 h reminder");
        assertEquals(1, reminders(interested, dayAhead), "interested people get the 24 h reminder too");
        assertEquals(1, reminders(going, soon), "and the 2 h reminder when going");
        assertEquals(0, reminders(interested, soon), "interested people do not get the 2 h reminder");
        assertEquals(0, reminders(going, farAway));
        assertEquals(0, reminders(going, cancelled));
        assertEquals(1, intOf("SELECT count(*) FROM irl.reminder_log WHERE user_id = :u AND event_id = :e AND kind = 'day_before'", "u", going.id(), "e", dayAhead));
        assertEquals(1, intOf("SELECT count(*) FROM irl.reminder_log WHERE user_id = :u AND event_id = :e AND kind = 'two_hours'", "u", going.id(), "e", soon));
        String title = db.value("SELECT title FROM irl.notifications WHERE user_id = :u AND type = 'event_reminder' AND target ->> 'id' = :e", Db.p("u", going.id(), "e", dayAhead.toString()), String.class);
        assertEquals("Day ahead show is coming up", title);
        String hindiTitle = db.value("SELECT title FROM irl.notifications WHERE user_id = :u AND type = 'event_reminder' AND target ->> 'id' = :e", Db.p("u", hindi.id(), "e", dayAhead.toString()), String.class);
        assertEquals(app.irlaround.api.events.Words.reminderTitle("hi", "day_before", "Day ahead show"), hindiTitle);
        assertTrue(hindiTitle.contains("Day ahead show"));
        // running again sends nothing new
        int before = intOf("SELECT count(*) FROM irl.notifications WHERE type = 'event_reminder' AND user_id = :u", "u", going.id());
        assertEquals(0, eventJobs.sendReminders(now));
        assertEquals(before, intOf("SELECT count(*) FROM irl.notifications WHERE type = 'event_reminder' AND user_id = :u", "u", going.id()));
    }

    @Test
    void anEventThatMovesIntoTheTwoHourWindowGetsTheSecondReminderAfterTheFirst() {
        City city = newCity("rem2");
        Instant now = Instant.now();
        UUID id = event(city).at(now.plus(Duration.ofHours(10))).save();
        TestUser fan = newUser("fan");
        attend(id, fan, "going");
        eventJobs.sendReminders(now);
        assertEquals(1, reminders(fan, id));
        eventJobs.sendReminders(now.plus(Duration.ofHours(9)));
        assertEquals(2, reminders(fan, id), "the later reminder is a different kind");
        eventJobs.sendReminders(now.plus(Duration.ofHours(9)));
        assertEquals(2, reminders(fan, id));
    }

    @Test
    void suspendedPeopleAndStartedEventsGetNoReminders() {
        City city = newCity("rem3");
        Instant now = Instant.now();
        UUID id = event(city).at(now.plus(Duration.ofHours(5))).save();
        UUID started = event(city).at(now.minus(Duration.ofHours(1))).save();
        TestUser fan = newUser("fan");
        TestUser suspended = newUser("suspended");
        attend(id, fan, "going");
        attend(id, suspended, "going");
        attend(started, fan, "going");
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :u", Db.p("u", suspended.id()));
        eventJobs.sendReminders(now);
        assertEquals(1, reminders(fan, id));
        assertEquals(0, reminders(suspended, id));
        assertEquals(0, reminders(fan, started));
    }

    private int reminders(TestUser user, UUID event) {
        return intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_reminder' AND target ->> 'id' = :e", "u", user.id(), "e", event.toString());
    }
}
