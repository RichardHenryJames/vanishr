package app.irlaround.api.safety;

import java.util.UUID;
import app.irlaround.api.admin.Staff;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.model.Dtos.AdminReport;
import app.irlaround.api.safety.ReportResolution.ResolveInput;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The moderation queue for moderators and admins. */
@RestController
@ChangesPublicContent
public class AdminReportsController {
    private final Staff staff;
    private final ReportQueue queue;
    private final ReportResolution resolution;

    public AdminReportsController(Staff staff, ReportQueue queue, ReportResolution resolution) {
        this.staff = staff;
        this.queue = queue;
        this.resolution = resolution;
    }

    @GetMapping("/v1/admin/reports")
    public Cursors.Page<AdminReport> list(@RequestParam(required = false) String status, @RequestParam(required = false) String targetType,
                                          @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.staff();
        return queue.page(status, targetType, cursor, limit);
    }

    @PostMapping("/v1/admin/reports/{id}/resolve")
    public AdminReport resolve(@PathVariable UUID id, @RequestBody ResolveInput input) {
        UUID actor = staff.staff();
        return resolution.resolve(actor, id, input);
    }
}
