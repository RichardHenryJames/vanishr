package app.irlaround.api.search;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.ingest.Csv;
import org.junit.jupiter.api.Test;

class SearchUnitTest {
    @Test
    void queryTextRemovesPunctuationAndOperators() {
        QueryText q = QueryText.parse("  Stand-up!  Comedy  & (night) | 'x' ; DROP TABLE users;-- % _ \\ ");
        assertEquals("stand up comedy night x drop", q.phrase(), "punctuation is dropped and only the first six words are used");
        assertEquals("stand & up & comedy & night & x & drop:*", q.tsQuery());
        assertFalse(q.tsQuery().contains("'"));
        assertFalse(q.tsQuery().contains(";"));
        assertFalse(q.tsQuery().contains("("));
        assertFalse(q.tsQuery().contains("|"));
        assertFalse(q.tsQuery().contains("!"));
        assertFalse(q.phrase().contains("%"));
        assertFalse(q.phrase().contains("_"));
    }

    @Test
    void lastWordIsAPrefix() {
        assertEquals("bengal:*", QueryText.parse("bengal").tsQuery());
        assertEquals("indie & night:*", QueryText.parse("Indie Night").tsQuery());
    }

    @Test
    void hindiTextSurvives() {
        QueryText q = QueryText.parse("कविता महफ़िल");
        assertEquals(2, q.tokens().size());
        assertEquals("कविता & महफ़िल:*", q.tsQuery());
        assertEquals("बेंगलुरु", QueryText.parse("बेंगलुरु!").phrase());
    }

    @Test
    void emptyAndSymbolOnlyQueriesAreEmpty() {
        assertTrue(QueryText.parse(null).isEmpty());
        assertTrue(QueryText.parse("   ").isEmpty());
        assertTrue(QueryText.parse("%%% ___ ;;; ---").isEmpty());
        assertTrue(QueryText.parse("😀😀").isEmpty());
    }

    @Test
    void longQueriesAreBounded() {
        QueryText q = QueryText.parse("word ".repeat(500));
        assertTrue(q.tokens().size() <= 6);
        assertTrue(q.phrase().length() <= QueryText.MAX_LENGTH);
        assertEquals(30, QueryText.parse("a".repeat(500)).phrase().length());
    }

    @Test
    void bboxParsesAndValidates() {
        Bbox box = Bbox.parse("77.4,12.8,77.8,13.1");
        assertEquals(77.4, box.west());
        assertEquals(13.1, box.north());
        assertEquals(null, Bbox.parse(null));
        assertThrows(ApiException.class, () -> Bbox.parse("1,2,3"));
        assertThrows(ApiException.class, () -> Bbox.parse("a,b,c,d"));
        assertThrows(ApiException.class, () -> Bbox.parse("78,12,77,13"));
        assertThrows(ApiException.class, () -> Bbox.parse("77,14,78,13"));
        assertThrows(ApiException.class, () -> Bbox.parse("-181,12,77,13"));
        assertThrows(ApiException.class, () -> Bbox.parse("77,12,78,91"));
        assertThrows(ApiException.class, () -> Bbox.parse("NaN,12,78,13"));
    }

    @Test
    void keysetCursorRoundTripsAndRejectsGarbage() {
        UUID id = UUID.randomUUID();
        Keyset.Key key = Keyset.decode(Keyset.encode(0.4375, id));
        assertEquals(0.4375, key.value());
        assertEquals(id, key.id());
        assertEquals(null, Keyset.decode(null));
        assertThrows(ApiException.class, () -> Keyset.decode("not-a-cursor"));
        assertThrows(ApiException.class, () -> Keyset.decode(java.util.Base64.getUrlEncoder().encodeToString("k|abc|x".getBytes())));
    }

    @Test
    void csvHandlesQuotesBomAndEmbeddedNewlines() {
        List<List<String>> rows = Csv.parse("\uFEFFtitle,description\r\n\"Hello, world\",\"line one\nline two\"\r\n\"say \"\"hi\"\"\",plain\r\n\r\nlast,row");
        assertEquals(4, rows.size());
        assertEquals(List.of("title", "description"), rows.get(0));
        assertEquals(List.of("Hello, world", "line one\nline two"), rows.get(1));
        assertEquals(List.of("say \"hi\"", "plain"), rows.get(2));
        assertEquals(List.of("last", "row"), rows.get(3));
        assertTrue(Csv.parse("").isEmpty());
        assertEquals(List.of(List.of("a", "", "c")), Csv.parse("a,,c"));
    }
}
