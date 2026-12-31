package app.irlaround.api.importer;

import java.util.UUID;
import app.irlaround.api.admin.Staff;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.importer.AdminSources.SourceInput;
import app.irlaround.api.importer.AdminSources.SourceRun;
import app.irlaround.api.model.Dtos.EventSourceRow;
import app.irlaround.api.model.Dtos.ImportResult;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** /v1/admin/sources and /v1/admin/imports/csv for moderators and admins. */
@RestController
@ChangesPublicContent
public class ImporterController {
    private final Staff staff;
    private final AdminSources sources;
    private final CsvImporter importer;

    public ImporterController(Staff staff, AdminSources sources, CsvImporter importer) {
        this.staff = staff;
        this.sources = sources;
        this.importer = importer;
    }

    @GetMapping("/v1/admin/sources")
    public Cursors.Page<EventSourceRow> list(@RequestParam(required = false) String kind, @RequestParam(required = false) Boolean enabled,
                                             @RequestParam(required = false) String permission, @RequestParam(required = false) String cursor,
                                             @RequestParam(required = false) Integer limit) {
        staff.staff();
        return sources.list(kind, enabled, permission, cursor, limit);
    }

    @GetMapping("/v1/admin/sources/{id}")
    public EventSourceRow one(@PathVariable UUID id) {
        staff.staff();
        return sources.one(id);
    }

    @GetMapping("/v1/admin/sources/{id}/runs")
    public Cursors.Page<SourceRun> runs(@PathVariable UUID id, @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.staff();
        return sources.runs(id, cursor, limit);
    }

    @PostMapping("/v1/admin/sources")
    @ResponseStatus(HttpStatus.CREATED)
    public EventSourceRow create(@RequestBody SourceInput input) {
        return sources.create(staff.staff(), input);
    }

    @PatchMapping("/v1/admin/sources/{id}")
    public EventSourceRow update(@PathVariable UUID id, @RequestBody SourceInput input) {
        return sources.update(staff.staff(), id, input);
    }

    @DeleteMapping("/v1/admin/sources/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        sources.delete(staff.staff(), id);
    }

    @PostMapping(value = "/v1/admin/imports/csv", consumes = {"text/csv", "text/plain", "application/octet-stream"})
    public ImportResult importCsv(@RequestParam UUID sourceId, @RequestParam UUID cityId, @RequestParam(defaultValue = "false") boolean dryRun,
                                  @RequestBody byte[] body) {
        UUID actor = staff.staff();
        return importer.run(actor, staff.isAdmin(actor), sourceId, cityId, dryRun, body);
    }
}
