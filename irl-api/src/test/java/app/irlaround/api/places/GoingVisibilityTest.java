package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

/** Who may see whose "I'm going": public, friends-only and private entries against anonymous, one-way follower, friend, stranger, self and blocked viewers. */
class GoingVisibilityTest extends PlacesIntegrationTest {
    record Seen(boolean friend, boolean person) { }

    Seen seen(Result result, LocalDate date, TestUser owner) {
        assertEquals(200, result.status(), result.body());
        JsonNode day = day(result.json(), date);
        return new Seen(ids(day.get("friends")).contains(owner.id().toString()), ids(day.get("people")).contains(owner.id().toString()));
    }

    @Test
    void visibilityMatrix() throws Exception {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "Toit Matrix", "pub", 0.5);
        LocalDate date = today(IST).plusDays(2);
        for (String visibility : List.of("public", "followers", "private")) {
            TestUser owner = newUser("owner" + visibility);
            TestUser follower = newUser("follower");
            TestUser friend = newUser("friend");
            TestUser stranger = newUser("stranger");
            TestUser blockedByOwner = newUser("blockedbyowner");
            TestUser blockerOfOwner = newUser("blockerofowner");
            follow(follower, owner);
            friends(friend, owner);
            friends(blockedByOwner, owner);   // friends, but the owner blocked them
            friends(blockerOfOwner, owner);   // friends, but blocked the owner
            block(owner, blockedByOwner);
            block(blockerOfOwner, owner);
            assertEquals(200, going(owner, venue, date, visibility).status());
            String path = "/v1/venues/" + venue + "/going?from=" + date + "&days=1";

            boolean listedToPublic = visibility.equals("public");
            boolean listedToFriends = !visibility.equals("private");
            assertEquals(new Seen(false, listedToPublic), seen(get(path, null), date, owner), visibility + " / anonymous");
            assertEquals(new Seen(false, listedToPublic), seen(get(path, stranger), date, owner), visibility + " / stranger");
            assertEquals(new Seen(listedToPublic, false), seen(get(path, follower), date, owner), visibility + " / follower not followed back");
            assertEquals(new Seen(listedToFriends, false), seen(get(path, friend), date, owner), visibility + " / friend");
            assertEquals(new Seen(false, false), seen(get(path, blockedByOwner), date, owner), visibility + " / blocked by the owner");
            assertEquals(new Seen(false, false), seen(get(path, blockerOfOwner), date, owner), visibility + " / blocked the owner");

            JsonNode self = day(get(path, owner).json(), date);
            assertEquals(visibility, self.get("mine").get("visibility").asText(), "self sees the own entry");
            assertFalse(ids(self.get("people")).contains(owner.id().toString()) || ids(self.get("friends")).contains(owner.id().toString()), "never listed to self");
        }
    }

    @Test
    void countsIncludeEveryVisibilityEvenWhenNobodyMayBeListed() throws Exception {
        UUID venue = newVenue(newCity(IST), "Counted Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(1);
        for (String visibility : List.of("public", "followers", "private", "private")) assertEquals(200, going(newUser("goer"), venue, date, visibility).status());
        TestUser stranger = newUser("stranger");
        JsonNode day = day(get("/v1/venues/" + venue + "/going?from=" + date + "&days=1", stranger).json(), date);
        assertEquals(4, day.get("count").asInt());
        assertEquals(1, day.get("people").size(), "only the public one may be listed to a stranger");
        assertEquals(0, day.get("friends").size());
        JsonNode anonymous = day(get("/v1/venues/" + venue + "/going?from=" + date + "&days=1", null).json(), date);
        assertEquals(4, anonymous.get("count").asInt());
        assertEquals(1, anonymous.get("people").size());
        assertEquals(0, anonymous.get("friends").size());
        assertTrue(anonymous.get("mine").isNull());
    }

    @Test
    void aPublicEntryOfAPrivateProfileIsOnlyListedToFriends() throws Exception {
        UUID venue = newVenue(newCity(IST), "Shy Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(1);
        TestUser owner = newUser("shy");
        profile(owner, "private", "public");
        TestUser follower = newUser("follower");
        friends(follower, owner);
        TestUser stranger = newUser("stranger");
        assertEquals(200, going(owner, venue, date, "public").status());
        String path = "/v1/venues/" + venue + "/going?from=" + date + "&days=1";
        assertEquals(new Seen(false, false), seen(get(path, stranger), date, owner));
        assertEquals(new Seen(false, false), seen(get(path, null), date, owner));
        assertEquals(new Seen(true, false), seen(get(path, follower), date, owner));
    }

    @Test
    void pendingFollowsDoNotUnlockFollowersOnlyEntries() throws Exception {
        UUID venue = newVenue(newCity(IST), "Pending Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(1);
        TestUser owner = newUser("owner");
        TestUser requester = newUser("requester");
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, 'pending')", Db.p("a", requester.id(), "b", owner.id()));
        assertEquals(200, going(owner, venue, date, "followers").status());
        assertEquals(new Seen(false, false), seen(get("/v1/venues/" + venue + "/going?from=" + date + "&days=1", requester), date, owner));
    }

    @Test
    void suspendedAndDeletedPeopleDisappearFromListsAndCounts() throws Exception {
        UUID venue = newVenue(newCity(IST), "Ghost Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(1);
        TestUser owner = newUser("ghost");
        assertEquals(200, going(owner, venue, date, "public").status());
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :u", Db.p("u", owner.id()));
        JsonNode day = day(get("/v1/venues/" + venue + "/going?from=" + date + "&days=1", null).json(), date);
        assertEquals(0, day.get("count").asInt());
        assertEquals(0, day.get("people").size());
    }

    @Test
    void friendsAreCappedAtSixAndPeopleAtTwelveWithOverflowSpillingIntoPeople() throws Exception {
        UUID venue = newVenue(newCity(IST), "Crowded Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(3);
        TestUser viewer = newUser("viewer");
        List<TestUser> followed = new java.util.ArrayList<>();
        for (int i = 0; i < 8; i++) {
            TestUser friend = newUser("friend");
            friends(viewer, friend);
            followed.add(friend);
            assertEquals(200, going(friend, venue, date, i % 2 == 0 ? "followers" : "public").status());
        }
        for (int i = 0; i < 14; i++) assertEquals(200, going(newUser("crowd"), venue, date, "public").status());
        TestUser private1 = newUser("quiet");
        assertEquals(200, going(private1, venue, date, "private").status());

        JsonNode day = day(get("/v1/venues/" + venue + "/going?from=" + date + "&days=1", viewer).json(), date);
        assertEquals(23, day.get("count").asInt());
        assertEquals(6, day.get("friends").size());
        assertEquals(12, day.get("people").size());
        List<String> friends = ids(day.get("friends"));
        List<String> people = ids(day.get("people"));
        assertTrue(people.stream().noneMatch(friends::contains), "nobody is listed twice");
        long followedInPeople = followed.stream().filter(f -> people.contains(f.id().toString())).count();
        assertEquals(2, followedInPeople, "the two followed people that did not fit into friends come first in people");
        assertFalse(people.contains(private1.id().toString()));
    }

    @Test
    void aSignedInGoerIsNeverListedToThemselvesButSeesTheirOwnEntry() throws Exception {
        UUID venue = newVenue(newCity(IST), "Solo Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(1);
        TestUser me = newUser("solo");
        Result put = put("/v1/venues/" + venue + "/going", me, java.util.Map.of("date", date.toString(), "window", "evening", "visibility", "public", "note", "Meeting Aanya"));
        assertEquals(200, put.status(), put.body());
        JsonNode mine = day(put.json(), date).get("mine");
        assertEquals("evening", mine.get("window").asText());
        assertEquals("Meeting Aanya", mine.get("note").asText());
        assertEquals(0, day(put.json(), date).get("people").size());
        assertEquals(1, day(put.json(), date).get("count").asInt());
    }

    @Test
    void invalidTokensOnThePublicRouteAreRefusedSoClientsRefresh() throws Exception {
        UUID venue = newVenue(newCity(IST), "Token Cafe", "cafe", 0.5);
        Result result = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/v1/venues/" + venue + "/going").header("Authorization", "Bearer nonsense"), null, null);
        assertEquals(401, result.status());
        assertEquals(200, get("/v1/venues/" + venue + "/going", null).status());
    }
}
