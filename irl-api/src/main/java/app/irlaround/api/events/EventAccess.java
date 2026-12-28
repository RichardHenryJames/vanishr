package app.irlaround.api.events;

import java.util.UUID;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Component;

/** Resolves the caller and builds the SQL conditions that decide which events a caller may see. */
@Component
public class EventAccess {
    private final Accounts accounts;

    public EventAccess(Accounts accounts) {
        this.accounts = accounts;
    }

    public Caller caller() {
        return caller(Viewer.idOrNull());
    }

    public Caller caller(UUID user) {
        return user == null ? Caller.ANONYMOUS : new Caller(user, accounts.isStaff(user));
    }

    /**
     * Events a caller may open by id: published, completed or cancelled ones (public or unlisted, not from blocked authors),
     * plus every status for the creator, members of the event's organizer and staff. Binds :viewer when signed in.
     */
    public static String visible(String e, Caller caller) {
        String open = "(" + e + ".status IN ('published', 'completed', 'cancelled') AND " + Users.notBlocked(e + ".created_by", caller.id()) + ")";
        if (!caller.signedIn()) return open;
        if (caller.staff()) return "TRUE";
        return "(" + open + " OR " + e + ".created_by = :viewer OR EXISTS (SELECT 1 FROM irl.organizer_members vom "
                + "WHERE vom.organizer_id = " + e + ".organizer_id AND vom.user_id = :viewer))";
    }

    /** Events shown in feeds, search, maps and sitemaps: published and public only (literals keep the partial indexes usable). */
    public static String listed(String e, Caller caller) {
        return e + ".status = 'published' AND " + e + ".visibility = 'public' AND " + Users.notBlocked(e + ".created_by", caller.id());
    }

    public static MapSqlParameterSource bind(MapSqlParameterSource params, Caller caller) {
        if (caller.signedIn()) params.addValue("viewer", caller.id());
        return params;
    }

    /** True when the caller may change this event: creator, member of its organizer, or staff. */
    public static String canEdit(String e, Caller caller) {
        if (!caller.signedIn()) return "FALSE";
        if (caller.staff()) return "TRUE";
        return "(" + e + ".created_by = :viewer OR EXISTS (SELECT 1 FROM irl.organizer_members eom "
                + "WHERE eom.organizer_id = " + e + ".organizer_id AND eom.user_id = :viewer))";
    }
}
