package app.irlaround.api;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The production guard: a safe configuration starts, every unsafe one is refused with the names (never the values) of what is wrong. */
class IrlStartupGuardTest {
    private static final String SECRET = "this-secret-is-definitely-32-bytes-or-more";
    private static final String BREVO_KEY = "xkeysib-do-not-print-this";

    @TempDir Path media;

    private Map<String, String> production() {
        Map<String, String> values = new LinkedHashMap<>();
        values.put("irl.production", "true");
        values.put("irl.jwt.secret", SECRET);
        values.put("irl.mail.provider", "brevo");
        values.put("irl.mail.brevo-api-key", BREVO_KEY);
        values.put("irl.mail.from", "IRL Around <login@irl.example>");
        values.put("irl.cors.allowed-origins", "https://irl.example,https://www.irl.example");
        values.put("irl.web-base-url", "https://irl.example");
        values.put("irl.api-base-url", "https://api.irl.example");
        values.put("irl.demo-data.enabled", "false");
        values.put("irl.media.directory", media.toString());
        return values;
    }

    private static IrlProperties bind(Map<String, String> values) {
        return new Binder(new MapConfigurationPropertySource(values)).bind("irl", IrlProperties.class).orElseThrow(() -> new AssertionError("nothing bound"));
    }

    private List<String> problems(Map<String, String> values) {
        return IrlStartupGuard.problems(bind(values));
    }

    private Map<String, String> with(String key, String value) {
        Map<String, String> values = production();
        values.put(key, value);
        return values;
    }

    private void assertOneProblem(Map<String, String> values, String setting) {
        List<String> problems = problems(values);
        assertEquals(1, problems.size(), problems.toString());
        assertTrue(problems.get(0).contains(setting), problems.get(0));
    }

    @Test
    void aSafeProductionConfigurationHasNoProblems() {
        assertEquals(List.of(), problems(production()));
        IrlStartupGuard.verify(bind(production()));
    }

    @Test
    void theJwtSecretMustBeAtLeast32Bytes() {
        assertOneProblem(with("irl.jwt.secret", "x".repeat(31)), "irl.jwt.secret");
        assertOneProblem(with("irl.jwt.secret", ""), "irl.jwt.secret");
        assertEquals(List.of(), problems(with("irl.jwt.secret", "x".repeat(32))));
        assertOneProblem(with("irl.jwt.secret", "é".repeat(15)), "irl.jwt.secret");
        assertEquals(List.of(), problems(with("irl.jwt.secret", "é".repeat(16))), "the limit is in bytes, not characters");
    }

    @Test
    void onlyARealMailProviderIsAllowed() {
        for (String provider : List.of("console", "none", "", "CONSOLE", "smtp-of-doom")) assertOneProblem(with("irl.mail.provider", provider), "irl.mail.provider");
        Map<String, String> unset = production();
        unset.remove("irl.mail.provider");
        assertOneProblem(unset, "irl.mail.provider");
        assertEquals(List.of(), problems(with("irl.mail.provider", " Brevo ")));
    }

    @Test
    void brevoNeedsItsKeyAndASender() {
        assertOneProblem(with("irl.mail.brevo-api-key", ""), "irl.mail.brevo-api-key");
        assertOneProblem(with("irl.mail.from", " "), "irl.mail.from");
    }

    @Test
    void corsOriginsMustBeListedAndHttps() {
        assertOneProblem(with("irl.cors.allowed-origins", ""), "irl.cors.allowed-origins");
        assertOneProblem(with("irl.cors.allowed-origins", "http://irl.example"), "irl.cors.allowed-origins");
        assertOneProblem(with("irl.cors.allowed-origins", "https://irl.example,http://localhost:3000"), "irl.cors.allowed-origins");
        Map<String, String> unset = production();
        unset.remove("irl.cors.allowed-origins");
        assertOneProblem(unset, "irl.cors.allowed-origins");
    }

    @Test
    void theBaseUrlsMustBeHttps() {
        assertOneProblem(with("irl.web-base-url", "http://irl.example"), "irl.web-base-url");
        assertOneProblem(with("irl.api-base-url", "http://api.irl.example"), "irl.api-base-url");
        Map<String, String> defaults = production();
        defaults.remove("irl.web-base-url");
        defaults.remove("irl.api-base-url");
        assertEquals(2, problems(defaults).size(), "the localhost defaults are not acceptable in production");
        for (String loopback : List.of("https://localhost", "https://LOCALHOST:8443", "https://127.0.0.1", "https://[::1]:8443", "https://", "https://bad host")) {
            assertOneProblem(with("irl.web-base-url", loopback), "irl.web-base-url");
            assertOneProblem(with("irl.api-base-url", loopback), "irl.api-base-url");
        }
    }

    @Test
    void demoDataMustBeOff() {
        assertOneProblem(with("irl.demo-data.enabled", "true"), "irl.demo-data.enabled");
    }

    @Test
    void theMediaDirectoryMustBeWritable() throws IOException {
        Path file = Files.createFile(media.resolve("not-a-directory"));
        assertOneProblem(with("irl.media.directory", file.resolve("inside").toString()), "irl.media.directory");
        Path created = media.resolve("created/on/demand");
        assertEquals(List.of(), problems(with("irl.media.directory", created.toString())));
        assertTrue(Files.isDirectory(created));
        try (var leftovers = Files.list(created)) {
            assertEquals(0, leftovers.count(), "the write probe cleans up after itself");
        }
    }

    @Test
    void everyProblemIsReportedTogetherAndNoValueIsEverPrinted() {
        Map<String, String> bad = production();
        bad.put("irl.jwt.secret", "short-secret-value");
        bad.put("irl.mail.provider", "console");
        bad.put("irl.cors.allowed-origins", "http://insecure-origin.example");
        bad.put("irl.web-base-url", "http://insecure-web.example");
        bad.put("irl.api-base-url", "http://insecure-api.example");
        bad.put("irl.demo-data.enabled", "true");
        IllegalStateException refused = assertThrows(IllegalStateException.class, () -> IrlStartupGuard.verify(bind(bad)));
        String message = refused.getMessage();
        for (String setting : List.of("irl.jwt.secret", "irl.mail.provider", "irl.cors.allowed-origins", "irl.web-base-url", "irl.api-base-url", "irl.demo-data.enabled"))
            assertTrue(message.contains(setting), setting + " missing from: " + message);
        for (String value : List.of("short-secret-value", "insecure-origin", "insecure-web", "insecure-api", BREVO_KEY, SECRET, "login@irl.example"))
            assertFalse(message.contains(value), "the message printed a configured value: " + value);
        assertTrue(message.contains("ENVIRONMENT.md"));
    }

    @Test
    void storeReviewAccessNeedsBothSettingsAndASixDigitCodeInAnyMode() {
        for (String production : List.of("true", "false")) {
            Map<String, String> onlyEmail = with("irl.review.email", "reviewer@irl.example");
            onlyEmail.put("irl.production", production);
            assertOneProblem(onlyEmail, "irl.review.code");
            Map<String, String> onlyCode = with("irl.review.code", "135790");
            onlyCode.put("irl.production", production);
            assertOneProblem(onlyCode, "irl.review.email");
            for (String code : List.of("12345", "1234567", "12345a", "١٢٣٤٥٦")) {
                Map<String, String> bad = with("irl.review.email", "reviewer@irl.example");
                bad.put("irl.review.code", code);
                bad.put("irl.production", production);
                assertOneProblem(bad, "irl.review.code");
            }
        }
        Map<String, String> notAnAddress = with("irl.review.email", "reviewer");
        notAnAddress.put("irl.review.code", "135790");
        assertOneProblem(notAnAddress, "irl.review.email");

        Map<String, String> both = with("irl.review.email", "reviewer@irl.example");
        both.put("irl.review.code", "135790");
        assertEquals(List.of(), problems(both), "allowed in production while a review runs");

        Map<String, String> half = with("irl.review.code", "135790");
        half.put("irl.production", "false");
        String message = assertThrows(IllegalStateException.class, () -> IrlStartupGuard.verify(bind(half))).getMessage();
        assertTrue(message.startsWith("IRL Around refuses to start: "), message);
        assertFalse(message.contains("135790"), message);
    }

    @Test
    void nothingElseIsCheckedOutsideProduction() {
        Map<String, String> sloppy = new LinkedHashMap<>();
        sloppy.put("irl.production", "false");
        sloppy.put("irl.mail.provider", "console");
        sloppy.put("irl.demo-data.enabled", "true");
        assertEquals(List.of(), problems(sloppy));
        assertEquals(List.of(), IrlStartupGuard.problems(bind(Map.of("irl.enabled", "true"))), "production defaults to false");
    }

    // ------------------------------------------------------------------ as a real startup check

    private ApplicationContextRunner runner() {
        return new ApplicationContextRunner().withUserConfiguration(IrlStartupGuard.class);
    }

    private static String chain(Throwable failure) {
        StringBuilder messages = new StringBuilder();
        for (Throwable t = failure; t != null; t = t.getCause()) messages.append(t.getMessage()).append(" | ");
        return messages.toString();
    }

    @Test
    void anUnsafeProductionApplicationDoesNotStart() {
        Map<String, String> bad = production();
        bad.put("irl.mail.provider", "console");
        runner().withPropertyValues(bad.entrySet().stream().map(e -> e.getKey() + "=" + e.getValue()).toArray(String[]::new)).run(context -> {
            assertNotNull(context.getStartupFailure(), "the application must refuse to start");
            assertTrue(chain(context.getStartupFailure()).contains("refuses to start in production"), chain(context.getStartupFailure()));
            assertTrue(chain(context.getStartupFailure()).contains("irl.mail.provider"));
        });
    }

    @Test
    void theRealApplicationRefusesToStartBeforeTouchingTheDatabase() {
        var application = new org.springframework.boot.builder.SpringApplicationBuilder(app.irlaround.dev.IrlDevApplication.class)
                .web(org.springframework.boot.WebApplicationType.NONE).profiles("irldev")
                .properties("irl.production=true", "irl.mail.provider=console", "irl.jwt.secret=short", "irl.demo-data.enabled=true",
                        "irl.media.directory=" + media, "spring.datasource.url=jdbc:postgresql://127.0.0.1:1/never");
        RuntimeException failure = assertThrows(RuntimeException.class, application::run);
        String messages = chain(failure);
        assertTrue(messages.contains("refuses to start in production"), messages);
        assertTrue(messages.contains("irl.jwt.secret") && messages.contains("irl.mail.provider") && messages.contains("irl.demo-data.enabled"), messages);
    }

    @Test
    void aSafeProductionApplicationAndAnyDevelopmentApplicationStart() {
        runner().withPropertyValues(production().entrySet().stream().map(e -> e.getKey() + "=" + e.getValue()).toArray(String[]::new))
                .run(context -> assertEquals(null, context.getStartupFailure()));
        runner().withPropertyValues("irl.production=false", "irl.mail.provider=console", "irl.demo-data.enabled=true")
                .run(context -> assertEquals(null, context.getStartupFailure()));
        runner().run(context -> assertEquals(null, context.getStartupFailure()));
    }
}
