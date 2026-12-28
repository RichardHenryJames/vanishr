package app.irlaround.api.places;

import java.util.Map;

/** Section titles and subtitles, written separately in English and Hindi. */
final class SectionText {
    private static final Map<String, String[]> EN = Map.of(
            "friends-going-out", new String[]{"Friends are going out", "Places the people you follow are heading to this week"},
            "going-this-weekend", new String[]{"Going out this weekend", "Where people are heading from Friday to Sunday"},
            "your-plans-out", new String[]{"Your plans", "Places you said you are going to"},
            "popular-hangouts", new String[]{"Popular hangouts", "Loved places to meet, eat and unwind"},
            "cafes-near-you", new String[]{"Cafes to try", "Good spots for a coffee and a catch-up"},
            "restaurants-near-you", new String[]{"Restaurants to try", "Places to eat out with friends"},
            "parks-and-outdoors", new String[]{"Parks and outdoors", "Gardens, lakes and viewpoints"},
            "nightlife-spots", new String[]{"Nightlife spots", "Bars, pubs and breweries"});
    private static final Map<String, String[]> EN_NEAR = Map.of(
            "cafes-near-you", new String[]{"Cafes near you", "Good spots for a coffee and a catch-up"},
            "restaurants-near-you", new String[]{"Restaurants near you", "Places to eat out with friends"},
            "parks-and-outdoors", new String[]{"Parks and outdoors", "Gardens, lakes and viewpoints"},
            "nightlife-spots", new String[]{"Nightlife spots", "Bars, pubs and breweries"});
    private static final Map<String, String[]> HI = Map.of(
            "friends-going-out", new String[]{"दोस्त बाहर जा रहे हैं", "आप जिन्हें फ़ॉलो करते हैं, वे इस हफ़्ते इन जगहों पर जा रहे हैं"},
            "going-this-weekend", new String[]{"इस वीकेंड कहाँ जा रहे हैं लोग", "शुक्रवार से रविवार तक लोग इन जगहों पर जा रहे हैं"},
            "your-plans-out", new String[]{"आपके प्लान", "जहाँ आपने जाने का मन बनाया है"},
            "popular-hangouts", new String[]{"मशहूर ठिकाने", "मिलने, खाने और सुकून के लिए पसंदीदा जगहें"},
            "cafes-near-you", new String[]{"आज़माने लायक कैफ़े", "कॉफ़ी और गपशप के लिए अच्छी जगहें"},
            "restaurants-near-you", new String[]{"आज़माने लायक रेस्तरां", "दोस्तों के साथ बाहर खाने की जगहें"},
            "parks-and-outdoors", new String[]{"पार्क और खुली हवा", "बाग़-बगीचे, झीलें और व्यू पॉइंट"},
            "nightlife-spots", new String[]{"रात की रौनक", "बार, पब और ब्रुअरी"});
    private static final Map<String, String[]> HI_NEAR = Map.of(
            "cafes-near-you", new String[]{"आपके पास के कैफ़े", "कॉफ़ी और गपशप के लिए अच्छी जगहें"},
            "restaurants-near-you", new String[]{"आपके पास के रेस्तरां", "दोस्तों के साथ बाहर खाने की जगहें"});

    private SectionText() { }

    /** {title, subtitle}. The "near you" wording is only used when the places were really ordered by distance. */
    static String[] of(String id, String lang, boolean nearYou) {
        boolean hindi = "hi".equals(lang);
        if (nearYou) {
            String[] near = (hindi ? HI_NEAR : EN_NEAR).get(id);
            if (near != null) return near;
        }
        return (hindi ? HI : EN).get(id);
    }
}
