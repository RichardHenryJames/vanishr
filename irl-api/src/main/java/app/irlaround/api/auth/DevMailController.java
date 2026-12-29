package app.irlaround.api.auth;

import java.util.Map;
import app.irlaround.api.common.ApiException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Development and end-to-end tests read the sign-in code here instead of opening a mailbox. The bean exists only when the console
 * mail sender is selected and irl.production is not true, so it cannot be reached in production.
 */
@RestController
@ConditionalOnExpression("'${irl.mail.provider:none}'.trim().toLowerCase() == 'console' and '${irl.production:false}'.trim().toLowerCase() != 'true'")
public class DevMailController {
    private final MailSender mail;

    public DevMailController(MailSender mail) {
        this.mail = mail;
    }

    @GetMapping("/v1/dev/last-email-code")
    ResponseEntity<Map<String, String>> lastCode(@RequestParam String email) {
        if (!(mail instanceof ConsoleMailSender console)) throw ApiException.notFound();
        var sent = console.latest(email).orElseThrow(ApiException::notFound);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("code", sent.code(), "sentAt", sent.at().toString()));
    }
}
