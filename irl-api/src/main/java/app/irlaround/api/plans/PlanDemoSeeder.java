package app.irlaround.api.plans;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.spi.Spi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * About eight sample plans in every state, hosted and joined by the demo users (usernames "demo.*"; nothing is added without them).
 * Options use demo venues of a matching type when the discovery seeders created some, plain suggestions otherwise. Safe to run repeatedly.
 */
@Component
public class PlanDemoSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(PlanDemoSeeder.class);

    /** When a sample happens, in the host's city time: the next (or, for past plans, the previous) such weekday. */
    private record When(DayOfWeek day, LocalTime time, int weeksBack) {
        Instant resolve(ZonedDateTime now) {
            LocalDate today = now.toLocalDate();
            LocalDate date = weeksBack == 0 ? today.with(TemporalAdjusters.next(day)) : today.with(TemporalAdjusters.previous(day)).minusWeeks(weeksBack - 1);
            return date.atTime(time).atZone(now.getZone()).toInstant();
        }
    }

    private record Sample(String title, String description, String timeLabel, String status, String policy, int max, When when, int votingHours, int members,
                          List<Option> options) { }

    /** venueType links a demo venue of that type in the host's city, so the card matches the title; null is a plain suggestion. */
    private record Option(String title, String venueType, int votes) { }

    private static Option at(String venueType, String title, int votes) {
        return new Option(title, venueType, votes);
    }

    private static Option idea(String title, int votes) {
        return new Option(title, null, votes);
    }

    private static When next(DayOfWeek day, int hour, int minute) {
        return new When(day, LocalTime.of(hour, minute), 0);
    }

    private static final List<Sample> SAMPLES = List.of(
            new Sample("Saturday brunch and a walk", "Somewhere with good dosa, then a stroll.", "Saturday morning", "voting", "link", 8, next(DayOfWeek.SATURDAY, 10, 30), 40, 5,
                    List.of(at("cafe", "Filter coffee and dosa", 3), at("restaurant", "Brunch spot", 1), at("park", "Park walk first", 2))),
            new Sample("Friday night out", "Dinner, then see what is on.", "Friday evening", "voting", "link", 10, next(DayOfWeek.FRIDAY, 19, 30), 20, 4,
                    List.of(at("restaurant", "Dinner first", 2), at("bar", "Live music", 3), at("cafe", "Board game cafe", 0))),
            new Sample("Birthday trek, invitation only", "Sunrise trek followed by breakfast.", "Next Sunday", "voting", "invited_only", 6, next(DayOfWeek.SUNDAY, 6, 0), 72, 3,
                    List.of(idea("Nandi Hills", 1), idea("Savandurga", 1))),
            new Sample("Comedy night crew", "Settled: we are going.", "Thursday 8pm", "finalized", "link", 12, next(DayOfWeek.THURSDAY, 20, 0), 0, 6,
                    List.of(at("theatre", "Stand-up night", 4), idea("Open mic downtown", 2))),
            new Sample("Weekend lake cycling", "Decided: Hesaraghatta lake loop.", "Sunday 6am", "finalized", "link", 8, next(DayOfWeek.SUNDAY, 6, 0), 0, 4,
                    List.of(idea("Lake loop", 3), idea("Cubbon Park laps", 1))),
            new Sample("Last month's street food walk", "It happened, and it was good.", "Last month", "completed", "link", 10, new When(DayOfWeek.SATURDAY, LocalTime.of(18, 0), 4), 0, 5,
                    List.of(idea("Old city lanes", 4))),
            new Sample("Cancelled: rooftop movie", "Rain stopped play.", "Last Friday", "cancelled", "link", 10, new When(DayOfWeek.FRIDAY, LocalTime.of(19, 0), 1), 0, 3,
                    List.of(idea("Rooftop screening", 2), at("cinema", "Indoor movie", 1))),
            new Sample("Small dinner for four", "Quiet dinner, four seats.", "Tuesday night", "voting", "link", 4, next(DayOfWeek.TUESDAY, 20, 30), 60, 2,
                    List.of(at("restaurant", "Italian", 0), idea("South Indian thali", 0))));

    private final Db db;

    public PlanDemoSeeder(Db db) {
        this.db = db;
    }

    @Override
    public int order() {
        return 50;
    }

    @Override
    @Transactional
    public void seed() {
        List<UUID> people = db.column("SELECT id FROM irl.users WHERE username LIKE 'demo.%' AND status = 'active' ORDER BY username LIMIT 200", Db.p(), UUID.class);
        if (people.size() < 2) {
            log.info("Demo plans skipped: no demo users");
            return;
        }
        int created = 0;
        for (int i = 0; i < SAMPLES.size(); i++) {
            Sample s = SAMPLES.get(i);
            UUID host = people.get(i % people.size());
            if (db.exists("SELECT 1 FROM irl.squad_plans WHERE creator_id = :h AND title = :t", Db.p("h", host, "t", s.title()))) continue;
            Instant now = Instant.now();
            Instant starts = s.when().resolve(now.atZone(zoneOf(host)));
            Instant closes = now.plus(Duration.ofHours(s.votingHours()));
            if (closes.isAfter(starts.minus(Duration.ofHours(1)))) closes = starts.minus(Duration.ofHours(1));
            UUID plan = UUID.randomUUID();
            db.update("INSERT INTO irl.squad_plans (id, creator_id, city_id, title, description, time_label, starts_at, status, share_token, join_policy, max_members, voting_closes_at, closed_at, created_at) "
                            + "VALUES (:id, :h, (SELECT city_id FROM irl.users WHERE id = :h), :title, :d, :label, :starts, :status, :token, :policy, :max, :closes, :closed, :created)",
                    Db.p("id", plan, "h", host, "title", s.title(), "d", s.description(), "label", s.timeLabel(), "starts", starts, "status", s.status(), "token", token(),
                            "policy", s.policy(), "max", s.max(), "closes", s.votingHours() > 0 ? closes : null,
                            "closed", s.status().equals("completed") || s.status().equals("cancelled") ? now.minus(Duration.ofDays(2)) : null, "created", now.minus(Duration.ofDays(1))));
            db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role, status) VALUES (:p, :u, 'host', 'joined')", Db.p("p", plan, "u", host));
            List<UUID> joined = new ArrayList<>(List.of(host));
            for (int m = 1; m < Math.min(s.members(), people.size()); m++) {
                UUID person = people.get((i + m) % people.size());
                if (person.equals(host)) continue;
                db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role, status) VALUES (:p, :u, 'member', 'joined') ON CONFLICT DO NOTHING", Db.p("p", plan, "u", person));
                joined.add(person);
            }
            List<UUID> optionIds = new ArrayList<>();
            for (int o = 0; o < s.options().size(); o++) {
                Option choice = s.options().get(o);
                UUID option = UUID.randomUUID();
                optionIds.add(option);
                UUID venue = choice.venueType() == null ? null
                        : db.one("SELECT id FROM irl.venues WHERE confidence = 'demo' AND status = 'active' AND venue_type = :t "
                                        + "AND city_id = (SELECT city_id FROM irl.users WHERE id = :h) ORDER BY created_at, id LIMIT 1",
                                Db.p("t", choice.venueType(), "h", host), (rs, n) -> Db.uuid(rs, "id")).orElse(null);
                db.update("INSERT INTO irl.squad_plan_options (id, plan_id, title, venue_id, position, created_by) VALUES (:id, :p, :t, :v, :pos, :by)",
                        Db.p("id", option, "p", plan, "t", choice.title(), "v", venue, "pos", o, "by", host));
                for (int v = 0; v < choice.votes() && v < joined.size(); v++) {
                    db.update("INSERT INTO irl.squad_plan_votes (plan_id, option_id, user_id) VALUES (:p, :o, :u) ON CONFLICT DO NOTHING", Db.p("p", plan, "o", option, "u", joined.get(v)));
                }
            }
            if (s.status().equals("finalized") || s.status().equals("completed")) {
                db.update("UPDATE irl.squad_plans SET chosen_option_id = :o WHERE id = :p", Db.p("o", optionIds.get(0), "p", plan));
            }
            created++;
        }
        log.info("Demo plans ready ({} new)", created);
    }

    /** The host's city's time zone (their plans are made there); UTC for someone without a city. */
    private ZoneId zoneOf(UUID host) {
        return db.one("SELECT c.timezone FROM irl.users u JOIN irl.cities c ON c.id = u.city_id WHERE u.id = :h", Db.p("h", host), (rs, i) -> ZoneId.of(rs.getString(1)))
                .orElse(ZoneOffset.UTC);
    }

    private static String token() {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(Text.bytes(24));
    }
}
