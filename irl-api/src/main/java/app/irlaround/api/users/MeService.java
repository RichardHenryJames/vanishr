package app.irlaround.api.users;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.auth.Usernames;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.Me;
import app.irlaround.api.model.Dtos.Preferences;
import app.irlaround.api.model.Dtos.ReferralInfo;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** The signed-in user's own profile, interests, preferences, push tokens and referral figures. */
@Component
public class MeService {
    static final Set<String> PATCHABLE = Set.of("displayName", "username", "avatarImageId", "cityId", "locale", "bio", "website",
            "instagramHandle", "visibility", "activityVisibility", "goingVisibility", "showAttended", "onboardingDone");
    static final Set<String> PREFERENCE_KEYS = Set.of("follows", "invites", "plans", "reminders", "community", "organizer", "messages", "going", "email");
    private static final Set<String> VISIBILITY = Set.of("public", "followers", "private");
    private static final int MAX_PUSH_TOKENS = 10;

    /** 409 with the offending field, for example a username that is taken. */
    public static final class FieldConflict extends RuntimeException {
        private final String field;

        public FieldConflict(String field, String message) {
            super(message, null, false, false);
            this.field = field;
        }

        public String field() { return field; }
    }

    private final Db db;
    private final Users users;
    private final ObjectMapper json;
    private final IrlProperties properties;

    public MeService(Db db, Users users, ObjectMapper json, IrlProperties properties) {
        this.db = db;
        this.users = users;
        this.json = json;
        this.properties = properties;
    }

    public Me me(UUID id) {
        return users.me(id);
    }

    // ------------------------------------------------------------------ profile

    @Transactional
    public Me patch(UUID id, JsonNode body) {
        if (body == null || !body.isObject()) throw ApiException.badRequest("Send a JSON object.");
        Map<String, String> errors = new LinkedHashMap<>();
        Map<String, Object> user = new LinkedHashMap<>();
        Map<String, Object> profile = new LinkedHashMap<>();
        Boolean onboarding = null;
        UUID cityId = null;
        boolean cityTouched = false;
        String username = null;

        for (String field : (Iterable<String>) body::fieldNames) {
            if (!PATCHABLE.contains(field)) errors.put(field, "This field can't be changed here.");
        }
        if (body.has("displayName")) {
            String name = text(body, "displayName", errors);
            if (name != null) {
                name = Text.clean(name);
                if (name == null || name.codePointCount(0, name.length()) > 60) errors.put("displayName", "Use 1 to 60 characters.");
                else user.put("display_name", name.replaceAll("\\s+", " "));
            }
        }
        if (body.has("username")) {
            String raw = text(body, "username", errors);
            if (raw != null) {
                username = raw.strip().toLowerCase(Locale.ROOT);
                if (!Usernames.VALID.matcher(username).matches()) {
                    errors.put("username", "Use 3 to 30 letters, numbers, dots or underscores.");
                    username = null;
                }
            }
        }
        if (body.has("avatarImageId")) {
            JsonNode node = body.get("avatarImageId");
            if (node.isNull()) user.put("avatar_media_id", null);
            else {
                UUID image = uuid(node, "avatarImageId", errors);
                if (image != null) {
                    if (db.exists("SELECT 1 FROM irl.media_assets WHERE id = :id AND owner_id = :u AND status = 'ready'", Db.p("id", image, "u", id)))
                        user.put("avatar_media_id", image);
                    else errors.put("avatarImageId", "Upload the picture again and choose it.");
                }
            }
        }
        if (body.has("cityId")) {
            cityTouched = true;
            JsonNode node = body.get("cityId");
            if (!node.isNull()) {
                cityId = uuid(node, "cityId", errors);
                if (cityId != null && !db.exists("SELECT 1 FROM irl.cities WHERE id = :id AND status <> 'hidden'", Db.p("id", cityId))) {
                    errors.put("cityId", "Choose one of the listed cities.");
                    cityId = null;
                }
            }
            if (!errors.containsKey("cityId")) user.put("city_id", cityId);
        }
        if (body.has("locale")) {
            String locale = text(body, "locale", errors);
            if (locale != null) {
                if (locale.equals("en") || locale.equals("hi")) user.put("locale", locale);
                else errors.put("locale", "Choose English or Hindi.");
            }
        }
        if (body.has("bio")) {
            JsonNode node = body.get("bio");
            if (node.isNull()) profile.put("bio", null);
            else {
                String bio = text(body, "bio", errors);
                if (bio != null) {
                    bio = Text.clean(bio);
                    if (bio != null && bio.codePointCount(0, bio.length()) > 280) errors.put("bio", "Use at most 280 characters.");
                    else profile.put("bio", bio);
                }
            }
        }
        if (body.has("website")) {
            JsonNode node = body.get("website");
            if (node.isNull()) profile.put("website", null);
            else {
                String website = text(body, "website", errors);
                if (website != null) {
                    try {
                        String url = Text.httpsUrl("website", website);
                        if (url != null && url.length() > 200) errors.put("website", "The link is too long.");
                        else profile.put("website", url);
                    } catch (ApiException e) {
                        errors.put("website", e.getMessage());
                    }
                }
            }
        }
        if (body.has("instagramHandle")) {
            JsonNode node = body.get("instagramHandle");
            if (node.isNull()) profile.put("instagram_handle", null);
            else {
                String handle = text(body, "instagramHandle", errors);
                if (handle != null) {
                    try {
                        profile.put("instagram_handle", Text.instagram(handle));
                    } catch (ApiException e) {
                        errors.put("instagramHandle", e.getMessage());
                    }
                }
            }
        }
        for (String field : List.of("visibility", "activityVisibility", "goingVisibility")) {
            if (!body.has(field)) continue;
            String value = text(body, field, errors);
            if (value == null) continue;
            String column = field.equals("visibility") ? "visibility" : field.equals("activityVisibility") ? "activity_visibility" : "going_visibility";
            if (VISIBILITY.contains(value)) profile.put(column, value);
            else errors.put(field, "Choose public, followers or private.");
        }
        if (body.has("showAttended")) {
            Boolean value = bool(body, "showAttended", errors);
            if (value != null) profile.put("show_attended", value);
        }
        if (body.has("onboardingDone")) onboarding = bool(body, "onboardingDone", errors);

        if (!errors.isEmpty()) throw ApiException.invalid(errors);

        if (username != null) {
            if (Usernames.reserved(username)) throw new FieldConflict("username", "That username isn't available.");
            boolean taken = db.exists("SELECT 1 FROM irl.users WHERE username = CAST(:n AS citext) AND id <> :id", Db.p("n", username, "id", id));
            if (taken) throw new FieldConflict("username", "That username is taken.");
            user.put("username", username);
        }
        if (Boolean.TRUE.equals(onboarding)) requireReadyForOnboarding(id, cityTouched, cityId);
        if (onboarding != null) user.put("onboarding_done_at", onboarding ? "now" : null);

        try {
            applyUser(id, user);
            applyProfile(id, profile);
        } catch (DuplicateKeyException race) {
            throw new FieldConflict("username", "That username is taken.");
        }
        return users.me(id);
    }

    private void requireReadyForOnboarding(UUID id, boolean cityTouched, UUID newCity) {
        var row = db.one("SELECT adult_confirmed_at IS NOT NULL AS adult, city_id, (SELECT count(*) FROM irl.user_interests WHERE user_id = :id) AS interests "
                        + "FROM irl.users WHERE id = :id", Db.p("id", id),
                (rs, i) -> new Object[]{rs.getBoolean("adult"), Db.uuid(rs, "city_id"), rs.getLong("interests")}).orElseThrow(ApiException::unauthorized);
        boolean adult = (Boolean) row[0];
        UUID city = cityTouched ? newCity : (UUID) row[1];
        long interests = (Long) row[2];
        if (!adult || city == null || interests < 3)
            throw ApiException.invalid("onboardingDone", "Confirm you are 18 or older, choose a city and pick at least 3 interests first.");
    }

    private void applyUser(UUID id, Map<String, Object> columns) {
        if (columns.isEmpty()) return;
        List<String> assignments = new ArrayList<>();
        var params = Db.p("id", id);
        for (var column : columns.entrySet()) {
            String name = column.getKey();
            if (name.equals("onboarding_done_at")) {
                assignments.add(column.getValue() == null ? "onboarding_done_at = NULL" : "onboarding_done_at = coalesce(onboarding_done_at, now())");
                continue;
            }
            assignments.add(name.equals("username") ? "username = CAST(:" + name + " AS citext)" : name + " = :" + name);
            Db.add(params, name, column.getValue());
        }
        assignments.add("updated_at = now()");
        db.update("UPDATE irl.users SET " + String.join(", ", assignments) + " WHERE id = :id", params);
    }

    private void applyProfile(UUID id, Map<String, Object> columns) {
        if (columns.isEmpty()) return;
        db.update("INSERT INTO irl.user_profiles (user_id) VALUES (:id) ON CONFLICT (user_id) DO NOTHING", Db.p("id", id));
        List<String> assignments = new ArrayList<>();
        var params = Db.p("id", id);
        for (var column : columns.entrySet()) {
            assignments.add(column.getKey() + " = :" + column.getKey());
            Db.add(params, column.getKey(), column.getValue());
        }
        assignments.add("updated_at = now()");
        db.update("UPDATE irl.user_profiles SET " + String.join(", ", assignments) + " WHERE user_id = :id", params);
    }

    private static String text(JsonNode body, String field, Map<String, String> errors) {
        JsonNode node = body.get(field);
        if (node == null || !node.isTextual()) {
            errors.put(field, "Send text for this field.");
            return null;
        }
        return node.asText();
    }

    private static Boolean bool(JsonNode body, String field, Map<String, String> errors) {
        JsonNode node = body.get(field);
        if (node == null || !node.isBoolean()) {
            errors.put(field, "Send true or false.");
            return null;
        }
        return node.asBoolean();
    }

    private static UUID uuid(JsonNode node, String field, Map<String, String> errors) {
        try {
            if (!node.isTextual()) throw new IllegalArgumentException();
            return UUID.fromString(node.asText());
        } catch (IllegalArgumentException e) {
            errors.put(field, "That is not a valid id.");
            return null;
        }
    }

    // ------------------------------------------------------------------ interests

    @Transactional
    public Me setInterests(UUID id, JsonNode body) {
        JsonNode list = body == null ? null : body.get("interestIds");
        if (body == null || !body.isObject() || list == null || !list.isArray()) throw ApiException.invalid("interestIds", "Send a list of interest ids.");
        for (String field : (Iterable<String>) body::fieldNames)
            if (!field.equals("interestIds")) throw ApiException.invalid(field, "This field is not accepted here.");
        Set<String> wanted = new LinkedHashSet<>();
        for (JsonNode item : list) {
            if (!item.isTextual() || item.asText().length() > 40) throw ApiException.invalid("interestIds", "Send interest ids as text.");
            wanted.add(item.asText());
        }
        if (wanted.size() > 20) throw ApiException.invalid("interestIds", "Choose at most 20 interests.");
        if (!wanted.isEmpty()) {
            long known = db.count("SELECT count(*) FROM irl.interests WHERE id IN (:ids)", Db.p("ids", wanted));
            if (known != wanted.size()) throw ApiException.invalid("interestIds", "Some of those interests are not available.");
        }
        db.update("DELETE FROM irl.user_interests WHERE user_id = :u", Db.p("u", id));
        db.batch("INSERT INTO irl.user_interests (user_id, interest_id, created_at) VALUES (:u, :i, clock_timestamp())",
                wanted.stream().map(i -> Db.p("u", id, "i", i)).toList());
        return users.me(id);
    }

    // ------------------------------------------------------------------ preferences

    public Preferences preferences(UUID id) {
        return db.one("SELECT notifications::text AS notifications, units FROM irl.user_preferences WHERE user_id = :u", Db.p("u", id),
                (rs, i) -> new Preferences(merged(readMap(rs.getString("notifications"))), rs.getString("units")))
                .orElseGet(() -> new Preferences(Users.defaultNotificationPreferences(), "metric"));
    }

    @Transactional
    public Preferences setPreferences(UUID id, JsonNode body) {
        if (body == null || !body.isObject()) throw ApiException.badRequest("Send a JSON object.");
        Map<String, String> errors = new LinkedHashMap<>();
        for (String field : (Iterable<String>) body::fieldNames)
            if (!field.equals("notifications") && !field.equals("units")) errors.put(field, "This field is not accepted here.");
        Preferences current = preferences(id);
        Map<String, Boolean> notifications = new LinkedHashMap<>(current.notifications());
        String units = current.units();
        JsonNode sent = body.get("notifications");
        if (sent != null) {
            if (!sent.isObject()) errors.put("notifications", "Send an object of true or false values.");
            else for (var entry : (Iterable<Map.Entry<String, JsonNode>>) sent::fields) {
                if (!PREFERENCE_KEYS.contains(entry.getKey())) errors.put("notifications." + entry.getKey(), "Unknown notification setting.");
                else if (!entry.getValue().isBoolean()) errors.put("notifications." + entry.getKey(), "Send true or false.");
                else notifications.put(entry.getKey(), entry.getValue().asBoolean());
            }
        }
        if (body.has("units")) {
            JsonNode node = body.get("units");
            if (node.isTextual() && (node.asText().equals("metric") || node.asText().equals("imperial"))) units = node.asText();
            else errors.put("units", "Choose metric or imperial.");
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        String stored;
        try {
            stored = json.writeValueAsString(notifications);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Preferences could not be written");
        }
        db.update("INSERT INTO irl.user_preferences (user_id, notifications, units) VALUES (:u, CAST(:n AS jsonb), :units) "
                        + "ON CONFLICT (user_id) DO UPDATE SET notifications = EXCLUDED.notifications, units = EXCLUDED.units, updated_at = now()",
                Db.p("u", id, "n", stored, "units", units));
        return new Preferences(notifications, units);
    }

    private Map<String, Boolean> readMap(String stored) {
        try {
            Map<String, Boolean> map = new LinkedHashMap<>();
            json.readTree(stored == null ? "{}" : stored).fields().forEachRemaining(e -> {
                if (e.getValue().isBoolean()) map.put(e.getKey(), e.getValue().asBoolean());
            });
            return map;
        } catch (JsonProcessingException e) {
            return Map.of();
        }
    }

    private static Map<String, Boolean> merged(Map<String, Boolean> stored) {
        Map<String, Boolean> result = new LinkedHashMap<>(Users.defaultNotificationPreferences());
        stored.forEach((key, value) -> {
            if (PREFERENCE_KEYS.contains(key)) result.put(key, value);
        });
        return result;
    }

    // ------------------------------------------------------------------ push tokens

    /** Registers or refreshes a device token. A token registered by someone else moves to this user. */
    @Transactional
    public void addPushToken(UUID id, JsonNode body) {
        Map<String, String> errors = new LinkedHashMap<>();
        for (String field : (Iterable<String>) body::fieldNames)
            if (!Set.of("token", "platform", "deviceLabel").contains(field)) errors.put(field, "This field is not accepted here.");
        String token = body.path("token").isTextual() ? body.get("token").asText().strip() : null;
        String platform = body.path("platform").isTextual() ? body.get("platform").asText() : null;
        String label = body.hasNonNull("deviceLabel") ? (body.get("deviceLabel").isTextual() ? Text.clean(body.get("deviceLabel").asText()) : "") : null;
        if (token == null || token.length() < 10 || token.length() > 512 || !token.matches("[\\x21-\\x7E]+")) errors.put("token", "That push token is not valid.");
        if (platform == null || !Set.of("android", "ios", "web").contains(platform)) errors.put("platform", "Choose android, ios or web.");
        if ("".equals(label) || (label != null && label.codePointCount(0, label.length()) > 60)) errors.put("deviceLabel", "Use at most 60 characters.");
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        db.update("INSERT INTO irl.push_tokens (user_id, platform, token, device_label) VALUES (:u, :p, :t, :l) "
                        + "ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, "
                        + "device_label = EXCLUDED.device_label, last_seen_at = now(), disabled_at = NULL",
                Db.p("u", id, "p", platform, "t", token, "l", label));
        db.update("DELETE FROM irl.push_tokens WHERE user_id = :u AND id NOT IN "
                        + "(SELECT id FROM irl.push_tokens WHERE user_id = :u ORDER BY last_seen_at DESC LIMIT " + MAX_PUSH_TOKENS + ")",
                Db.p("u", id));
    }

    public void removePushToken(UUID id, String token) {
        db.update("DELETE FROM irl.push_tokens WHERE user_id = :u AND token = :t", Db.p("u", id, "t", token));
    }

    // ------------------------------------------------------------------ referral

    public ReferralInfo referral(UUID id) {
        return db.one("SELECT u.referral_code, (SELECT count(*) FROM irl.referral_signups r WHERE r.referrer_id = u.id) AS signups, "
                        + "(SELECT count(*) FROM irl.referral_signups r WHERE r.referrer_id = u.id AND r.first_action IS NOT NULL) AS activated "
                        + "FROM irl.users u WHERE u.id = :id", Db.p("id", id),
                (ResultSet rs, int i) -> referralOf(rs)).orElseThrow(ApiException::unauthorized);
    }

    private ReferralInfo referralOf(ResultSet rs) throws SQLException {
        String code = rs.getString("referral_code");
        return new ReferralInfo(code, properties.baseUrl() + "/?ref=" + code, rs.getInt("signups"), rs.getInt("activated"));
    }
}
