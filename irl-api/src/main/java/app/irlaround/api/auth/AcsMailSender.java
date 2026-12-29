package app.irlaround.api.auth;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import app.irlaround.api.net.HttpTransport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Azure Communication Services email over HTTPS with HMAC-signed requests (pay per message). The key, the address and the code are
 * never logged. {@code irl.mail.from} is the verified sender address, e.g. DoNotReply@&lt;domain&gt;.azurecomm.net.
 */
public class AcsMailSender implements MailSender {
    static final String PATH = "/emails:send?api-version=2023-03-31";
    private static final DateTimeFormatter HTTP_DATE = DateTimeFormatter.ofPattern("EEE, dd MMM yyyy HH:mm:ss 'GMT'", Locale.US).withZone(ZoneOffset.UTC);

    private final HttpTransport http;
    private final ObjectMapper json;
    private final Clock clock;
    private final String endpoint;
    private final String host;
    private final byte[] key;
    private final String from;

    public AcsMailSender(HttpTransport http, ObjectMapper json, Clock clock, String endpoint, String accessKey, String from) {
        if (endpoint == null || !endpoint.startsWith("https://")) throw new IllegalStateException("irl.mail.acs-endpoint must be the https endpoint of the resource");
        if (accessKey == null || accessKey.isBlank()) throw new IllegalStateException("irl.mail.acs-access-key is required for the acs mail provider");
        if (from == null || from.isBlank()) throw new IllegalStateException("irl.mail.from is required for the acs mail provider");
        this.http = http;
        this.json = json;
        this.clock = clock;
        this.endpoint = endpoint.strip().replaceAll("/+$", "");
        this.host = URI.create(this.endpoint).getHost();
        this.key = Base64.getDecoder().decode(accessKey.strip());
        this.from = from.strip();
    }

    @Override
    public void sendLoginCode(String toEmail, String code) {
        LoginCodeEmail email = LoginCodeEmail.of(code);
        String body;
        try {
            body = json.writeValueAsString(Map.of(
                    "senderAddress", from,
                    "content", Map.of("subject", email.subject(), "plainText", email.text(), "html", email.html()),
                    "recipients", Map.of("to", List.of(Map.of("address", toEmail)))));
        } catch (JsonProcessingException e) {
            throw new MailDeliveryException("The email could not be built");
        }
        try {
            HttpTransport.Response response = http.postJson(endpoint + PATH, signedHeaders(body), body);
            if (!response.ok()) throw new MailDeliveryException("The email provider answered with status " + response.status());
        } catch (IOException e) {
            throw new MailDeliveryException("The email provider could not be reached");
        }
    }

    Map<String, String> signedHeaders(String body) {
        try {
            String date = HTTP_DATE.format(clock.instant());
            String hash = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(body.getBytes(StandardCharsets.UTF_8)));
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            String signature = Base64.getEncoder().encodeToString(mac.doFinal(("POST\n" + PATH + "\n" + date + ";" + host + ";" + hash).getBytes(StandardCharsets.UTF_8)));
            return Map.of("x-ms-date", date, "x-ms-content-sha256", hash,
                    "Authorization", "HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=" + signature);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
