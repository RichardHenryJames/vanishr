package app.irlaround.api.social;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.Price;
import app.irlaround.api.notify.PushSender;
import app.irlaround.api.spi.Spi;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Test doubles for the pieces other streams own: event cards (discovery) and the push provider (core). */
@TestConfiguration
public class SocialTestConfig {
    /** Records every push so tests can assert on preference gating. */
    public static class RecordingPush implements PushSender {
        public record Sent(List<String> tokens, Message message) { }

        public final List<Sent> sent = new java.util.concurrent.CopyOnWriteArrayList<>();

        @Override public java.util.Set<String> send(List<String> tokens, Message message) {
            sent.add(new Sent(List.copyOf(tokens), message));
            return java.util.Set.of();
        }

        @Override public boolean enabled() { return true; }

        public List<Sent> forToken(String token) {
            return sent.stream().filter(s -> s.tokens().contains(token)).toList();
        }
    }

    /** Minimal discovery implementation: published events only, enough fields for the cards the social module embeds. */
    public static class TestEventCards implements Spi.EventCards {
        private final Db db;

        public TestEventCards(Db db) {
            this.db = db;
        }

        @Override
        public List<EventCard> load(Collection<UUID> ids, UUID viewer, LatLng near) {
            if (ids.isEmpty()) return List.of();
            Map<UUID, EventCard> found = new HashMap<>();
            db.list("SELECT e.id, e.slug, c.slug AS city_slug, e.title, e.primary_category_id, e.starts_at, e.ends_at, e.timezone, e.status, "
                            + "e.confidence, e.interested_count, e.going_count, e.save_count FROM irl.events e JOIN irl.cities c ON c.id = e.city_id "
                            + "WHERE e.id IN (:ids) AND e.status IN ('published', 'completed')", Db.p("ids", ids),
                    (rs, i) -> new EventCard(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("title"),
                            new CategoryChip(rs.getString("primary_category_id"), rs.getString("primary_category_id"), "#000000", "x"),
                            Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getString("timezone"), null, null, null, null,
                            new Price(true, null, null, "INR", "Free"), null, null, rs.getInt("interested_count"), rs.getInt("going_count"),
                            rs.getInt("save_count"), new Friends(0, List.of()), rs.getString("confidence"), rs.getString("status"), new ArrayList<>(), null))
                    .forEach(card -> found.put(card.id(), card));
            List<EventCard> ordered = new ArrayList<>();
            for (UUID id : ids) if (found.containsKey(id)) ordered.add(found.get(id));
            return ordered;
        }
    }

    @Bean
    @Primary
    RecordingPush recordingPush() {
        return new RecordingPush();
    }

    @Bean
    TestEventCards testEventCards(Db db) {
        return new TestEventCards(db);
    }

    static Instant now() {
        return Instant.now();
    }
}
