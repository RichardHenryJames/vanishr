package app.irlaround.api.events;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.venues.DemoCovers;
import app.irlaround.api.venues.DemoVenueSeeder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * About 150 demo events over the next 30 days across all 12 categories and all eight metros: today, tomorrow, the coming weekend, free and
 * paid, plus cancelled and completed examples. All carry confidence 'demo' (shown as "Sample"). A rerun adds nothing; events that have ended
 * are moved forward by whole weeks so a long-lived development database keeps a full feed.
 */
@Component
public class DemoEventSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(DemoEventSeeder.class);
    private static final String SOURCE_NAME = "IRL Around demo data";

    private static final Map<String, Integer> PER_CITY = Map.of("blr", 30, "bom", 26, "del", 24, "hyd", 14, "pnq", 14, "maa", 14, "ccu", 14, "amd", 14);

    private static final Map<String, List<String>> TITLES = Map.ofEntries(
            Map.entry("music-concerts", List.of("Indie Evenings Live", "Acoustic Sundowner", "Jazz in the Courtyard", "Folk and Fusion Night", "Open Air Classical Sandhya")),
            Map.entry("nightlife", List.of("Retro Night", "Rooftop Sundowners", "Silent Disco", "Vinyl Friday", "Quiz and Pints Night")),
            Map.entry("food-cafes", List.of("Sunday Brunch Pop-up", "Street Food Crawl", "Filter Coffee Cupping", "Dessert Festival", "Biryani Showdown")),
            Map.entry("comedy", List.of("Stand-up Open Mic", "Improv Jam", "Comedy Night: New Faces", "Roast Battle", "Hindi Stand-up Special")),
            Map.entry("sports-fitness", List.of("Sunrise 5K Run", "Weekend Cycling Ride", "Beginner Badminton Social", "Turf Football Night", "Sunrise Yoga in the Park")),
            Map.entry("tech-startups", List.of("Founders Meetup", "AI Builders Night", "Open Source Sprint", "Product Design Talks", "Startup Demo Day")),
            Map.entry("art-culture", List.of("Gallery Walk", "Photography Walk", "Pottery Showcase", "Theatre: A Sample Play", "Heritage Evening")),
            Map.entry("travel-outdoors", List.of("Sunrise Trek", "Birdwatching Morning", "Fort Walk Day Trip", "Lake Cleanup and Picnic", "Camping Weekend Info Session")),
            Map.entry("workshops", List.of("Pottery Workshop", "Watercolour Basics", "Sourdough Masterclass", "Calligraphy Workshop", "Candle Making")),
            Map.entry("networking", List.of("Board Game Evening", "Book Club Meetup", "Language Exchange Cafe", "Coffee and Conversations", "Neighbourhood Mixer")),
            Map.entry("college-events", List.of("Campus Hackathon", "Inter-college Quiz", "Cultural Fest Preview", "Debate Night", "Alumni Mixer")),
            Map.entry("free-activities", List.of("Community Cleanup Drive", "Open-air Film Screening", "Free Zumba in the Park", "Heritage Walk", "Weekend Craft Market")));

    /** Hindi-first titles (category id, title) for the Hindi-speaking metros. */
    private static final List<String[]> HINDI = List.of(
            new String[]{"art-culture", "शाम की कविता महफ़िल"}, new String[]{"sports-fitness", "रविवार का योग सत्र"}, new String[]{"comedy", "हँसी की महफ़िल: हिंदी स्टैंड-अप"},
            new String[]{"networking", "किताबों की अदला-बदली"}, new String[]{"networking", "चाय पर चर्चा"}, new String[]{"travel-outdoors", "सुबह की सैर"},
            new String[]{"music-concerts", "लोक संगीत की शाम"}, new String[]{"food-cafes", "मिठाई मेला"});

    private record Venue(UUID id, String name, String type, String category, String address) { }

    private final Db db;
    private final Clock clock;
    private final DemoCovers covers;
    private final DemoVenueSeeder venueSeeder;
    private final TransactionTemplate tx;

    public DemoEventSeeder(Db db, Clock clock, DemoCovers covers, DemoVenueSeeder venueSeeder, PlatformTransactionManager txManager) {
        this.db = db;
        this.clock = clock;
        this.covers = covers;
        this.venueSeeder = venueSeeder;
        this.tx = new TransactionTemplate(txManager);
    }

    @Override
    public int order() {
        return 30;
    }

    @Override
    public void seed() {
        UUID host = venueSeeder.ensureHost();
        UUID source = db.one("INSERT INTO irl.event_sources (kind, name, permission_status, enabled, license_note) VALUES ('demo', :n, 'permitted', true, 'Invented sample content for development.') "
                + "ON CONFLICT (kind, name) DO UPDATE SET enabled = true RETURNING id", Db.p("n", SOURCE_NAME), (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
        refreshEnded();
        Map<String, String> colors = new HashMap<>();
        db.list("SELECT id, color FROM irl.categories", Db.p(), (rs, i) -> new String[]{rs.getString("id"), rs.getString("color")}).forEach(c -> colors.put(c[0], c[1]));
        List<String> categories = db.column("SELECT id FROM irl.categories ORDER BY sort_order", Db.p(), String.class);
        int added = 0;
        for (var entry : PER_CITY.entrySet()) added += seedCity(entry.getKey(), entry.getValue(), host, source, categories, colors);
        log.info("Demo events added: {}", added);
    }

    /** Demo events that have ended move forward in whole weeks (same weekday and time) and become published again. */
    private void refreshEnded() {
        tx.executeWithoutResult(status -> db.update("UPDATE irl.events e SET starts_at = e.starts_at + make_interval(days => 7 * ceil(extract(epoch FROM (now() - e.starts_at)) / 604800.0)::int), "
                + "ends_at = e.ends_at + make_interval(days => 7 * ceil(extract(epoch FROM (now() - e.starts_at)) / 604800.0)::int), status = 'published', updated_at = now() "
                + "FROM irl.event_sources s WHERE s.id = e.source_id AND s.kind = 'demo' AND e.external_id NOT LIKE 'demo:%:past:%' AND e.external_id NOT LIKE 'demo:%:cancelled:%' "
                + "AND e.status IN ('published', 'completed') AND e.starts_at < now() AND e.ends_at IS NOT NULL", Db.p()));
    }

    private int seedCity(String slug, int total, UUID host, UUID source, List<String> categories, Map<String, String> colors) {
        var city = db.one("SELECT id, timezone, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM irl.cities WHERE slug = :s", Db.p("s", slug),
                (rs, i) -> new Object[]{Db.uuid(rs, "id"), rs.getString("timezone")}).orElse(null);
        if (city == null) return 0;
        UUID cityId = (UUID) city[0];
        ZoneId zone = ZoneId.of((String) city[1]);
        List<Venue> venues = db.list("SELECT v.id, v.name, v.venue_type, v.category_ids[1] AS category, v.address FROM irl.venues v WHERE v.city_id = :c AND v.source = 'demo' AND v.status = 'active' ORDER BY v.slug",
                Db.p("c", cityId), (rs, i) -> new Venue(Db.uuid(rs, "id"), rs.getString("name"), rs.getString("venue_type"), rs.getString("category"), rs.getString("address")));
        record Organizer(UUID id, String category) { }
        List<Organizer> organizers = db.list("SELECT o.id, o.name FROM irl.organizers o WHERE o.slug LIKE 'demo-%' AND o.city_id = :c ORDER BY o.slug",
                Db.p("c", cityId), (rs, i) -> new Organizer(Db.uuid(rs, "id"), DemoVenueSeeder.organizerCategory(rs.getString("name"))));
        if (venues.isEmpty()) return 0;
        Random random = new Random(slug.hashCode() * 31L + 7);
        Instant now = clock.instant();
        ZonedDateTime local = now.atZone(zone);
        int added = 0;
        for (int n = 0; n < total; n++) {
            String kind = n < 2 && total >= 24 ? "cancelled" : n < 4 && total >= 24 ? "past" : "live";
            if (n >= 4 && n < 6 && total < 24) kind = "past";
            String externalId = "demo:" + slug + ":" + (kind.equals("live") ? "" : kind + ":") + n;
            String category = categories.get((n + Math.abs(slug.hashCode())) % categories.size());
            String title;
            boolean hindi = !slug.equals("blr") && !slug.equals("hyd") && !slug.equals("maa") && n % 7 == 3;
            Venue venue = pickVenue(venues, category, random);
            if (hindi) {
                String[] h = HINDI.get((n / 7) % HINDI.size());
                category = h[0];
                title = h[1];
                venue = pickVenue(venues, category, random);
            } else {
                List<String> options = TITLES.get(category);
                title = options.get((n / categories.size() + n) % options.size()) + " · " + venue.address().split(",")[0];
            }
            ZonedDateTime start = startFor(kind, n, category, local, random);
            if (start == null) continue;
            boolean free = random.nextInt(100) < 40 || category.equals("free-activities");
            BigDecimal min = free ? null : BigDecimal.valueOf(100L * (1 + random.nextInt(25)) - 1);
            BigDecimal max = free || random.nextInt(3) != 0 ? null : min.add(BigDecimal.valueOf(500L * (1 + random.nextInt(4))));
            String eventCategory = category;
            List<Organizer> fitting = organizers.stream().filter(o -> eventCategory.equals(o.category())).toList();
            UUID organizer = fitting.isEmpty() || random.nextInt(4) == 0 ? null : fitting.get(random.nextInt(fitting.size())).id();
            UUID cover = covers.coverFor(category, colors.getOrDefault(category, "#6B7280"), host, n);
            boolean recent = random.nextInt(100) < 35;
            int shares = random.nextInt(20);
            String status = kind.equals("cancelled") ? "cancelled" : kind.equals("past") ? "completed" : "published";
            String description = hindi
                    ? "यह सिर्फ़ नमूने की जानकारी है, ताकि दिखे कि IRL Around कैसा दिखता है। असली इवेंट नहीं है।"
                    : "This is sample content to show how IRL Around looks and works. It is not a real event.";
            final String finalTitle = title, finalCategory = category;
            final Venue finalVenue = venue;
            final ZonedDateTime finalStart = start;
            final UUID finalOrganizer = organizer;
            boolean inserted = Boolean.TRUE.equals(tx.execute(st -> insert(source, host, cityId, externalId, finalTitle, description, finalCategory, finalVenue, finalOrganizer, finalStart,
                    zone, free, min, max, cover, status, recent, shares, random)));
            if (inserted) added++;
        }
        // Demo people go to events in their own city only, so reminders and friends stay local.
        List<UUID> people = db.column("SELECT u.id FROM irl.users u WHERE u.username LIKE 'demo.%' AND u.username <> :host AND u.status = 'active' "
                        + "AND (u.city_id = :c OR u.city_id IS NULL) ORDER BY u.username LIMIT 40",
                Db.p("host", DemoVenueSeeder.HOST_USERNAME, "c", cityId), UUID.class);
        if (!people.isEmpty()) activity(cityId, people, random);
        return added;
    }

    private static Venue pickVenue(List<Venue> venues, String category, Random random) {
        List<Venue> fitting = venues.stream().filter(v -> category.equals(v.category())).toList();
        List<Venue> pool = fitting.isEmpty() ? venues : fitting;
        return pool.get(random.nextInt(pool.size()));
    }

    /** Local start time that suits the category, so samples never show a jazz night at seven in the morning. */
    private static LocalTime timeFor(String category, Random random) {
        int[] hours = switch (category) {
            case "music-concerts", "nightlife", "comedy" -> new int[]{18, 21};
            case "sports-fitness", "travel-outdoors" -> new int[]{6, 8};
            default -> new int[]{10, 18};
        };
        return LocalTime.of(hours[0] + random.nextInt(hours[1] - hours[0] + 1), random.nextBoolean() ? 0 : 30);
    }

    /** Today (later than now), tomorrow, the coming weekend and the rest of the next 30 days; past examples 1 to 10 days ago. */
    private static ZonedDateTime startFor(String kind, int n, String category, ZonedDateTime local, Random random) {
        LocalTime time = timeFor(category, random);
        if (kind.equals("past")) return local.toLocalDate().minusDays(1 + random.nextInt(10)).atTime(time).atZone(local.getZone());
        int bucket = n % 10;
        LocalDate day;
        if (bucket == 0 || bucket == 1) {
            ZonedDateTime soon = local.plusHours(1 + random.nextInt(4)).withMinute(0).withSecond(0).withNano(0);
            if (!soon.toLocalDate().equals(local.toLocalDate())) return local.toLocalDate().plusDays(1).atTime(time).atZone(local.getZone());
            return soon;
        } else if (bucket == 2 || bucket == 3) {
            day = local.toLocalDate().plusDays(1);
        } else if (bucket <= 5) {
            int toFriday = (java.time.DayOfWeek.FRIDAY.getValue() - local.getDayOfWeek().getValue() + 7) % 7;
            day = local.toLocalDate().plusDays(toFriday + random.nextInt(3));
            if (!day.isAfter(local.toLocalDate())) day = day.plusDays(7);
            if (day.getDayOfWeek() == java.time.DayOfWeek.FRIDAY && time.isBefore(LocalTime.of(17, 0))) time = time.withHour(17 + random.nextInt(4));
        } else {
            day = local.toLocalDate().plusDays(3 + random.nextInt(27));
        }
        return day.atTime(time).atZone(local.getZone());
    }

    private boolean insert(UUID source, UUID host, UUID cityId, String externalId, String title, String description, String category, Venue venue, UUID organizer, ZonedDateTime start,
                           ZoneId zone, boolean free, BigDecimal min, BigDecimal max, UUID cover, String status, boolean recent, int shares, Random random) {
        if (db.exists("SELECT 1 FROM irl.events WHERE source_id = :s AND external_id = :x", Db.p("s", source, "x", externalId))) return false;
        UUID id = UUID.randomUUID();
        Instant startsAt = start.toInstant();
        Instant endsAt = startsAt.plus(Duration.ofMinutes(90 + 30L * random.nextInt(6)));
        String key = EventKeys.dedupeKey(title, startsAt, zone, venue.id(), null, null);
        var p = Db.p("id", id, "city", cityId, "slug", EventKeys.uniqueSlug(db, cityId, title), "title", title, "description", description, "category", category, "venue", venue.id(),
                "organizer", organizer, "host", host, "locationName", venue.name(), "address", venue.address(), "tz", zone.getId(), "min", min, "max", max, "free", free, "cover", cover,
                "status", status, "source", source, "ext", externalId, "key", key, "shares", shares,
                "reason", status.equals("cancelled") ? "Sample event cancelled to show how cancellations look." : null,
                "published", java.time.OffsetDateTime.ofInstant(Instant.now().minus(Duration.ofHours(recent ? 6L + random.nextInt(48) : 24L * (4 + random.nextInt(20)))), java.time.ZoneOffset.UTC));
        Db.add(p, "startsAt", startsAt);
        Db.add(p, "endsAt", endsAt);
        db.update("INSERT INTO irl.events (id, city_id, slug, title, description, primary_category_id, venue_id, organizer_id, created_by, location, location_name, address, starts_at, ends_at, "
                + "timezone, price_min, price_max, currency, is_free, cover_media_id, visibility, confidence, status, cancelled_reason, source_id, external_id, last_verified_at, dedupe_key, "
                + "interested_count, going_count, save_count, share_count, published_at) SELECT :id, :city, :slug, :title, :description, :category, v.id, :organizer, :host, v.location, :locationName, "
                + ":address, :startsAt, :endsAt, :tz, :min, :max, (SELECT c.currency FROM irl.cities c WHERE c.id = :city), :free, :cover, 'public', 'demo', :status, :reason, :source, :ext, now(), :key, 0, 0, 0, :shares, :published "
                + "FROM irl.venues v WHERE v.id = :venue", p);
        if (free && !category.equals("free-activities") && random.nextInt(3) == 0)
            db.update("INSERT INTO irl.event_categories (event_id, category_id) VALUES (:e, 'free-activities') ON CONFLICT DO NOTHING", Db.p("e", id));
        return true;
    }

    /**
     * Real attendance and save rows by the demo people (when core created any) on upcoming events, so friends, trending and "who is going"
     * have something to show. Counters come only from these rows.
     */
    private void activity(UUID cityId, List<UUID> people, Random random) {
        List<UUID> events = db.column("SELECT e.id FROM irl.events e JOIN irl.event_sources s ON s.id = e.source_id AND s.kind = 'demo' WHERE e.city_id = :c AND e.status = 'published' "
                + "AND e.starts_at > now() AND NOT EXISTS (SELECT 1 FROM irl.event_attendees a WHERE a.event_id = e.id) ORDER BY e.starts_at", Db.p("c", cityId), UUID.class);
        for (UUID event : events) {
            tx.executeWithoutResult(status -> {
                for (UUID person : people) {
                    int roll = random.nextInt(100);
                    if (roll < 22) db.update("INSERT INTO irl.event_attendees (event_id, user_id, status, created_at, updated_at) VALUES (:e, :u, :s, now() - make_interval(hours => :h), now() - make_interval(hours => :h)) ON CONFLICT DO NOTHING",
                            Db.p("e", event, "u", person, "s", roll < 12 ? "going" : "interested", "h", random.nextInt(60)));
                    else if (roll < 34) db.update("INSERT INTO irl.event_saves (event_id, user_id, created_at) VALUES (:e, :u, now() - make_interval(hours => :h)) ON CONFLICT DO NOTHING",
                            Db.p("e", event, "u", person, "h", random.nextInt(60)));
                }
                db.update("UPDATE irl.events e SET going_count = (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'going'), "
                        + "interested_count = (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'interested'), "
                        + "save_count = (SELECT count(*) FROM irl.event_saves s WHERE s.event_id = e.id) WHERE e.id = :e", Db.p("e", event));
            });
        }
    }

}
