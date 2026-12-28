package app.irlaround.api.notifications;

import java.util.UUID;
import app.irlaround.api.model.Dtos.TargetRef;

/** Builders for the target a notification opens. Clients resolve the route from kind, id, citySlug and slug. */
public final class Targets {
    private Targets() { }

    public static TargetRef none() {
        return new TargetRef("none", null, null, null, null);
    }

    public static TargetRef plan(UUID id) {
        return new TargetRef("plan", id, null, null, null);
    }

    public static TargetRef community(UUID id, String citySlug, String slug) {
        return new TargetRef("community", id, citySlug, slug, null);
    }

    public static TargetRef user(UUID id, String username) {
        return new TargetRef("user", id, null, null, username);
    }

    public static TargetRef event(UUID id, String citySlug, String slug) {
        return new TargetRef("event", id, citySlug, slug, null);
    }

    public static TargetRef conversation(UUID id) {
        return new TargetRef("conversation", id, null, null, null);
    }
}
