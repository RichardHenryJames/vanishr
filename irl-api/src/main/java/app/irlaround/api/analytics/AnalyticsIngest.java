package app.irlaround.api.analytics;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;

/**
 * First-party analytics intake. The batch is cleaned, never trusted: unknown event names are dropped, properties are capped, time
 * stamps are clamped to a day either side of now, and nothing that identifies a device or a network (IP address, user agent) is
 * ever looked at, let alone stored. Acquisition is what the client says about its visit (campaign fields and the referring site's
 * host, never a full URL). Bad items are skipped silently so a client bug can never break the app.
 */
@Service
public class AnalyticsIngest {
    public static final int MAX_EVENTS = 50;
    public static final int MAX_PROPS = 8;
    public static final int MAX_VALUE = 64;
    /** The vocabulary of packages/shared types.ts AnalyticsEventName. */
    public static final Set<String> NAMES = Set.of("app_open", "registration_completed", "onboarding_completed", "city_selected", "interests_selected",
            "event_impression", "event_click", "event_view", "event_save", "event_unsave", "event_interested", "event_going", "event_share", "invite_sent",
            "plan_created", "plan_joined", "plan_voted", "community_joined", "search_performed", "map_opened", "venue_view", "community_view",
            "organizer_event_created", "going_set", "going_cleared", "hangouts_view", "plan_from_going");
    private static final Set<String> ENTITY_TYPES = Set.of("event", "venue", "community", "plan", "organizer");
    private static final Set<String> PLATFORMS = Set.of("android", "ios", "web");
    /** Campaign values: words in any script and a few separators, so no addresses or links slip in. */
    private static final Pattern CAMPAIGN = Pattern.compile("[\\p{L}\\p{M}\\p{N} _.+~-]{1,64}");
    private static final Pattern HOST = Pattern.compile("[a-z0-9_-]+(\\.[a-z0-9_-]+)*");

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record EventInput(String name, String occurredAt, String entityType, String entityId, String surface, JsonNode props) { }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Batch(String anonId, String platform, String citySlug, String utmSource, String utmMedium, String utmCampaign, String referrerHost,
                        List<EventInput> events) { }

    private final Db db;
    private final ObjectMapper json;
    private final Clock clock;

    public AnalyticsIngest(Db db, ObjectMapper json, Clock clock) {
        this.db = db;
        this.json = json;
        this.clock = clock;
    }

    /** @param user the signed-in user when a valid bearer token came with the request, else null
     *  @return how many events were stored */
    public int ingest(Batch batch, UUID user) {
        if (batch == null || batch.events() == null || batch.events().isEmpty()) return 0;
        UUID anon = uuid(batch.anonId());
        String platform = batch.platform() != null && PLATFORMS.contains(batch.platform()) ? batch.platform() : null;
        UUID city = null;
        String slug = Text.clean(batch.citySlug());
        if (slug != null && slug.length() <= 24)
            city = db.one("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", slug), (rs, i) -> Db.uuid(rs, "id")).orElse(null);
        Instant now = clock.instant();
        String source = campaign(batch.utmSource()), medium = campaign(batch.utmMedium()), campaignName = campaign(batch.utmCampaign());
        String referrer = host(batch.referrerHost());
        List<MapSqlParameterSource> rows = new ArrayList<>();
        for (EventInput event : batch.events().subList(0, Math.min(MAX_EVENTS, batch.events().size()))) {
            if (event == null || event.name() == null || !NAMES.contains(event.name())) continue;
            String entityType = event.entityType() != null && ENTITY_TYPES.contains(event.entityType()) ? event.entityType() : null;
            UUID entityId = entityType == null ? null : uuid(event.entityId());
            if (entityId == null) entityType = null;
            rows.add(Db.p("at", clamp(event.occurredAt(), now), "name", event.name(), "anon", anon, "user", user, "city", city, "et", entityType, "ei", entityId,
                    "surface", surface(event.surface()), "platform", platform, "props", props(event.props()), "source", source, "medium", medium,
                    "campaign", campaignName, "referrer", referrer));
        }
        db.batch("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, user_id, city_id, entity_type, entity_id, surface, platform, props, "
                + "utm_source, utm_medium, utm_campaign, referrer_host) VALUES (:at, :name, :anon, :user, :city, :et, :ei, :surface, :platform, "
                + "cast(:props AS jsonb), :source, :medium, :campaign, :referrer)", rows);
        return rows.size();
    }

    private static String campaign(String text) {
        String cleaned = Text.clean(text);
        return cleaned != null && CAMPAIGN.matcher(cleaned).matches() ? cleaned : null;
    }

    /** A referring site's host, lower case; a full URL (or anything with a path, port or user) is refused rather than trimmed. */
    private static String host(String text) {
        String cleaned = Text.clean(text);
        if (cleaned == null || cleaned.length() > 100) return null;
        String host = cleaned.toLowerCase(Locale.ROOT);
        return HOST.matcher(host).matches() ? host : null;
    }

    private static Instant clamp(String text, Instant now) {
        Instant at = now;
        if (text != null) {
            try {
                at = OffsetDateTime.parse(text).toInstant();
            } catch (DateTimeParseException e) {
                try {
                    at = Instant.parse(text);
                } catch (DateTimeParseException ignored) {
                    at = now;
                }
            }
        }
        Instant earliest = now.minus(Duration.ofDays(1)), latest = now.plus(Duration.ofDays(1));
        return at.isBefore(earliest) ? earliest : at.isAfter(latest) ? latest : at;
    }

    private static UUID uuid(String text) {
        if (text == null || text.length() != 36) return null;
        try {
            return UUID.fromString(text);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static String surface(String text) {
        String cleaned = Text.clean(text);
        return cleaned != null && cleaned.matches("[A-Za-z0-9_:./-]{1,40}") ? cleaned : null;
    }

    /** At most 8 flat properties: lower-case snake_case keys, strings up to 64 characters, finite numbers and booleans. */
    private String props(JsonNode node) {
        Map<String, Object> clean = new LinkedHashMap<>();
        if (node != null && node.isObject()) {
            var fields = node.fields();
            while (fields.hasNext() && clean.size() < MAX_PROPS) {
                var field = fields.next();
                JsonNode value = field.getValue();
                if (!field.getKey().matches("[a-z0-9_]{1,32}")) continue;
                if (value.isTextual()) {
                    String text = value.asText();
                    if (text.codePointCount(0, text.length()) <= MAX_VALUE) clean.put(field.getKey(), text);
                } else if (value.isBoolean()) {
                    clean.put(field.getKey(), value.asBoolean());
                } else if (value.isNumber() && Double.isFinite(value.asDouble())) {
                    clean.put(field.getKey(), value.numberValue());
                }
            }
        }
        try {
            return json.writeValueAsString(clean);
        } catch (JsonProcessingException e) {
            return "{}";
        }
    }
}
