package app.irlaround.api.places;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.notify.NotificationService;
import app.irlaround.api.places.GoingService.VenueRef;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Component;

/**
 * Tells the followers of a person that they plan to go somewhere. Only entries that are visible to followers or the public are ever
 * announced, never {@code private} ones. A follower who has an entry for the same place and date gets {@code going_match} instead of
 * {@code going_friend}. Limits: at most 3 {@code going_friend} and 5 {@code going_match} per person per day (city time zone), the
 * dedupe key {@code going:<visitor>:<venue>:<date>} stops repeats, and one entry reaches at most 500 followers.
 */
@Component
public class GoingNotifier {
    public static final int FRIEND_PER_DAY = 3;
    public static final int MATCH_PER_DAY = 5;
    public static final int MAX_RECIPIENTS = 500;

    private record Recipient(UUID id, String locale, int friendToday, int matchToday, boolean hasEntry) { }

    private record Wording(boolean match, String lang) { }

    private final Db db;
    private final NotificationService notifications;

    public GoingNotifier(Db db, NotificationService notifications) {
        this.db = db;
        this.notifications = notifications;
    }

    public void entryShared(UUID visitor, VenueRef venue, LocalDate date, LocalDate today) {
        String name = db.one("SELECT display_name FROM irl.users WHERE id = :u", Db.p("u", visitor), (rs, i) -> rs.getString("display_name")).orElse(null);
        if (name == null) return;
        Instant dayStart = today.atStartOfDay(venue.zone()).toInstant();
        List<Recipient> recipients = db.list("SELECT f.follower_id, u.locale, "
                        + "(SELECT count(*) FROM irl.notifications n WHERE n.user_id = f.follower_id AND n.type = 'going_friend' AND n.created_at >= :dayStart) AS friend_today, "
                        + "(SELECT count(*) FROM irl.notifications n WHERE n.user_id = f.follower_id AND n.type = 'going_match' AND n.created_at >= :dayStart) AS match_today, "
                        + "EXISTS (SELECT 1 FROM irl.venue_visits mv WHERE mv.venue_id = :venue AND mv.user_id = f.follower_id AND mv.visit_date = :date) AS has_entry "
                        + "FROM irl.follows f JOIN irl.users u ON u.id = f.follower_id AND u.status = 'active' "
                        + "WHERE f.followee_id = :viewer AND f.status = 'accepted' AND " + Users.notBlocked("f.follower_id", visitor)
                        // Followers the visitor does not follow back hear only about public entries.
                        + " AND (" + Users.followsBack(":viewer", "f.follower_id") + " OR EXISTS (SELECT 1 FROM irl.venue_visits vv LEFT JOIN irl.user_profiles op "
                        + "ON op.user_id = vv.user_id WHERE vv.user_id = :viewer AND vv.venue_id = :venue AND vv.visit_date = :date AND " + GoingSql.PUBLIC_ENTRY + "))"
                        + " ORDER BY f.created_at DESC LIMIT " + MAX_RECIPIENTS,
                Db.p("dayStart", dayStart, "venue", venue.id(), "date", date, "viewer", visitor),
                (rs, i) -> new Recipient(Db.uuid(rs, "follower_id"), rs.getString("locale"), rs.getInt("friend_today"), rs.getInt("match_today"),
                        rs.getBoolean("has_entry")));
        TargetRef target = new TargetRef("venue", venue.id(), venue.citySlug(), venue.slug(), null);
        String key = "going:" + visitor + ":" + venue.id() + ":" + date;
        // one insert per wording, not per follower
        Map<Wording, List<UUID>> groups = new LinkedHashMap<>();
        for (Recipient r : recipients) {
            if (r.hasEntry() ? r.matchToday() >= MATCH_PER_DAY : r.friendToday() >= FRIEND_PER_DAY) continue;
            String lang = r.locale() != null && r.locale().startsWith("hi") ? "hi" : "en";
            groups.computeIfAbsent(new Wording(r.hasEntry(), lang), w -> new ArrayList<>()).add(r.id());
        }
        groups.forEach((w, ids) -> {
            String when = GoingTexts.when(w.lang(), date, today);
            if (w.match()) {
                notifications.createForAll(ids, "going_match", GoingTexts.matchTitle(w.lang(), name, venue.name(), when), GoingTexts.matchBody(w.lang()), visitor, target, key);
            } else {
                notifications.createForAll(ids, "going_friend", GoingTexts.friendTitle(w.lang(), name, venue.name(), when), GoingTexts.friendBody(w.lang()), visitor, target, key);
            }
        });
    }
}
