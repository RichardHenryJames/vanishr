package app.irlaround.api.events;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Server-generated notification text in English and Hindi (Hindi is written natively, not translated word for word). */
public final class Words {
    private Words() { }

    public static String lang(String locale) {
        return locale != null && locale.toLowerCase(Locale.ROOT).startsWith("hi") ? "hi" : "en";
    }

    public static String changedTitle(String lang, String title) {
        return "hi".equals(lang) ? "बदलाव: " + title : "Update: " + title;
    }

    public static String changedBody(String lang) {
        return "hi".equals(lang) ? "इसका समय या जगह बदल गई है। नई जानकारी देख लीजिए।" : "The time or place has changed. Check the new details.";
    }

    public static String cancelledTitle(String lang, String title) {
        return "hi".equals(lang) ? "रद्द हुआ: " + title : "Cancelled: " + title;
    }

    public static String cancelledBody(String lang, String reason) {
        if (reason != null && !reason.isBlank()) return reason.length() > 200 ? reason.substring(0, 200) : reason;
        return "hi".equals(lang) ? "आयोजक ने इसे रद्द कर दिया है।" : "The organiser has cancelled this event.";
    }

    public static String inviteTitle(String lang, String inviter) {
        return "hi".equals(lang) ? inviter + " ने आपको बुलाया है" : inviter + " invited you";
    }

    public static String announcementTitle(String organizer, String title) {
        return organizer + ": " + title;
    }

    public static String reminderTitle(String lang, String kind, String title) {
        if ("two_hours".equals(kind)) return "hi".equals(lang) ? "जल्द शुरू होगा: " + title : "Starting soon: " + title;
        return "hi".equals(lang) ? title + " नज़दीक आ रहा है" : title + " is coming up";
    }

    /** The date is written the way the event's country writes it (for example en-IN or hi-IN). */
    public static String reminderBody(String lang, String country, Instant startsAt, String zone, String place) {
        Locale locale = Locale.of("hi".equals(lang) ? "hi" : "en", country == null ? "" : country.strip());
        String when = DateTimeFormatter.ofPattern("EEE d MMM, h:mm a", locale).withZone(ZoneId.of(zone)).format(startsAt);
        String line = "hi".equals(lang) ? when + " को शुरू" : "Starts " + when;
        return place == null || place.isBlank() ? line : line + " · " + place;
    }
}
