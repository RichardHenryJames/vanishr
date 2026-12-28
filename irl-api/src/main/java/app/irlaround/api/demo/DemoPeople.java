package app.irlaround.api.demo;

import java.util.List;

/** The cast of clearly fake people: thirty accounts in the eight launch metros, an admin and a moderator. */
final class DemoPeople {
    private DemoPeople() { }

    /** Interests must be ids from V1003; the seeder checks that every person ends up with at least three. */
    record Person(String username, String name, String city, String locale, String color, String instagram, String bio, String role,
                  String visibility, String activity, String going, boolean showAttended, List<String> interests) {
        Person privacy(String visibility, String activity, String going, boolean showAttended) {
            return new Person(username, name, city, locale, color, instagram, bio, role, visibility, activity, going, showAttended, interests);
        }

        Person role(String role) {
            return new Person(username, name, city, locale, color, instagram, bio, role, visibility, activity, going, showAttended, interests);
        }
    }

    private static Person person(String username, String name, String city, String locale, String color, String instagram, String bio,
                                 String... interests) {
        String note = locale.equals("hi") ? "सैंपल प्रोफ़ाइल, कोई असली व्यक्ति नहीं। " : "Sample profile, not a real person. ";
        return new Person(username, name, city, locale, color, instagram, note + bio, "user", "public", "public", "followers", false,
                List.of(interests));
    }

    static final List<Person> ALL = List.of(
            // Bengaluru
            person("demo.aanya", "Aanya Sharma", "blr", "en", "#8D75FF", "irlaround_demo_aanya", "Gigs, filter coffee and weekend plans.",
                    "live-music", "indie-gigs", "specialty-coffee", "street-food").privacy("public", "public", "public", true),
            person("demo.rohan", "Rohan Iyer", "blr", "en", "#22A06B", null, "Early runs and long rides.",
                    "running", "cycling", "trekking", "day-trips").privacy("public", "public", "followers", true),
            person("demo.ishita", "Ishita Rao", "blr", "en", "#3B82F6", null, "Building things at meetups.",
                    "startups", "ai-ml", "product-design", "open-source"),
            person("demo.sofia", "Sofia Alvarez", "blr", "en", "#84CC16", null, "Sunrise treks and slow mornings.",
                    "yoga", "trekking", "camping", "birdwatching").privacy("public", "public", "followers", true),
            person("demo.emma", "Emma Larsen", "blr", "en", "#EF6F6C", "irlaround_demo_emma", "New in town, saying yes to every plan.",
                    "language-exchange", "board-games", "specialty-coffee", "museums"),
            // Mumbai
            person("demo.neil", "Neil D'Souza", "bom", "en", "#202337", "irlaround_demo_neil", "Rooftops and bass.",
                    "clubbing", "electronic", "rooftop-bars").privacy("public", "followers", "followers", false),
            person("demo.mei", "Mei Tanaka", "bom", "en", "#B45309", "irlaround_demo_mei", "Clay, cameras and coffee.",
                    "pottery-crafts", "photography", "museums", "specialty-coffee").privacy("followers", "followers", "followers", false),
            person("demo.rhea", "Rhea Fernandes", "bom", "en", "#D946A8", null, "Open mics and late-night chai.",
                    "open-mic", "standup", "street-food", "theatre"),
            person("demo.noah", "Noah Williams", "bom", "en", "#0E9F8E", null, "Weekend football, weekday brunch.",
                    "football", "brunch", "running"),
            // Delhi NCR
            person("demo.kabir", "Kabir Singh", "del", "en", "#EF6F6C", null, "Front row at every open mic.",
                    "standup", "improv", "open-mic", "pubs-taprooms").privacy("public", "followers", "followers", false),
            person("demo.omar", "Omar Haddad", "del", "hi", "#0EA5E9", null, "बस अपने लिए, इसलिए निजी।",
                    "classical-music", "film", "book-clubs").privacy("private", "private", "private", false),
            person("demo.diya", "Diya Kapoor", "del", "hi", "#F59E0B", "irlaround_demo_diya", "किताबें, चाय और शहर की गलियाँ।",
                    "book-clubs", "street-food", "food-trails", "theatre"),
            person("demo.vikram", "Vikram Chauhan", "del", "en", "#6366F1", null, "Cricket nets, then biryani.",
                    "football", "badminton", "street-food", "running"),
            person("demo.jasleen", "Jasleen Kaur", "del", "en", "#22A06B", null, "Weekend day trips out of the city.",
                    "day-trips", "trekking", "photography", "camping"),
            // Hyderabad
            person("demo.zara", "Zara Khan", "hyd", "en", "#F59E0B", "irlaround_demo_zara", "Brunch first, plans later.",
                    "brunch", "food-trails", "street-food", "photography").privacy("public", "public", "public", true),
            person("demo.nisha", "Nisha Reddy", "hyd", "en", "#8D75FF", null, "Classical evenings and quiet cafes.",
                    "classical-music", "specialty-coffee", "book-clubs", "museums"),
            person("demo.farhan", "Farhan Qureshi", "hyd", "en", "#3B82F6", null, "Hackathons, then haleem.",
                    "startups", "open-source", "ai-ml", "street-food"),
            person("demo.amara", "Amara Okafor", "hyd", "en", "#B45309", null, "Dance floors and language swaps.",
                    "clubbing", "language-exchange", "electronic"),
            // Pune
            person("demo.liam", "Liam O'Connor", "pnq", "en", "#6366F1", null, "Board games and a good pint.",
                    "pubs-taprooms", "board-games", "live-music").privacy("public", "followers", "followers", false),
            person("demo.tanvi", "Tanvi Kulkarni", "pnq", "en", "#D946A8", "irlaround_demo_tanvi", "Sahyadri weekends, poha mornings.",
                    "trekking", "cycling", "birdwatching", "camping"),
            person("demo.yash", "Yash Joshi", "pnq", "en", "#0E9F8E", null, "Weekend riders and startup coffee.",
                    "cycling", "startups", "specialty-coffee", "running"),
            // Chennai
            person("demo.meera", "Meera Nair", "maa", "hi", "#D946A8", null, "नाटक, किताबें और पुरानी फ़िल्में।",
                    "theatre", "museums", "film", "book-clubs"),
            person("demo.priya", "Priya Venkatesh", "maa", "en", "#8D75FF", null, "Margazhi concerts and beach walks.",
                    "classical-music", "live-music", "photography", "yoga"),
            person("demo.karthik", "Karthik Subramanian", "maa", "en", "#22A06B", null, "Filter coffee and football.",
                    "specialty-coffee", "football", "badminton", "film"),
            // Kolkata
            person("demo.ananya", "Ananya Banerjee", "ccu", "en", "#EF6F6C", "irlaround_demo_ananya", "Adda, addas and more addas.",
                    "book-clubs", "theatre", "street-food", "film"),
            person("demo.sourav", "Sourav Das", "ccu", "en", "#0EA5E9", null, "Football on weekends, jazz at night.",
                    "football", "live-music", "indie-gigs", "food-trails"),
            person("demo.ishaan", "Ishaan Ghosh", "ccu", "en", "#84CC16", null, "Photo walks through old Calcutta.",
                    "photography", "museums", "day-trips"),
            // Ahmedabad
            person("demo.arjun", "Arjun Mehta", "amd", "en", "#0E9F8E", null, "Always organising the next match.",
                    "football", "badminton", "bowling", "running").privacy("public", "public", "followers", true),
            person("demo.harsh", "Harsh Patel", "amd", "en", "#F59E0B", "irlaround_demo_harsh", "Street food trails and night markets.",
                    "street-food", "food-trails", "photography", "board-games"),
            // Staff accounts for development
            person("demo.admin", "Demo Admin", "blr", "en", "#171A2C", null, "Sample admin account for development.",
                    "startups", "live-music", "street-food").role("admin").privacy("public", "private", "private", false),
            person("demo.mod", "Demo Moderator", "blr", "en", "#8D75FF", null, "Sample moderator account for development.",
                    "board-games", "film", "brunch").role("moderator").privacy("public", "private", "private", false));
}
