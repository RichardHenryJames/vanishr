package app.irlaround.api.search;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import app.irlaround.api.common.Text;

/**
 * A user's search text made safe for PostgreSQL: lower-cased, punctuation removed (letters, digits and combining marks of any script
 * survive, so Hindi works), at most six words of 30 characters. Nothing from the text is ever concatenated into SQL as is; the tsquery
 * string only ever contains letters, digits and the operators this class adds.
 */
public final class QueryText {
    public static final int MAX_LENGTH = 80;
    private static final int MAX_TOKENS = 6;
    private static final int MAX_TOKEN = 30;
    private static final QueryText EMPTY = new QueryText(List.of());

    private final List<String> tokens;

    private QueryText(List<String> tokens) {
        this.tokens = tokens;
    }

    public static QueryText parse(String raw) {
        String cleaned = Text.clean(raw);
        if (cleaned == null) return EMPTY;
        if (cleaned.length() > MAX_LENGTH * 4) cleaned = cleaned.substring(0, MAX_LENGTH * 4);
        String folded = Normalizer.normalize(cleaned, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}\\p{M}]+", " ").strip();
        if (folded.isEmpty()) return EMPTY;
        List<String> tokens = new ArrayList<>();
        int length = 0;
        for (String token : folded.split(" ")) {
            if (token.isEmpty()) continue;
            if (token.length() > MAX_TOKEN) token = token.substring(0, MAX_TOKEN);
            if (length + token.length() > MAX_LENGTH || tokens.size() >= MAX_TOKENS) break;
            tokens.add(token);
            length += token.length() + 1;
        }
        return tokens.isEmpty() ? EMPTY : new QueryText(List.copyOf(tokens));
    }

    public boolean isEmpty() {
        return tokens.isEmpty();
    }

    public List<String> tokens() {
        return tokens;
    }

    /** The cleaned words joined by single spaces (used for trigram similarity and for storing history). */
    public String phrase() {
        return String.join(" ", tokens);
    }

    /** "bar & ang:*": every word must match, the last one as a prefix so results appear while typing. */
    public String tsQuery() {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < tokens.size(); i++) {
            if (i > 0) out.append(" & ");
            out.append(tokens.get(i));
            if (i == tokens.size() - 1) out.append(":*");
        }
        return out.toString();
    }

    /** Matches when a word hits the weighted tsvector or the name is similar enough (typo tolerance, pg_trgm threshold 0.3). */
    public static String matches(String searchColumn, String nameColumn) {
        return "(" + searchColumn + " @@ to_tsquery('simple', :tsq) OR " + nameColumn + " % :phrase)";
    }

    /** Text rank plus name similarity: a higher number is a better match. */
    public static String score(String searchColumn, String nameColumn) {
        return "(ts_rank(" + searchColumn + ", to_tsquery('simple', :tsq)) + similarity(" + nameColumn + ", :phrase))";
    }
}
