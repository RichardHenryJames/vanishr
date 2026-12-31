package app.irlaround.api.safety;

import java.util.UUID;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Idempotency;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.safety.ReportService.ReportInput;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** POST /v1/reports: any signed-in user. 204 on success; the same target twice while open is 409 duplicate. */
@RestController
@ChangesPublicContent // enough reports hide an item at once
public class ReportsController {
    /** Stored so an Idempotency-Key replay returns the same empty success. */
    public record Ack(boolean ok) { }

    private final ReportService reports;
    private final Idempotency idempotency;

    public ReportsController(ReportService reports, Idempotency idempotency) {
        this.reports = reports;
        this.idempotency = idempotency;
    }

    @PostMapping("/v1/reports")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(@RequestBody ReportInput input, @RequestHeader(name = "Idempotency-Key", required = false) String key) {
        UUID user = Viewer.require();
        idempotency.run(user, "reports", key, Ack.class, () -> {
            reports.file(user, input);
            return new Ack(true);
        });
    }
}
