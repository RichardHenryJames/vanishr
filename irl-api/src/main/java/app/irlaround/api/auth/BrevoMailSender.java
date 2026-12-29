package app.irlaround.api.auth;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import app.irlaround.api.net.HttpTransport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Brevo transactional email over HTTPS (free tier: 300 a day). The key, the address and the code are never logged. */
public class BrevoMailSender implements MailSender {
    static final String ENDPOINT = "https://api.brevo.com/v3/smtp/email";
    private static final Pattern NAMED = Pattern.compile("^\\s*\"?([^<\"]*?)\"?\\s*<([^<>\\s]+@[^<>\\s]+)>\\s*$");

    private final HttpTransport http;
    private final ObjectMapper json;
    private final String apiKey;
    private final String senderName;
    private final String senderEmail;

    public BrevoMailSender(HttpTransport http, ObjectMapper json, String apiKey, String from) {
        if (apiKey == null || apiKey.isBlank()) throw new IllegalStateException("irl.mail.brevo-api-key is required for the brevo mail provider");
        if (from == null || from.isBlank()) throw new IllegalStateException("irl.mail.from is required for the brevo mail provider");
        this.http = http;
        this.json = json;
        this.apiKey = apiKey.strip();
        Matcher named = NAMED.matcher(from);
        if (named.matches()) {
            this.senderName = named.group(1).isBlank() ? "IRL Around" : named.group(1).strip();
            this.senderEmail = named.group(2);
        } else {
            this.senderName = "IRL Around";
            this.senderEmail = from.strip();
        }
    }

    @Override
    public void sendLoginCode(String toEmail, String code) {
        LoginCodeEmail email = LoginCodeEmail.of(code);
        String body;
        try {
            body = json.writeValueAsString(Map.of(
                    "sender", Map.of("name", senderName, "email", senderEmail),
                    "to", List.of(Map.of("email", toEmail)),
                    "subject", email.subject(), "textContent", email.text(), "htmlContent", email.html()));
        } catch (JsonProcessingException e) {
            throw new MailDeliveryException("The email could not be built");
        }
        try {
            HttpTransport.Response response = http.postJson(ENDPOINT, Map.of("api-key", apiKey, "accept", "application/json"), body);
            if (!response.ok()) throw new MailDeliveryException("The email provider answered with status " + response.status());
        } catch (IOException e) {
            throw new MailDeliveryException("The email provider could not be reached");
        }
    }
}
