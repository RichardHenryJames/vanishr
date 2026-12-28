package app.irlaround.api.feed;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Geo;
import app.irlaround.api.events.Windows;

/**
 * The documented, explainable ranking (docs/irl/API.md "Ranking"). Pure: no database, no clock, no randomness.
 *
 * <pre>
 * score = 0.30 interest + 0.25 proximity + 0.20 timing + 0.15 popularity + 0.10 freshness            (signed in)
 * score =                 0.35 proximity + 0.30 timing + 0.25 popularity + 0.10 freshness            (anonymous)
 * </pre>
 */
public final class Ranker {
    public static final double W_INTEREST = 0.30, W_PROXIMITY = 0.25, W_TIMING = 0.20, W_POPULARITY = 0.15, W_FRESHNESS = 0.10;
    public static final double A_PROXIMITY = 0.35, A_TIMING = 0.30, A_POPULARITY = 0.25, A_FRESHNESS = 0.10;
    private static final double POPULARITY_CAP = Math.log(1 + 200);

    private Ranker() { }

    /** Everything the score needs about one event. {@code startsAt} is null for undated curated suggestions. */
    public record Candidate(UUID id, String categoryId, List<String> extraCategoryIds, Instant startsAt, Double lat, Double lng, int saves, int interested,
                            int going, int shares, Instant publishedAt, int friends) { }

    /**
     * @param interestLabels category id to the name (in the request language) of the user's interest in it; empty for anonymous viewers
     * @param recentCategories categories the user saved or attended in the last 60 days
     * @param lat user position or null (never stored)
     */
    public record Profile(boolean signedIn, Map<String, String> interestLabels, Set<String> recentCategories, Double lat, Double lng) {
        public static Profile anonymous(Double lat, Double lng) {
            return new Profile(false, Map.of(), Set.of(), lat, lng);
        }
    }

    public record Scored(Candidate candidate, double score, double interest, double proximity, double timing, double popularity, double freshness,
                         List<String> reasons) { }

    // ------------------------------------------------------------------ terms

    /** 1 when the event's category (or an extra one) matches a user interest, 0.4 when it matches a recently saved or attended category, else 0. */
    public static double interest(Candidate c, Profile p) {
        if (!p.signedIn()) return 0;
        if (matches(c, p.interestLabels().keySet())) return 1;
        return matches(c, p.recentCategories()) ? 0.4 : 0;
    }

    private static boolean matches(Candidate c, Set<String> categories) {
        if (categories.isEmpty()) return false;
        if (categories.contains(c.categoryId())) return true;
        return c.extraCategoryIds() != null && c.extraCategoryIds().stream().anyMatch(categories::contains);
    }

    /** exp(-km / 15); 0.5 when the distance is unknown. */
    public static double proximity(Double km) {
        return km == null ? 0.5 : Math.exp(-Math.max(0, km) / 15d);
    }

    /** 1 today, 0.85 within 48 h, 0.7 this weekend (or already under way), then exp(-days / 14). Undated suggestions get a flat 0.3. */
    public static double timing(Instant startsAt, Instant now, ZoneId zone) {
        if (startsAt == null) return 0.3;
        if (Windows.today(now, zone).contains(startsAt)) return 1;
        if (startsAt.isBefore(now)) return 0.7;
        if (Duration.between(now, startsAt).compareTo(Duration.ofHours(48)) <= 0) return 0.85;
        if (Windows.weekend(now, zone).contains(startsAt)) return 0.7;
        double days = Duration.between(now, startsAt).toSeconds() / 86400d;
        return Math.exp(-days / 14d);
    }

    /** min(1, ln(1 + saves + 2 interested + 3 going + 2 shares) / ln(201)). */
    public static double popularity(int saves, int interested, int going, int shares) {
        double raw = Math.max(0, saves) + 2d * Math.max(0, interested) + 3d * Math.max(0, going) + 2d * Math.max(0, shares);
        return Math.min(1, Math.log(1 + raw) / POPULARITY_CAP);
    }

    /** 1 when published less than three days ago, falling linearly to 0 at thirty days. */
    public static double freshness(Instant publishedAt, Instant now) {
        if (publishedAt == null) return 0;
        double days = Duration.between(publishedAt, now).toSeconds() / 86400d;
        if (days < 3) return 1;
        return Math.max(0, 1 - (days - 3) / 27d);
    }

    // ------------------------------------------------------------------ scoring

    public static Scored score(Candidate c, Profile p, Instant now, ZoneId zone, String lang) {
        Double km = distanceKm(c, p);
        double interest = interest(c, p);
        double proximity = proximity(km);
        double timing = timing(c.startsAt(), now, zone);
        double popularity = popularity(c.saves(), c.interested(), c.going(), c.shares());
        double freshness = freshness(c.publishedAt(), now);
        boolean in = p.signedIn();
        double score = (in ? W_INTEREST : 0) * interest + (in ? W_PROXIMITY : A_PROXIMITY) * proximity + (in ? W_TIMING : A_TIMING) * timing
                + (in ? W_POPULARITY : A_POPULARITY) * popularity + (in ? W_FRESHNESS : A_FRESHNESS) * freshness;
        return new Scored(c, score, interest, proximity, timing, popularity, freshness, reasons(c, p, in, km, interest, proximity, timing, popularity, freshness, now, zone, lang));
    }

    /** Best first; ties go to the earlier start, then the id, so a page boundary never reshuffles. */
    public static List<Scored> rank(List<Candidate> candidates, Profile p, Instant now, ZoneId zone, String lang) {
        List<Scored> scored = new ArrayList<>(candidates.size());
        for (Candidate c : candidates) scored.add(score(c, p, now, zone, lang));
        scored.sort(Comparator.comparingDouble(Scored::score).reversed()
                .thenComparing(s -> s.candidate().startsAt(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(s -> s.candidate().id()));
        return scored;
    }

    private static Double distanceKm(Candidate c, Profile p) {
        if (p.lat() == null || p.lng() == null || c.lat() == null || c.lng() == null) return null;
        return Geo.haversineKm(p.lat(), p.lng(), c.lat(), c.lng());
    }

    // ------------------------------------------------------------------ reasons

    private record Reason(double weight, String text) { }

    private static List<String> reasons(Candidate c, Profile p, boolean in, Double km, double interest, double proximity, double timing, double popularity,
                                        double freshness, Instant now, ZoneId zone, String lang) {
        boolean hi = "hi".equals(lang);
        List<Reason> eligible = new ArrayList<>();
        if (interest >= 1) eligible.add(new Reason(W_INTEREST * interest, interestText(c, p, hi)));
        if (km != null) eligible.add(new Reason((in ? W_PROXIMITY : A_PROXIMITY) * proximity, String.format(Locale.ROOT, hi ? "%.1f किमी दूर" : "%.1f km away", km)));
        String when = timingText(c.startsAt(), now, zone, hi);
        if (when != null) eligible.add(new Reason((in ? W_TIMING : A_TIMING) * timing, when));
        String crowd = crowdText(c, hi);
        if (crowd != null) eligible.add(new Reason((in ? W_POPULARITY : A_POPULARITY) * popularity, crowd));
        if (freshness >= 1) eligible.add(new Reason((in ? W_FRESHNESS : A_FRESHNESS) * freshness, hi ? "अभी जुड़ा है" : "Just added"));
        eligible.sort(Comparator.comparingDouble(Reason::weight).reversed());
        List<String> out = new ArrayList<>(2);
        if (in && c.friends() > 0) out.add(hi ? "आपके फ़ॉलो किए " + c.friends() + " लोगों की दिलचस्पी है"
                : c.friends() == 1 ? "1 person you follow is interested" : c.friends() + " people you follow are interested");
        for (Reason r : eligible) {
            if (out.size() >= 2) break;
            out.add(r.text());
        }
        return List.copyOf(out);
    }

    private static String interestText(Candidate c, Profile p, boolean hi) {
        String label = p.interestLabels().get(c.categoryId());
        if (label == null && c.extraCategoryIds() != null) {
            for (String extra : c.extraCategoryIds()) if ((label = p.interestLabels().get(extra)) != null) break;
        }
        if (label == null) return hi ? "आपकी पसंद से मेल खाता है" : "Matches your interests";
        return hi ? "आपकी पसंद: " + label : "Matches your interest in " + label;
    }

    private static String timingText(Instant startsAt, Instant now, ZoneId zone, boolean hi) {
        if (startsAt == null) return null;
        if (Windows.today(now, zone).contains(startsAt)) return hi ? "आज ही है" : "Happening today";
        if (startsAt.isBefore(now)) return null;
        if (Duration.between(now, startsAt).compareTo(Duration.ofHours(48)) <= 0)
            return Windows.tomorrow(now, zone).contains(startsAt) ? (hi ? "कल है" : "Happening tomorrow") : (hi ? "जल्द ही" : "Coming up soon");
        if (Windows.weekend(now, zone).contains(startsAt)) return hi ? "इस वीकेंड" : "This weekend";
        return null;
    }

    private static String crowdText(Candidate c, boolean hi) {
        if (c.going() > 0) return hi ? c.going() + " लोग जा रहे हैं" : c.going() == 1 ? "1 person is going" : c.going() + " people are going";
        if (c.interested() > 0) return hi ? c.interested() + " लोगों की दिलचस्पी है" : c.interested() == 1 ? "1 person is interested" : c.interested() + " people are interested";
        if (c.saves() > 0) return hi ? c.saves() + " लोगों ने सेव किया" : c.saves() == 1 ? "1 person saved this" : c.saves() + " people saved this";
        return null;
    }
}
