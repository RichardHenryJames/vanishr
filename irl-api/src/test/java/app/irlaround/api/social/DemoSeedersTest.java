package app.irlaround.api.social;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.communities.CommunityDemoSeeder;
import app.irlaround.api.plans.PlanDemoSeeder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DemoSeedersTest extends SocialTest {
    @Autowired CommunityDemoSeeder communitySeeder;
    @Autowired PlanDemoSeeder planSeeder;
    @Autowired SocialDemoSeeder socialSeeder;
    @Autowired PlatformTransactionManager transactions;

    private void people(int count) {
        for (int i = 0; i < count; i++) newUser("demo.person" + i);
    }

    /** The database is shared: other tests keep 'demo' fixtures in their own test cities, which these counts must not include. */
    @BeforeEach
    void unflagFixturesOutsideTheMetros() {
        db.update("UPDATE irl.communities SET confidence = 'confirmed' WHERE confidence = 'demo' AND city_id NOT IN "
                + "(SELECT id FROM irl.cities WHERE slug IN ('blr','bom','del','hyd','pnq','maa','ccu','amd'))", Db.p());
    }

    private long demoCommunities() {
        return db.count("SELECT count(*) FROM irl.communities WHERE confidence = 'demo'", Db.p());
    }

    @Test
    void theSeedersRunInTheDocumentedOrder() {
        assertEquals(40, communitySeeder.order());
        assertEquals(50, planSeeder.order());
        assertEquals(60, socialSeeder.order());
    }

    @Test
    void sampleCommunitiesSpanTheMetrosAndAreFlaggedAsDemo() {
        people(8);
        communitySeeder.seed();
        assertEquals(16, demoCommunities());
        assertEquals(8, db.count("SELECT count(DISTINCT city_id) FROM irl.communities WHERE confidence = 'demo'", Db.p()), "every live metro has at least one");
        assertEquals(0, db.count("SELECT count(*) FROM irl.communities WHERE confidence = 'demo' AND status <> 'active'", Db.p()));
        List<String> names = db.column("SELECT name FROM irl.communities WHERE confidence = 'demo'", Db.p(), String.class);
        for (String expected : List.of("Bengaluru Tech Community", "Weekend Trekkers", "Bangalore Runners", "Startup Founders", "Photography Lovers",
                "Board Game Enthusiasts", "Food Explorers", "Mumbai Sunrise Runners", "Delhi Heritage Walkers", "Hyderabad Biryani Trail")) {
            assertTrue(names.contains(expected), expected);
        }
        assertEquals(0, db.count("SELECT count(*) FROM irl.communities c WHERE confidence = 'demo' AND member_count <> "
                + "(SELECT count(*) FROM irl.community_members m WHERE m.community_id = c.id AND m.status = 'active')", Db.p()), "member counts match");
        assertEquals(0, db.count("SELECT count(*) FROM irl.communities WHERE confidence = 'demo' AND member_count = 0", Db.p()));
        assertEquals(0, db.count("SELECT count(*) FROM irl.community_members m JOIN irl.communities c ON c.id = m.community_id JOIN irl.users u ON u.id = m.user_id "
                + "WHERE c.confidence = 'demo' AND u.username NOT LIKE 'demo.%'", Db.p()), "only demo users are members");
        assertTrue(db.count("SELECT count(*) FROM irl.community_posts p JOIN irl.communities c ON c.id = p.community_id WHERE c.confidence = 'demo'", Db.p()) >= 16);
        assertEquals(1, db.count("SELECT count(*) FROM irl.communities WHERE confidence = 'demo' AND join_policy = 'approval'", Db.p()));

        long before = demoCommunities();
        long members = db.count("SELECT count(*) FROM irl.community_members", Db.p());
        long posts = db.count("SELECT count(*) FROM irl.community_posts", Db.p());
        communitySeeder.seed();
        assertEquals(before, demoCommunities(), "running twice adds nothing");
        assertEquals(members, db.count("SELECT count(*) FROM irl.community_members", Db.p()));
        assertEquals(posts, db.count("SELECT count(*) FROM irl.community_posts", Db.p()));
    }

    @Test
    void demoCommunitiesAreVisibleThroughTheApi() throws Exception {
        people(6);
        communitySeeder.seed();
        var viewer = newUser("viewer");
        var page = ok(get("/v1/communities?city=blr&q=Weekend+Trekkers", viewer)).get("items");
        assertEquals("Weekend Trekkers", page.get(0).get("name").asText());
        assertEquals("demo", page.get(0).get("confidence").asText());
        assertTrue(page.get(0).get("memberCount").asInt() >= 4);
        assertEquals("blr", page.get(0).get("citySlug").asText());
    }

    @Test
    void samplePlansCoverEveryStateAndStayConsistent() {
        people(8);
        planSeeder.seed();
        String demoPlans = "FROM irl.squad_plans p JOIN irl.users u ON u.id = p.creator_id WHERE u.username LIKE 'demo.%'";
        assertTrue(db.count("SELECT count(*) " + demoPlans, Db.p()) >= 8);
        for (String status : List.of("voting", "finalized", "completed", "cancelled")) {
            assertTrue(db.count("SELECT count(*) " + demoPlans + " AND p.status = :s", Db.p("s", status)) >= 1, status);
        }
        assertTrue(db.count("SELECT count(*) " + demoPlans + " AND p.join_policy = 'invited_only'", Db.p()) >= 1);
        assertEquals(0, db.count("SELECT count(*) " + demoPlans + " AND p.status IN ('finalized', 'completed') AND p.chosen_option_id IS NULL", Db.p()));
        assertEquals(0, db.count("SELECT count(*) " + demoPlans + " AND NOT EXISTS (SELECT 1 FROM irl.squad_plan_members m WHERE m.plan_id = p.id AND m.role = 'host')", Db.p()));
        assertEquals(0, db.count("SELECT count(*) " + demoPlans + " AND (SELECT count(*) FROM irl.squad_plan_members m WHERE m.plan_id = p.id AND m.status = 'joined') > p.max_members", Db.p()));
        assertEquals(0, db.count("SELECT count(*) " + demoPlans + " AND (SELECT count(*) FROM irl.squad_plan_options o WHERE o.plan_id = p.id) = 0", Db.p()));
        long before = db.count("SELECT count(*) " + demoPlans, Db.p());
        planSeeder.seed();
        assertEquals(before, db.count("SELECT count(*) " + demoPlans, Db.p()), "running twice adds nothing");
    }

    @Test
    void sampleSocialGraphFollowsBetweenDemoUsersAndAddsNotifications() {
        people(6);
        socialSeeder.seed();
        UUID demoUser = db.column("SELECT id FROM irl.users WHERE username LIKE 'demo.%' ORDER BY username LIMIT 1", Db.p(), UUID.class).get(0);
        assertTrue(db.count("SELECT count(*) FROM irl.follows f JOIN irl.users a ON a.id = f.follower_id JOIN irl.users b ON b.id = f.followee_id "
                + "WHERE a.username LIKE 'demo.%' AND b.username LIKE 'demo.%'", Db.p()) >= 12);
        assertEquals(0, db.count("SELECT count(*) FROM irl.follows f JOIN irl.users a ON a.id = f.follower_id JOIN irl.users b ON b.id = f.followee_id "
                + "WHERE a.username LIKE 'demo.%' AND b.username NOT LIKE 'demo.%'", Db.p()), "demo users only follow each other");
        assertTrue(db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'follow'", Db.p("u", demoUser)) >= 1);
        long follows = db.count("SELECT count(*) FROM irl.follows", Db.p());
        long notes = db.count("SELECT count(*) FROM irl.notifications", Db.p());
        socialSeeder.seed();
        assertEquals(follows, db.count("SELECT count(*) FROM irl.follows", Db.p()), "running twice adds nothing");
        assertEquals(notes, db.count("SELECT count(*) FROM irl.notifications", Db.p()));
    }

    @Test
    void withoutDemoUsersTheGraphAndPlansAreSkippedAndCommunitiesHaveNoMembers() {
        TransactionTemplate tx = new TransactionTemplate(transactions);
        tx.executeWithoutResult(status -> {
            db.update("UPDATE irl.users SET status = 'suspended' WHERE username LIKE 'demo.%'", Db.p());
            long plans = db.count("SELECT count(*) FROM irl.squad_plans", Db.p());
            long follows = db.count("SELECT count(*) FROM irl.follows", Db.p());
            long members = db.count("SELECT count(*) FROM irl.community_members", Db.p());
            communitySeeder.seed();
            planSeeder.seed();
            socialSeeder.seed();
            assertEquals(plans, db.count("SELECT count(*) FROM irl.squad_plans", Db.p()));
            assertEquals(follows, db.count("SELECT count(*) FROM irl.follows", Db.p()));
            assertEquals(members, db.count("SELECT count(*) FROM irl.community_members", Db.p()));
            assertTrue(demoCommunities() >= 16);
            status.setRollbackOnly();
        });
    }
}
