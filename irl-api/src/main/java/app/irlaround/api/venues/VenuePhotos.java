package app.irlaround.api.venues;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.safety.AutoModeration;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Visitors' photos of places: shown at once, credited to the person, reportable like any other content. */
@Component
public class VenuePhotos {
    private static final int PER_PLACE = 30;

    private final Db db;
    private final RateLimits limits;
    private final AutoModeration auto;

    public VenuePhotos(Db db, RateLimits limits, AutoModeration auto) {
        this.db = db;
        this.limits = limits;
        this.auto = auto;
    }

    /** Visible photos, oldest first (the first is the place's cover when it has none of its own). */
    public List<UUID> visible(UUID venue) {
        return db.column("SELECT p.media_id FROM irl.venue_photos p JOIN irl.media_assets m ON m.id = p.media_id AND m.status = 'ready' "
                + "WHERE p.venue_id = :v AND p.status = 'visible' ORDER BY p.created_at, p.media_id LIMIT " + PER_PLACE, Db.p("v", venue), UUID.class);
    }

    @Transactional
    public void add(UUID user, UUID venue, UUID image) {
        if (!db.exists("SELECT 1 FROM irl.venues WHERE id = :v AND status = 'active'", Db.p("v", venue))) throw ApiException.notFound();
        if (image == null || !db.exists("SELECT 1 FROM irl.media_assets WHERE id = :m AND owner_id = :u AND status = 'ready'", Db.p("m", image, "u", user)))
            throw ApiException.invalid("imageId", "Upload the photo first.");
        if (db.exists("SELECT 1 FROM irl.venue_photos WHERE media_id = :m", Db.p("m", image))) throw ApiException.duplicate("This photo has already been added.");
        if (!auto.inGoodStanding(user)) throw ApiException.forbidden("Your photos can't be added right now.");
        if (db.count("SELECT count(*) FROM irl.venue_photos WHERE venue_id = :v AND status = 'visible'", Db.p("v", venue)) >= PER_PLACE)
            throw ApiException.conflict("This place already has plenty of photos.");
        limits.require("venue-photo:" + user, 10, 86400);
        db.update("INSERT INTO irl.venue_photos (media_id, venue_id, user_id) VALUES (:m, :v, :u)", Db.p("m", image, "v", venue, "u", user));
        db.update("UPDATE irl.media_assets SET attribution = 'Photo: @' || (SELECT username FROM irl.users WHERE id = :u), "
                        + "alt_text = coalesce(alt_text, (SELECT name FROM irl.venues WHERE id = :v)) WHERE id = :m",
                Db.p("m", image, "v", venue, "u", user));
    }
}
