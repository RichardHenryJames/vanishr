package app.irlaround.api.media;

/**
 * SQL conditions for rows whose card shows a real picture rather than a representative stand-in. They follow irl.event_cover and
 * irl.venue_cover without the stock fallback, which is never real. Each takes the table's alias in the surrounding query.
 */
public final class RealPhotos {
    private RealPhotos() { }

    public static String event(String e) {
        return real("coalesce(" + e + ".cover_media_id, (SELECT rv.cover_media_id FROM irl.venues rv WHERE rv.id = " + e + ".venue_id), "
                + visitorPhoto(e + ".venue_id") + ")");
    }

    public static String venue(String v) {
        return real("coalesce(" + v + ".cover_media_id, " + visitorPhoto(v + ".id") + ")");
    }

    /** For rows whose only picture of their own is {@code <alias>.cover_media_id} (communities, collections). */
    public static String ownCover(String alias) {
        return real(alias + ".cover_media_id");
    }

    /**
     * {@link #venue} for picking candidates in one city ({@code :city}): the id list lets the planner start from the few places that
     * have a picture instead of checking every place in the city.
     */
    public static String venueInCity(String v) {
        return v + ".id IN (SELECT pv.id FROM irl.venues pv WHERE pv.city_id = :city AND pv.status = 'active' AND pv.cover_media_id IS NOT NULL "
                + "UNION SELECT vp.venue_id FROM irl.venue_photos vp WHERE vp.status = 'visible') AND " + venue(v);
    }

    private static String visitorPhoto(String venueId) {
        return "(SELECT p.media_id FROM irl.venue_photos p WHERE p.venue_id = " + venueId + " AND p.status = 'visible' ORDER BY p.created_at, p.media_id LIMIT 1)";
    }

    private static String real(String media) {
        return "EXISTS (SELECT 1 FROM irl.media_assets rm WHERE rm.id = " + media + " AND rm.status = 'ready' AND NOT rm.stock)";
    }
}
