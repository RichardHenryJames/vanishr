package app.irlaround.api.places.osm;

import java.util.Map;

/** What one city's import did. {@code skipped} maps a reason (no_name, not_a_place, closed_or_private, outside_area ...) to a count;
 *  {@code matched} counts curated or admin venues that were recognised as the same place and linked instead of added again. */
public record ImportSummary(String city, boolean dryRun, int elements, Map<String, Integer> skipped, int duplicates, int cappedOut, int selected,
                            int created, int updated, int unchanged, int protectedEdits, int adminHidden, int otherCity, int reappeared,
                            int missedOnce, int hiddenMissing, int keptInUse, boolean missingCheckSkipped, int matched, Map<String, Integer> perType) {

    public int skippedTotal() {
        return skipped.values().stream().mapToInt(Integer::intValue).sum() + adminHidden + otherCity;
    }

    @Override
    public String toString() {
        return (dryRun ? "[dry run] " : "") + city + ": " + elements + " OSM objects -> " + selected + " places (created " + created + ", updated " + updated
                + ", unchanged " + unchanged + ", protected edits " + protectedEdits + ", reappeared " + reappeared + ", matched existing " + matched
                + "); skipped " + skippedTotal() + " "
                + skipped + (adminHidden > 0 ? " admin-hidden " + adminHidden : "") + (otherCity > 0 ? " other-city " + otherCity : "")
                + ", duplicates " + duplicates + ", over cap " + cappedOut + "; missing: counted " + missedOnce + ", hidden " + hiddenMissing
                + ", kept (in use) " + keptInUse + (missingCheckSkipped ? " [missing check skipped: dataset looks partial]" : "");
    }
}
