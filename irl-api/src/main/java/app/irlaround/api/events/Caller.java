package app.irlaround.api.events;

import java.util.UUID;

/** Who is calling a discovery endpoint: nobody (anonymous), a user, or staff (moderator or admin). */
public record Caller(UUID id, boolean staff) {
    public static final Caller ANONYMOUS = new Caller(null, false);

    public boolean signedIn() {
        return id != null;
    }
}
