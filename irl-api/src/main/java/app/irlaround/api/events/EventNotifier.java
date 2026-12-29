package app.irlaround.api.events;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.notify.NotificationService;
import org.springframework.stereotype.Component;

/** Notifies the people attending an event (interested or going) about changes, cancellations and organizer announcements. */
@Component
public class EventNotifier {
    private static final int MAX_RECIPIENTS = 2000;

    public record EventRef(UUID id, String citySlug, String slug, String title) {
        TargetRef target() { return new TargetRef("event", id, citySlug, slug, null); }
    }

    private record Recipient(UUID user, String lang) { }

    private final Db db;
    private final NotificationService notifications;

    public EventNotifier(Db db, NotificationService notifications) {
        this.db = db;
        this.notifications = notifications;
    }

    /** At most one event_changed notification per attendee per event per hour. */
    public int changed(EventRef event, UUID actor, java.time.Instant now) {
        long hour = now.getEpochSecond() / 3600;
        return send(event, actor, "event_changed", "event_changed:" + event.id() + ":" + hour,
                lang -> Words.changedTitle(lang, event.title()), lang -> Words.changedBody(lang));
    }

    public int cancelled(EventRef event, UUID actor, String reason) {
        return send(event, actor, "event_cancelled", "event_cancelled:" + event.id(),
                lang -> Words.cancelledTitle(lang, event.title()), lang -> Words.cancelledBody(lang, reason));
    }

    public int announcement(EventRef event, UUID actor, String organizerName, String message, UUID announcementId) {
        return send(event, actor, "organizer_announcement", "announcement:" + announcementId,
                lang -> Words.announcementTitle(organizerName, event.title()), lang -> message);
    }

    private int send(EventRef event, UUID actor, String type, String dedupe, java.util.function.Function<String, String> title,
                     java.util.function.Function<String, String> body) {
        List<Recipient> recipients = db.list("SELECT a.user_id, u.locale FROM irl.event_attendees a JOIN irl.users u ON u.id = a.user_id AND u.status = 'active' "
                        + "WHERE a.event_id = :e ORDER BY a.updated_at DESC LIMIT " + MAX_RECIPIENTS, Db.p("e", event.id()),
                (rs, i) -> new Recipient(Db.uuid(rs, "user_id"), Words.lang(rs.getString("locale"))));
        int sent = 0;
        for (Recipient r : recipients) {
            String lang = r.lang().toLowerCase(Locale.ROOT);
            if (notifications.create(r.user(), type, title.apply(lang), body.apply(lang), actor, event.target(), dedupe)) sent++;
        }
        return sent;
    }
}
