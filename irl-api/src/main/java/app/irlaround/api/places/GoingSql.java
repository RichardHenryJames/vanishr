package app.irlaround.api.places;

import java.util.UUID;

/**
 * The one definition of who may see whose "I'm going" entry, as SQL. Aliases: {@code vv} = irl.venue_visits, {@code op} = the owner's
 * irl.user_profiles row (LEFT JOIN), {@code ou} = the owner's irl.users row. Bind {@code :viewer} when the viewer is signed in.
 *
 * <ul>
 *   <li>{@code private} entries are never shown to anyone but the owner (they are only counted);</li>
 *   <li>{@code public} entries are shown to everyone, except when the owner's whole profile is not public (then only to followers);</li>
 *   <li>{@code followers} entries are shown to accepted followers;</li>
 *   <li>people who blocked each other never see one another.</li>
 * </ul>
 */
final class GoingSql {
    /** Entries anyone may see, signed in or not. */
    static final String PUBLIC_ENTRY = "(vv.visibility = 'public' AND coalesce(op.visibility, 'public') = 'public')";

    private GoingSql() { }

    /** True when the viewer is an accepted follower of the entry's owner. Needs :viewer. */
    static final String VIEWER_FOLLOWS_OWNER = "EXISTS (SELECT 1 FROM irl.follows vf WHERE vf.follower_id = :viewer AND vf.followee_id = vv.user_id AND vf.status = 'accepted')";

    /** Condition for "this entry may be shown to the viewer" (the viewer's own entries are handled separately by callers). */
    static String visibleTo(UUID viewer) {
        if (viewer == null) return PUBLIC_ENTRY;
        return "(vv.visibility <> 'private' AND (" + PUBLIC_ENTRY + " OR " + VIEWER_FOLLOWS_OWNER + ") AND NOT EXISTS (SELECT 1 FROM irl.blocks bx "
                + "WHERE (bx.blocker_id = :viewer AND bx.blocked_id = vv.user_id) OR (bx.blocker_id = vv.user_id AND bx.blocked_id = :viewer)))";
    }

    static final String OWNER_JOINS = " JOIN irl.users ou ON ou.id = vv.user_id AND ou.status = 'active' LEFT JOIN irl.user_profiles op ON op.user_id = vv.user_id";
}
