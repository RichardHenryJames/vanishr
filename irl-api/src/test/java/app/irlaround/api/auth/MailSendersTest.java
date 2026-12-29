package app.irlaround.api.auth;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.coretest.MutableClock;
import app.irlaround.api.coretest.ScriptedHttp;
import app.irlaround.api.net.HttpTransport;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The email senders: what Brevo is sent, what the console sender keeps, which one is chosen, and that the dev endpoint cannot exist in production. */
class MailSendersTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ADDRESS = "private.person@test.invalid";
    private static final String KEY = "xkeysib-test-api-key-0000";

    // ------------------------------------------------------------------ Brevo

    @Test
    void brevoGetsOneBilingualMessageWithTheCode() throws Exception {
        ScriptedHttp http = ScriptedHttp.always(201, "{\"messageId\":\"x\"}");
        new BrevoMailSender(http, JSON, KEY, "IRL Around <login@irl.test>").sendLoginCode(ADDRESS, "123456");
        assertEquals(1, http.calls.size());
        var call = http.calls.get(0);
        assertEquals("POST", call.method());
        assertEquals("https://api.brevo.com/v3/smtp/email", call.url());
        assertEquals(KEY, call.headers().get("api-key"));
        JsonNode body = JSON.readTree(call.body());
        assertEquals("login@irl.test", body.at("/sender/email").asText());
        assertEquals("IRL Around", body.at("/sender/name").asText());
        assertEquals(ADDRESS, body.at("/to/0/email").asText());
        assertEquals(1, body.get("to").size());
        assertTrue(body.get("subject").asText().contains("Your IRL Around code is 123456"));
        assertTrue(body.get("textContent").asText().contains("Your IRL Around code is 123456"));
        assertTrue(body.get("textContent").asText().contains("आपका IRL Around कोड 123456 है"), "the Hindi half is written, not transliterated");
        assertTrue(body.get("htmlContent").asText().contains("123456"));
    }

    @Test
    void aPlainSenderAddressIsAccepted() throws Exception {
        ScriptedHttp http = ScriptedHttp.always(201, "{}");
        new BrevoMailSender(http, JSON, KEY, "login@irl.test").sendLoginCode(ADDRESS, "654321");
        JsonNode body = JSON.readTree(http.calls.get(0).body());
        assertEquals("login@irl.test", body.at("/sender/email").asText());
        assertEquals("IRL Around", body.at("/sender/name").asText());
    }

    @Test
    void brevoFailuresNameOnlyAStatusNeverTheAddressTheCodeOrTheKey() {
        for (var http : List.of(ScriptedHttp.always(401, "{\"message\":\"Key not found " + KEY + " for " + ADDRESS + "\"}"),
                ScriptedHttp.always(500, "boom 123456"), new ScriptedHttp(call -> { throw new IOException("connect failed " + ADDRESS + " " + KEY); }))) {
            var failure = assertThrows(MailSender.MailDeliveryException.class,
                    () -> new BrevoMailSender(http, JSON, KEY, "login@irl.test").sendLoginCode(ADDRESS, "123456"));
            for (String secret : List.of(ADDRESS, "private.person", "123456", KEY))
                assertFalse(String.valueOf(failure.getMessage()).contains(secret), failure.getMessage());
        }
    }

    @Test
    void brevoNeedsAKeyAndASender() {
        assertThrows(IllegalStateException.class, () -> new BrevoMailSender(ScriptedHttp.always(200, "{}"), JSON, " ", "login@irl.test"));
        assertThrows(IllegalStateException.class, () -> new BrevoMailSender(ScriptedHttp.always(200, "{}"), JSON, KEY, ""));
    }

    @Test
    void sendersNeverLogTheAddressTheCodeOrTheKey() {
        ch.qos.logback.classic.Logger root = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> captured = new ListAppender<>();
        captured.start();
        Level before = root.getLevel();
        root.setLevel(Level.ALL);
        root.addAppender(captured);
        try {
            new ConsoleMailSender(Clock.systemUTC()).sendLoginCode(ADDRESS, "123456");
            new BrevoMailSender(ScriptedHttp.always(201, "{}"), JSON, KEY, "login@irl.test").sendLoginCode(ADDRESS, "123456");
            try {
                new BrevoMailSender(ScriptedHttp.always(500, "{}"), JSON, KEY, "login@irl.test").sendLoginCode(ADDRESS, "123456");
            } catch (MailSender.MailDeliveryException expected) {
                // the controller logs this message; it is checked above to be free of secrets
            }
        } finally {
            root.detachAppender(captured);
            root.setLevel(before);
        }
        for (ILoggingEvent event : captured.list)
            for (String secret : List.of(ADDRESS, "private.person", "123456", KEY))
                assertFalse(event.getFormattedMessage().contains(secret), event.getLoggerName() + " logged a secret");
    }

    // ------------------------------------------------------------------ console

    @Test
    void theConsoleSenderKeepsTheLatestCodePerAddressCaseInsensitively() {
        ConsoleMailSender console = new ConsoleMailSender(new MutableClock(Instant.parse("2026-12-28T10:00:00Z")));
        console.sendLoginCode("A@Test.invalid", "111111");
        console.sendLoginCode("a@test.invalid", "222222");
        assertEquals("222222", console.latest(" A@TEST.invalid ").orElseThrow().code());
        assertEquals(Instant.parse("2026-12-28T10:00:00Z"), console.latest("a@test.invalid").orElseThrow().at());
        assertTrue(console.latest("b@test.invalid").isEmpty());
        assertTrue(console.latest(null).isEmpty());
        assertEquals("Sent[redacted]", console.latest("a@test.invalid").orElseThrow().toString());
    }

    @Test
    void theConsoleBufferIsBounded() {
        ConsoleMailSender console = new ConsoleMailSender(Clock.systemUTC());
        for (int i = 0; i < ConsoleMailSender.CAPACITY + 50; i++) console.sendLoginCode("user" + i + "@test.invalid", "000000");
        assertEquals(ConsoleMailSender.CAPACITY, console.size());
        assertTrue(console.latest("user0@test.invalid").isEmpty(), "the oldest was evicted");
        assertTrue(console.latest("user" + (ConsoleMailSender.CAPACITY + 49) + "@test.invalid").isPresent());
    }

    // ------------------------------------------------------------------ choosing a sender

    @EnableConfigurationProperties(IrlProperties.class)
    static class Properties { }

    private ApplicationContextRunner runner() {
        return new ApplicationContextRunner().withUserConfiguration(Properties.class, MailConfig.class)
                .withBean(HttpTransport.class, () -> ScriptedHttp.always(200, "{}")).withBean(ObjectMapper.class, ObjectMapper::new)
                .withBean(Clock.class, Clock::systemUTC);
    }

    @Test
    void theProviderSettingPicksTheSender() {
        runner().withPropertyValues("irl.mail.provider=console").run(context -> assertInstanceOf(ConsoleMailSender.class, context.getBean(MailSender.class)));
        runner().withPropertyValues("irl.mail.provider=BREVO", "irl.mail.brevo-api-key=" + KEY, "irl.mail.from=login@irl.test")
                .run(context -> assertInstanceOf(BrevoMailSender.class, context.getBean(MailSender.class)));
        runner().withPropertyValues("irl.mail.provider=none").run(context -> assertFalse(context.getBean(MailSender.class).enabled()));
        runner().run(context -> assertFalse(context.getBean(MailSender.class).enabled(), "unset means none"));
    }

    @Test
    void aBrokenProviderSettingStopsTheApplication() {
        runner().withPropertyValues("irl.mail.provider=brevo").run(context -> assertTrue(context.getStartupFailure() != null));
        runner().withPropertyValues("irl.mail.provider=carrier-pigeon").run(context -> assertTrue(context.getStartupFailure() != null));
    }

    @Test
    void theDevelopmentEndpointExistsOnlyWithTheConsoleSenderOutsideProduction() {
        ApplicationContextRunner dev = new ApplicationContextRunner().withUserConfiguration(DevMailController.class)
                .withBean(MailSender.class, () -> new ConsoleMailSender(Clock.systemUTC()));
        dev.withPropertyValues("irl.mail.provider=console").run(context -> assertEquals(1, context.getBeansOfType(DevMailController.class).size()));
        dev.withPropertyValues("irl.mail.provider=console", "irl.production=false").run(context -> assertEquals(1, context.getBeansOfType(DevMailController.class).size()));
        dev.withPropertyValues("irl.mail.provider=console", "irl.production=true").run(context -> assertEquals(0, context.getBeansOfType(DevMailController.class).size()));
        dev.withPropertyValues("irl.mail.provider=console", "irl.production=TRUE ").run(context -> assertEquals(0, context.getBeansOfType(DevMailController.class).size()));
        dev.withPropertyValues("irl.mail.provider=brevo").run(context -> assertEquals(0, context.getBeansOfType(DevMailController.class).size()));
        dev.withPropertyValues("irl.mail.provider=none").run(context -> assertEquals(0, context.getBeansOfType(DevMailController.class).size()));
        dev.run(context -> assertEquals(0, context.getBeansOfType(DevMailController.class).size()));
    }
}
