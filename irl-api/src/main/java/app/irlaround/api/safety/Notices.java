package app.irlaround.api.safety;

import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.notify.NotificationService;
import org.springframework.stereotype.Component;

/**
 * Staff-originated notifications in the recipient's language (English or Hindi, written for each language rather than
 * translated word for word). Placeholders: {name}, {note}. A blank note removes its placeholder.
 */
@Component
public class Notices {
    private record Text(String title, String body) { }

    private record Pair(Text en, Text hi) { }

    private static final Map<String, Pair> MESSAGES = Map.ofEntries(
            Map.entry("event_approved", new Pair(
                    new Text("Your event is live", "\u201C{name}\u201D has been approved and everyone can see it now."),
                    new Text("आपका इवेंट लाइव हो गया है", "\u201C{name}\u201D मंज़ूर हो गया है और अब सबको दिखेगा।"))),
            Map.entry("event_rejected", new Pair(
                    new Text("Your event wasn't approved", "\u201C{name}\u201D couldn't be published. {note}"),
                    new Text("आपका इवेंट मंज़ूर नहीं हुआ", "\u201C{name}\u201D प्रकाशित नहीं हो सका। {note}"))),
            Map.entry("event_removed", new Pair(
                    new Text("Your event was taken down", "\u201C{name}\u201D didn't follow our community guidelines. {note}"),
                    new Text("आपका इवेंट हटा दिया गया है", "\u201C{name}\u201D हमारे कम्युनिटी नियमों के अनुसार नहीं था। {note}"))),
            Map.entry("organizer_verified", new Pair(
                    new Text("{name} is verified", "Your organizer profile is verified. New events from it now go live without waiting for review."),
                    new Text("{name} वेरिफ़ाई हो गया है", "आपकी आयोजक प्रोफ़ाइल वेरिफ़ाई हो गई है। अब इससे बने नए इवेंट बिना इंतज़ार के सीधे लाइव होंगे।"))),
            Map.entry("organizer_rejected", new Pair(
                    new Text("Verification wasn't approved", "We couldn't verify {name} this time. {note}"),
                    new Text("वेरिफ़िकेशन मंज़ूर नहीं हुआ", "इस बार हम {name} को वेरिफ़ाई नहीं कर सके। {note}"))),
            Map.entry("community_approved", new Pair(
                    new Text("Your community is live", "\u201C{name}\u201D is now open for people to find and join."),
                    new Text("आपकी कम्युनिटी शुरू हो गई है", "\u201C{name}\u201D अब सबको दिखेगी और लोग इससे जुड़ सकेंगे।"))),
            Map.entry("warning", new Pair(
                    new Text("A note about our community rules", "A moderator looked at something you shared and it doesn't follow the community guidelines. {note}"),
                    new Text("कम्युनिटी नियमों पर एक सूचना", "एक मॉडरेटर ने आपकी साझा की हुई चीज़ देखी, जो कम्युनिटी के नियमों के अनुसार नहीं है। {note}"))),
            Map.entry("content_removed", new Pair(
                    new Text("We removed something you posted", "It didn't follow the community guidelines. {note}"),
                    new Text("आपकी एक पोस्ट हटा दी गई है", "वह कम्युनिटी के नियमों के अनुसार नहीं थी। {note}"))),
            Map.entry("plan_cancelled", new Pair(
                    new Text("A plan was cancelled", "\u201C{name}\u201D was cancelled by a moderator."),
                    new Text("एक प्लान रद्द कर दिया गया", "\u201C{name}\u201D को एक मॉडरेटर ने रद्द कर दिया।"))),
            Map.entry("content_hidden", new Pair(
                    new Text("Something you posted is hidden for now", "Several people reported it, so nobody can see it until it has been checked."),
                    new Text("आपकी एक पोस्ट फ़िलहाल छिपा दी गई है", "कई लोगों ने इसकी शिकायत की है, इसलिए जाँच होने तक यह किसी को नहीं दिखेगी।"))),
            Map.entry("admin_hidden", new Pair(
                    new Text("Hidden after reports", "Something reported was hidden automatically. Review it in the admin queue."),
                    new Text("रिपोर्ट के बाद छिपाया गया", "शिकायतें मिलने पर कुछ सामग्री अपने-आप छिपा दी गई है। एडमिन सूची में देख लीजिए।"))),
            Map.entry("admin_urgent", new Pair(
                    new Text("Urgent report", "Sexual content or an underage user was reported. Please check it soon."),
                    new Text("ज़रूरी रिपोर्ट", "अश्लील सामग्री या किसी नाबालिग के होने की शिकायत आई है। जल्द देख लीजिए।"))),
            Map.entry("report_actioned", new Pair(
                    new Text("Thanks for your report", "We looked into it and took action. We can't share details about the people involved."),
                    new Text("रिपोर्ट के लिए शुक्रिया", "हमने इसे देखा और कार्रवाई की है। इसमें शामिल लोगों की जानकारी हम साझा नहीं कर सकते।"))));

    private final Db db;
    private final NotificationService notifications;

    public Notices(Db db, NotificationService notifications) {
        this.db = db;
        this.notifications = notifications;
    }

    /** @param key message key above; @param type the notification type stored in the database */
    public boolean send(UUID user, String type, String key, String name, String note, TargetRef target, String dedupe) {
        if (user == null) return false;
        Pair pair = MESSAGES.get(key);
        if (pair == null) throw new IllegalArgumentException("Unknown notice " + key);
        String locale = db.one("SELECT locale FROM irl.users WHERE id = :u", Db.p("u", user), (rs, i) -> rs.getString("locale")).orElse("en");
        Text text = locale.startsWith("hi") ? pair.hi() : pair.en();
        return notifications.create(user, type, fill(text.title(), name, note), fill(text.body(), name, note), null, target, dedupe);
    }

    static String fill(String template, String name, String note) {
        String safeName = name == null ? "" : name;
        String safeNote = note == null ? "" : note.strip();
        return template.replace("{name}", safeName).replace("{note}", safeNote).strip();
    }
}
