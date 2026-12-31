package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/** The anonymous home feed is cached on the server and dropped after writes to public content. */
@TestPropertySource(properties = "irl.home-cache-seconds=60")
class HomeFeedCacheApiTest extends DiscoveryTestSupport {
    @Test
    void anonymousFeedsAreCachedUntilContentIsWritten() throws Exception {
        City city = newCity("hcache");
        String path = "/v1/cities/" + city.slug() + "/home?variant=1";
        Result first = get(path, null);
        assertEquals(200, first.status(), first.body());
        UUID added = event(city).save(); // straight into the database: nothing tells the cache
        assertEquals(first.body(), get(path, null).body(), "served from the cache");
        assertNotEquals(first.body(), get(path, newUser("member")).body(), "signed-in feeds are never cached");
        assertEquals(200, patch("/v1/admin/cities/" + city.id(), newUser("boss", "admin"), map("radiusKm", 30)).status());
        assertTrue(get(path, null).body().contains(added.toString()), "an admin write drops the cache");
    }
}
