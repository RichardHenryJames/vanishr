package app.irlaround.api.organizers;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import app.irlaround.api.common.Db;
import org.springframework.stereotype.Component;

/** Organizer membership checks shared by events, venues and organizers. */
@Component
public class Memberships {
    public record Access(UUID organizerId, boolean member, String role, boolean verified, boolean active) { }

    private final Db db;

    public Memberships(Db db) {
        this.db = db;
    }

    /** Empty when the organizer does not exist. */
    public Optional<Access> access(UUID user, UUID organizerId) {
        if (organizerId == null) return Optional.empty();
        return db.one("SELECT o.id, (o.verification_status = 'verified') AS verified, (o.status = 'active') AS active, m.role "
                        + "FROM irl.organizers o LEFT JOIN irl.organizer_members m ON m.organizer_id = o.id AND m.user_id = :u WHERE o.id = :o",
                Db.p("u", user, "o", organizerId),
                (rs, i) -> new Access(Db.uuid(rs, "id"), rs.getString("role") != null, rs.getString("role"), rs.getBoolean("verified"), rs.getBoolean("active")));
    }

    public boolean isMember(UUID user, UUID organizerId) {
        return user != null && organizerId != null && db.exists("SELECT 1 FROM irl.organizer_members WHERE user_id = :u AND organizer_id = :o",
                Db.p("u", user, "o", organizerId));
    }

    public boolean belongsToAny(UUID user) {
        return user != null && db.exists("SELECT 1 FROM irl.organizer_members WHERE user_id = :u", Db.p("u", user));
    }

    public List<UUID> organizerIds(UUID user) {
        return db.column("SELECT organizer_id FROM irl.organizer_members WHERE user_id = :u ORDER BY created_at, organizer_id", Db.p("u", user), UUID.class);
    }
}
