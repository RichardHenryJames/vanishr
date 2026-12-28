package app.irlaround.api.notifications;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.notify.NotificationService;
import org.springframework.stereotype.Component;

/**
 * Sends notifications in the recipient's language (their saved locale, not the caller's) through the shared
 * {@link NotificationService}, which applies blocks, deduplication and push preferences.
 */
@Component
public class Notifier {
    /** English and Hindi wording. Hindi is written natively, not translated word for word. */
    public record Copy(String en, String hi) {
        public static Copy of(String en, String hi) {
            return new Copy(en, hi);
        }

        public static Copy same(String value) {
            return new Copy(value, value);
        }

        public String in(String locale) {
            return "hi".equals(locale) ? hi : en;
        }
    }

    private final NotificationService notifications;
    private final Db db;

    public Notifier(NotificationService notifications, Db db) {
        this.notifications = notifications;
        this.db = db;
    }

    public boolean send(UUID to, String type, Copy title, Copy body, UUID actor, TargetRef target, String dedupeKey) {
        if (to == null) return false;
        String locale = locales(java.util.List.of(to)).getOrDefault(to, "en");
        return notifications.create(to, type, title.in(locale), body == null ? null : body.in(locale), actor, target, dedupeKey);
    }

    /** One notification per recipient; the dedupe key is built per recipient with {@code keyFor}. Returns how many were created. */
    public int sendAll(Collection<UUID> to, String type, Copy title, Copy body, UUID actor, TargetRef target,
                       java.util.function.Function<UUID, String> keyFor) {
        Map<UUID, String> locales = locales(to);
        int created = 0;
        for (UUID user : to) {
            String locale = locales.getOrDefault(user, "en");
            if (notifications.create(user, type, title.in(locale), body == null ? null : body.in(locale), actor, target,
                    keyFor == null ? null : keyFor.apply(user))) created++;
        }
        return created;
    }

    public Map<UUID, String> locales(Collection<UUID> users) {
        Map<UUID, String> out = new HashMap<>();
        var ids = users.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) return out;
        db.list("SELECT id, locale FROM irl.users WHERE id IN (:ids)", Db.p("ids", ids),
                (rs, i) -> new String[]{rs.getString("id"), rs.getString("locale")})
                .forEach(row -> out.put(UUID.fromString(row[0]), row[1]));
        return out;
    }

    public String displayName(UUID user) {
        return db.one("SELECT display_name FROM irl.users WHERE id = :id", Db.p("id", user), (rs, i) -> rs.getString(1)).orElse("Someone");
    }
}
