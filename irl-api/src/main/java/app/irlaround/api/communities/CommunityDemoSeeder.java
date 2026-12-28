package app.irlaround.api.communities;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sample communities in the eight metros (confidence 'demo'), with members and posts taken from the demo users (usernames
 * "demo.*"; none are added when there are no demo users). Safe to run repeatedly.
 */
@Component
public class CommunityDemoSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(CommunityDemoSeeder.class);

    record Sample(String city, String slug, String name, String category, String description, String policy) { }

    static final List<Sample> SAMPLES = List.of(
            new Sample("blr", "bengaluru-tech-community", "Bengaluru Tech Community", "tech-startups", "Builders, designers and curious people meeting up for talks, demo nights and weekend hacks across Bengaluru.", "open"),
            new Sample("blr", "weekend-trekkers", "Weekend Trekkers", "travel-outdoors", "Early-morning treks around Bengaluru: Nandi Hills, Savandurga, Skandagiri. All paces welcome.", "open"),
            new Sample("blr", "bangalore-runners", "Bangalore Runners", "sports-fitness", "Group runs from Cubbon Park to Lalbagh, with pacers for 5K, 10K and half-marathon training.", "open"),
            new Sample("blr", "startup-founders", "Startup Founders", "networking", "Founders swapping notes on hiring, fundraising and the first hundred customers. Members are approved by the hosts.", "approval"),
            new Sample("blr", "photography-lovers", "Photography Lovers", "art-culture", "Photo walks, critique evenings and gear swaps for hobbyists and professionals.", "open"),
            new Sample("blr", "board-game-enthusiasts", "Board Game Enthusiasts", "free-activities", "Weekly board game nights: Catan to Codenames, beginners taught on the spot.", "open"),
            new Sample("blr", "food-explorers", "Food Explorers", "food-cafes", "Finding the best dosa, biryani and filter coffee in town, one lane at a time.", "open"),
            new Sample("bom", "mumbai-sunrise-runners", "Mumbai Sunrise Runners", "sports-fitness", "Sea-link and Marine Drive runs before the city wakes up.", "open"),
            new Sample("bom", "mumbai-indie-music-circle", "Mumbai Indie Music Circle", "music-concerts", "Gig recommendations, open mics and jam sessions from Bandra to Andheri.", "open"),
            new Sample("del", "delhi-heritage-walkers", "Delhi Heritage Walkers", "art-culture", "Guided and self-guided walks through Mehrauli, Shahjahanabad and the Lutyens' Delhi bungalows.", "open"),
            new Sample("del", "delhi-stand-up-fans", "Delhi Stand-up Comedy Fans", "comedy", "Open mics, shows and the best comedy nights in Delhi NCR.", "open"),
            new Sample("hyd", "hyderabad-biryani-trail", "Hyderabad Biryani Trail", "food-cafes", "A running debate on the best biryani, haleem and Irani chai in Hyderabad.", "open"),
            new Sample("pnq", "pune-cycling-club", "Pune Cycling Club", "sports-fitness", "Weekend rides around Pune: Sinhagad, Mulshi and the river trail.", "open"),
            new Sample("maa", "chennai-filter-coffee-club", "Chennai Filter Coffee Club", "food-cafes", "Coffee tastings and tiffin trails across Chennai, from Mylapore to Besant Nagar.", "open"),
            new Sample("ccu", "kolkata-adda-and-books", "Kolkata Adda & Books", "art-culture", "Book swaps, College Street browsing and long evening addas.", "open"),
            new Sample("amd", "ahmedabad-street-food-walks", "Ahmedabad Street Food Walks", "food-cafes", "Manek Chowk after dark, old-city pols and the best fafda-jalebi.", "open"));

    static final List<String> POSTS = List.of(
            "Welcome everyone! Introduce yourself and tell us what you would like to do together.",
            "Planning something for this weekend. Reply here if you are in and we will pick a time.",
            "New here? Say hello and tell us your favourite spot in the city.");

    private final Db db;

    public CommunityDemoSeeder(Db db) {
        this.db = db;
    }

    @Override
    public int order() {
        return 40;
    }

    @Override
    @Transactional
    public void seed() {
        List<UUID> people = db.column("SELECT id FROM irl.users WHERE username LIKE 'demo.%' AND status = 'active' ORDER BY username LIMIT 200", Db.p(), UUID.class);
        int created = 0;
        for (int i = 0; i < SAMPLES.size(); i++) {
            Sample s = SAMPLES.get(i);
            UUID owner = people.isEmpty() ? null : people.get(i % people.size());
            UUID id = UUID.randomUUID();
            int inserted = db.update("INSERT INTO irl.communities (id, city_id, slug, name, description, category_id, visibility, join_policy, owner_id, status, confidence) "
                            + "SELECT :id, c.id, :slug, :name, :description, :category, 'public', :policy, :owner, 'active', 'demo' FROM irl.cities c WHERE c.slug = :city "
                            + "ON CONFLICT (city_id, slug) DO NOTHING",
                    Db.p("id", id, "slug", s.slug(), "name", s.name(), "description", s.description(), "category", s.category(), "policy", s.policy(), "owner", owner, "city", s.city()));
            if (inserted > 0) created++;
            UUID community = db.one("SELECT c.id FROM irl.communities c JOIN irl.cities ci ON ci.id = c.city_id WHERE ci.slug = :city AND c.slug = :slug",
                    Db.p("city", s.city(), "slug", s.slug()), (rs, k) -> Db.uuid(rs, "id")).orElse(null);
            if (community == null || people.isEmpty()) continue;
            int members = Math.min(people.size(), 4 + (i % 6));
            for (int m = 0; m < members; m++) {
                UUID person = people.get((i + m) % people.size());
                db.update("INSERT INTO irl.community_members (community_id, user_id, role, status) VALUES (:c, :u, :r, 'active') ON CONFLICT DO NOTHING",
                        Db.p("c", community, "u", person, "r", person.equals(owner) ? "owner" : m == 1 ? "moderator" : "member"));
            }
            db.update("UPDATE irl.communities SET member_count = (SELECT count(*) FROM irl.community_members WHERE community_id = :c AND status = 'active') WHERE id = :c", Db.p("c", community));
            if (db.count("SELECT count(*) FROM irl.community_posts WHERE community_id = :c", Db.p("c", community)) == 0) {
                for (int p = 0; p < POSTS.size() - (i % 2); p++) {
                    db.update("INSERT INTO irl.community_posts (community_id, author_id, body, pinned, created_at) VALUES (:c, :a, :b, :pin, now() - make_interval(hours => :ago))",
                            Db.p("c", community, "a", people.get((i + p) % people.size()), "b", POSTS.get(p), "pin", p == 0, "ago", (POSTS.size() - p) * 5));
                }
            }
        }
        log.info("Demo communities ready ({} new, {} people available)", created, people.size());
    }
}
