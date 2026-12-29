package app.irlaround.api.venues;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.spi.Spi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Demo organizers and fictional venues in all eight live metros (richest in Bengaluru, Mumbai and Delhi NCR). Everything is invented: no real
 * business is named, venues carry source 'demo' and confidence 'demo' (shown as "Sample"), organizers have slugs starting with "demo-" and
 * say so in their description. Runs only with irl.demo-data.enabled=true; safe to run again.
 */
@Component
public class DemoVenueSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(DemoVenueSeeder.class);
    public static final String HOST_USERNAME = "demo.hosts";

    /** City slug, number of venues, localities (real neighbourhood names used only for addresses). */
    record Plan(String city, int venues, List<String> localities) { }

    static final List<Plan> PLANS = List.of(
            new Plan("blr", 12, List.of("Indiranagar", "Koramangala", "HSR Layout", "Jayanagar", "Whitefield", "Malleshwaram", "Basavanagudi", "Hebbal")),
            new Plan("bom", 12, List.of("Bandra", "Andheri", "Lower Parel", "Colaba", "Powai", "Juhu", "Thane")),
            new Plan("del", 12, List.of("Hauz Khas", "Connaught Place", "Saket", "Gurugram Sector 29", "Noida Sector 18", "Lajpat Nagar", "Dwarka")),
            new Plan("hyd", 6, List.of("Jubilee Hills", "Banjara Hills", "Gachibowli", "Madhapur", "Secunderabad")),
            new Plan("pnq", 6, List.of("Koregaon Park", "Kothrud", "Baner", "Viman Nagar", "Aundh")),
            new Plan("maa", 6, List.of("T. Nagar", "Adyar", "Besant Nagar", "Anna Nagar", "Mylapore")),
            new Plan("ccu", 6, List.of("Park Street", "Salt Lake", "Ballygunge", "Gariahat", "New Town")),
            new Plan("amd", 6, List.of("Navrangpura", "CG Road", "Satellite", "Vastrapur", "Maninagar")));

    /** Venue name, venue type id and the event categories that fit it. */
    record Spec(String name, String type, String category) { }

    static final List<Spec> SPECS = List.of(
            new Spec("Monsoon Beans Cafe", "cafe", "food-cafes"), new Spec("The Neem Tree Courtyard", "restaurant", "food-cafes"),
            new Spec("Copper Kettle Taproom", "pub", "nightlife"), new Spec("Tin Roof Social", "bar", "nightlife"),
            new Spec("Lantern Screen House", "cinema", "art-culture"), new Spec("Greenroom Playhouse", "theatre", "comedy"),
            new Spec("Pixel and Paint Gallery", "art_gallery", "art-culture"), new Spec("Common Desk Studio", "coworking", "tech-startups"),
            new Spec("Turf and Co Arena", "sports_venue", "sports-fitness"), new Spec("Clayworks Studio", "activity_centre", "workshops"),
            new Spec("Paper Boat Books", "bookstore", "networking"), new Spec("Weekend Haat Courtyard", "market", "free-activities"),
            new Spec("Banyan Lawns (sample park)", "park", "travel-outdoors"), new Spec("Saffron Terrace Live", "bar", "music-concerts"));

    static final List<String[]> ORGANIZERS = List.of(
            new String[]{"blr", "Lantern Lane Comedy Club", "comedy"}, new String[]{"blr", "Greenbelt Trail Collective", "travel-outdoors"},
            new String[]{"blr", "Sunday Sketchbook Society", "art-culture"}, new String[]{"blr", "Neighbourhood Quiz League", "networking"},
            new String[]{"bom", "Harbour Lights Music Co", "music-concerts"}, new String[]{"bom", "Seafront Walkers Circle", "sports-fitness"},
            new String[]{"bom", "Monsoon Maker Space", "workshops"}, new String[]{"del", "Yamuna Bank Stories", "art-culture"},
            new String[]{"del", "Chai and Chapters Book Club", "networking"}, new String[]{"del", "Capital Beats Collective", "music-concerts"},
            new String[]{"hyd", "Pearl Street Tech Circle", "tech-startups"}, new String[]{"hyd", "Dum and Dastaan Food Trail", "food-cafes"},
            new String[]{"pnq", "Sahyadri Weekend Trekkers", "travel-outdoors"}, new String[]{"pnq", "Hill View Open Mic Nights", "comedy"},
            new String[]{"maa", "Marina Morning Runners", "sports-fitness"}, new String[]{"maa", "Kolam and Clay Craft Studio", "workshops"},
            new String[]{"ccu", "Adda Nights Collective", "nightlife"}, new String[]{"ccu", "Old Town Heritage Walkers", "free-activities"},
            new String[]{"amd", "Riverfront Cycle Club", "sports-fitness"}, new String[]{"amd", "Old City Food Explorers", "food-cafes"});

    /** The event category a sample organiser runs, or null for any other organiser. */
    public static String organizerCategory(String name) {
        return ORGANIZERS.stream().filter(o -> o[1].equals(name)).map(o -> o[2]).findFirst().orElse(null);
    }

    private final Db db;
    private final DemoCovers covers;
    private final TransactionTemplate tx;

    public DemoVenueSeeder(Db db, DemoCovers covers, PlatformTransactionManager txManager) {
        this.db = db;
        this.covers = covers;
        this.tx = new TransactionTemplate(txManager);
    }

    @Override
    public int order() {
        return 20;
    }

    @Override
    public void seed() {
        UUID host = ensureHost();
        int organizers = 0, venues = 0;
        for (String[] o : ORGANIZERS) if (organizer(host, o[0], o[1])) organizers++;
        for (Plan plan : PLANS) venues += venues(host, plan);
        log.info("Demo organizers added: {}, demo venues added: {}", organizers, venues);
    }

    /** The user that owns every demo organizer. Private profile, so it never shows up in people search. */
    public UUID ensureHost() {
        return tx.execute(status -> {
            var existing = db.one("SELECT id FROM irl.users WHERE username = :u", Db.p("u", HOST_USERNAME), (rs, i) -> Db.uuid(rs, "id"));
            if (existing.isPresent()) return existing.get();
            UUID id = UUID.randomUUID();
            db.update("INSERT INTO irl.users (id, email, email_verified_at, username, display_name, referral_code, adult_confirmed_at, onboarding_done_at, city_id) "
                            + "VALUES (:id, 'hosts@demo.irlaround.invalid', now(), :u, 'Demo Hosts', :code, now(), now(), (SELECT id FROM irl.cities WHERE slug = 'blr'))",
                    Db.p("id", id, "u", HOST_USERNAME, "code", Text.code(8)));
            db.update("INSERT INTO irl.user_profiles (user_id, visibility, activity_visibility, going_visibility) VALUES (:id, 'private', 'private', 'private') ON CONFLICT DO NOTHING", Db.p("id", id));
            return id;
        });
    }

    private boolean organizer(UUID host, String city, String name) {
        String slug = "demo-" + VenueService.slugBase(name);
        return tx.execute(status -> {
            if (db.exists("SELECT 1 FROM irl.organizers WHERE slug = :s", Db.p("s", slug))) return false;
            UUID id = UUID.randomUUID();
            boolean verified = Math.floorMod(name.hashCode(), 2) == 0;
            db.update("INSERT INTO irl.organizers (id, owner_id, city_id, slug, name, description, verification_status, verified_at) VALUES (:id, :owner, (SELECT id FROM irl.cities WHERE slug = :city), "
                            + ":slug, :name, 'Sample organiser created for demos. Not a real business or group.', :status, CASE WHEN :verified THEN now() ELSE NULL END)",
                    Db.p("id", id, "owner", host, "city", city, "slug", slug, "name", name, "status", verified ? "verified" : "none", "verified", verified));
            db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'owner') ON CONFLICT DO NOTHING", Db.p("o", id, "u", host));
            return true;
        });
    }

    private int venues(UUID host, Plan plan) {
        UUID city = db.one("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", plan.city()), (rs, i) -> Db.uuid(rs, "id")).orElse(null);
        if (city == null) return 0;
        double[] center = db.one("SELECT ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM irl.cities WHERE id = :c", Db.p("c", city),
                (rs, i) -> new double[]{rs.getDouble("lat"), rs.getDouble("lng")}).orElseThrow();
        Random random = new Random(plan.city().hashCode());
        List<Object[]> categoryColor = new ArrayList<>(db.list("SELECT id, color FROM irl.categories", Db.p(), (rs, i) -> new Object[]{rs.getString("id"), rs.getString("color")}));
        Map<String, String> colors = new java.util.HashMap<>();
        categoryColor.forEach(c -> colors.put((String) c[0], (String) c[1]));
        int added = 0;
        for (int i = 0; i < plan.venues(); i++) {
            Spec spec = SPECS.get((i + Math.abs(plan.city().hashCode())) % SPECS.size());
            String locality = plan.localities().get(i % plan.localities().size());
            String name = spec.name();
            String slug = "demo-" + VenueService.slugBase(name);
            double lat = center[0] + (random.nextDouble() - 0.5) * 0.09;
            double lng = center[1] + (random.nextDouble() - 0.5) * 0.09 / Math.max(0.3, Math.cos(Math.toRadians(center[0])));
            float popularity = 0.25f + random.nextFloat() * 0.65f;
            UUID cover = covers.coverFor(spec.category(), colors.getOrDefault(spec.category(), "#6B7280"), host, i);
            boolean inserted = Boolean.TRUE.equals(tx.execute(status -> insertVenue(city, slug, name, spec, locality, lat, lng, popularity, cover, host)));
            if (inserted) added++;
        }
        return added;
    }

    private boolean insertVenue(UUID city, String slug, String name, Spec spec, String locality, double lat, double lng, float popularity, UUID cover, UUID host) {
        if (db.exists("SELECT 1 FROM irl.venues WHERE city_id = :c AND slug = :s", Db.p("c", city, "s", slug))) return false;
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, description, address, locality, location, category_ids, kind, cover_media_id, status, confidence, venue_type, source, popularity, created_by) "
                        + "VALUES (:id, :city, :slug, :name, 'Sample venue created for demos. Not a real business.', :locality || ', ' || (SELECT c.name FROM irl.cities c WHERE c.id = :city), "
                        + ":locality, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, cast(:cats AS text[]), 'venue', :cover, 'active', 'demo', :type, 'demo', :popularity, :host)",
                Db.p("id", id, "city", city, "slug", slug, "name", name, "locality", locality, "lat", lat, "lng", lng,
                        "cats", "{\"" + spec.category() + "\"}", "cover", cover, "type", spec.type(), "popularity", popularity, "host", host));
        // link a demo organizer of the same city and category when there is one
        db.update("INSERT INTO irl.venue_organizers (venue_id, organizer_id, role) SELECT :v, o.id, 'manager' FROM irl.organizers o WHERE o.slug LIKE 'demo-%' AND o.city_id = :c "
                + "ORDER BY o.slug LIMIT 1 OFFSET :k ON CONFLICT DO NOTHING", Db.p("v", id, "c", city, "k", Math.floorMod(name.hashCode(), 2)));
        return true;
    }
}
