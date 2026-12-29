package app.irlaround.api.places;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/** Words for going notifications, written separately in English and Hindi (not translated word for word). */
final class GoingTexts {
    private static final String[] HI_DAYS = {"सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार", "रविवार"};
    private static final String[] EN_DAYS = {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"};
    private static final String[] HI_MONTHS = {"जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्तूबर", "नवंबर", "दिसंबर"};
    private static final String[] EN_MONTHS = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};

    private GoingTexts() { }

    /** "today", "tomorrow", "on Saturday" or "on Sat 3 Jan"; in Hindi "आज", "कल", "शनिवार को" or "3 जनवरी (शनिवार) को". */
    static String when(String lang, LocalDate date, LocalDate today) {
        long days = ChronoUnit.DAYS.between(today, date);
        DayOfWeek weekday = date.getDayOfWeek();
        boolean hindi = "hi".equals(lang);
        if (days == 0) return hindi ? "आज" : "today";
        if (days == 1) return hindi ? "कल" : "tomorrow";
        int day = weekday.getValue() - 1;
        if (days < 7) return hindi ? HI_DAYS[day] + " को" : "on " + EN_DAYS[day];
        return hindi ? date.getDayOfMonth() + " " + HI_MONTHS[date.getMonthValue() - 1] + " (" + HI_DAYS[day] + ") को"
                : "on " + EN_DAYS[day].substring(0, 3) + " " + date.getDayOfMonth() + " " + EN_MONTHS[date.getMonthValue() - 1];
    }

    static String friendTitle(String lang, String person, String place, String when) {
        return "hi".equals(lang) ? person + " का " + when + " " + place + " जाने का प्लान है" : person + " is going to " + place + " " + when;
    }

    static String friendBody(String lang) {
        return "hi".equals(lang) ? "और कौन-कौन जा रहा है, देखिए।" : "See who else is going.";
    }

    static String matchTitle(String lang, String person, String place, String when) {
        return "hi".equals(lang) ? "आप और " + person + " दोनों " + when + " " + place + " जा रहे हैं"
                : "You and " + person + " are both going to " + place + " " + when;
    }

    static String matchBody(String lang) {
        return "hi".equals(lang) ? "क्यों न साथ चलने का प्लान बना लें?" : "Make it a plan?";
    }
}
