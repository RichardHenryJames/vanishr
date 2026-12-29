package app.irlaround.api.auth;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The rules for generated usernames and display names. */
class UsernamesTest {
    @Test
    void namesAreFoldedToTheAllowedAlphabet() {
        assertEquals("jose.garcia", Usernames.sanitize("José García"));
        assertEquals("o.connor", Usernames.sanitize("O'Connor"));
        assertEquals("a_b.c", Usernames.sanitize("a_b.c"));
        assertEquals("", Usernames.sanitize("आरव शर्मा"));
        assertEquals("", Usernames.sanitize("!!!"));
        assertEquals("", Usernames.sanitize(null));
        assertTrue(Usernames.sanitize("x".repeat(80)).length() <= 30);
    }

    @Test
    void theBaseComesFromTheNameThenTheEmailThenAFallback() {
        assertEquals("mia.rossi", Usernames.base("Mia Rossi", "other@test.invalid"));
        assertEquals("sam.lee", Usernames.base("आरव", "sam.lee+news@test.invalid"));
        assertEquals("member", Usernames.base("आरव", null));
        assertEquals("member", Usernames.base("ab", "a@test.invalid"));
    }

    @Test
    void everyCandidateIsValidAndShortEnough() {
        for (String base : new String[]{"mia.rossi", "x".repeat(30), "member", "abc"}) {
            var candidates = Usernames.candidates(base);
            assertTrue(candidates.size() >= 6);
            for (String candidate : candidates) assertTrue(Usernames.VALID.matcher(candidate).matches(), candidate);
        }
    }

    @Test
    void reservedNamesCannotBeClaimed() {
        for (String name : new String[]{"admin", "support", "irlaround", "deleted_ab12cd34", "deleted.x"}) assertTrue(Usernames.reserved(name), name);
        assertFalse(Usernames.reserved("mia.rossi"));
    }

    @Test
    void displayNamesComeFromTheProviderOrTheEmail() {
        assertEquals("Mia Rossi", AuthService.displayName("  Mia   Rossi ", null));
        assertEquals("Mia Rossi", AuthService.displayName(null, "mia.rossi+promo@test.invalid"));
        assertEquals("Mia Rossi", AuthService.displayName("", "MIA_ROSSI@test.invalid"));
        assertEquals("New member", AuthService.displayName(null, null));
        assertEquals("New member", AuthService.displayName(" ", "@test.invalid"));
        assertEquals(60, AuthService.displayName("a".repeat(100), null).length());
    }
}
