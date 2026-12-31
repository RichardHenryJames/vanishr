package app.irlaround.api.admin;

import java.util.UUID;
import app.irlaround.api.admin.AdminFeatured.FeaturedInput;
import app.irlaround.api.admin.AdminFeatured.FeaturedPatch;
import app.irlaround.api.admin.AdminFeatured.FeaturedSlot;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.model.Dtos.AdminEventRow;
import app.irlaround.api.model.Dtos.DuplicateGroup;
import com.fasterxml.jackson.databind.JsonNode;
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

/** Events, featured slots and duplicates under /v1/admin. Moderators and admins. */
@RestController
@ChangesPublicContent
public class AdminEventsController {
    /** reason is required for reject, optional elsewhere. */
    public record ReasonInput(String reason) { }

    public record MergeInput(UUID intoId) { }

    private final Staff staff;
    private final AdminEvents events;
    private final AdminFeatured featured;
    private final AdminDuplicates duplicates;

    public AdminEventsController(Staff staff, AdminEvents events, AdminFeatured featured, AdminDuplicates duplicates) {
        this.staff = staff;
        this.events = events;
        this.featured = featured;
        this.duplicates = duplicates;
    }

    @GetMapping("/v1/admin/events")
    public Cursors.Page<AdminEventRow> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                            @RequestParam(required = false) String city, @RequestParam(required = false) String source,
                                            @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.staff();
        return events.list(status, q, city, source, cursor, limit);
    }

    @PostMapping("/v1/admin/events/{id}/approve")
    public AdminEventRow approve(@PathVariable UUID id, @RequestBody(required = false) ReasonInput input) {
        return events.approve(staff.staff(), id, input == null ? null : input.reason());
    }

    @PostMapping("/v1/admin/events/{id}/reject")
    public AdminEventRow reject(@PathVariable UUID id, @RequestBody ReasonInput input) {
        return events.reject(staff.staff(), id, input.reason());
    }

    @PostMapping("/v1/admin/events/{id}/remove")
    public AdminEventRow remove(@PathVariable UUID id, @RequestBody(required = false) ReasonInput input) {
        return events.remove(staff.staff(), id, input == null ? null : input.reason());
    }

    @PostMapping("/v1/admin/events/{id}/restore")
    public AdminEventRow restore(@PathVariable UUID id, @RequestBody(required = false) ReasonInput input) {
        return events.restore(staff.staff(), id, input == null ? null : input.reason());
    }

    @PatchMapping("/v1/admin/events/{id}")
    public AdminEventRow patch(@PathVariable UUID id, @RequestBody JsonNode body) {
        return events.patch(staff.staff(), id, body);
    }

    @GetMapping("/v1/admin/featured")
    public Cursors.Page<FeaturedSlot> featured(@RequestParam(required = false) String city, @RequestParam(required = false) Boolean active,
                                               @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.staff();
        return featured.list(city, active, cursor, limit);
    }

    @PostMapping("/v1/admin/featured")
    @ResponseStatus(HttpStatus.CREATED)
    public FeaturedSlot createFeatured(@RequestBody FeaturedInput input) {
        return featured.create(staff.staff(), input);
    }

    @PatchMapping("/v1/admin/featured/{id}")
    public FeaturedSlot updateFeatured(@PathVariable UUID id, @RequestBody FeaturedPatch patch) {
        return featured.update(staff.staff(), id, patch);
    }

    @DeleteMapping("/v1/admin/featured/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteFeatured(@PathVariable UUID id) {
        featured.delete(staff.staff(), id);
    }

    @GetMapping("/v1/admin/duplicates")
    public Cursors.Page<DuplicateGroup> duplicates(@RequestParam(required = false) String city, @RequestParam(required = false) String cursor,
                                                   @RequestParam(required = false) Integer limit) {
        staff.staff();
        return duplicates.list(city, cursor, limit);
    }

    @PostMapping("/v1/admin/events/{id}/merge")
    public AdminEventRow merge(@PathVariable UUID id, @RequestBody MergeInput input) {
        return duplicates.merge(staff.staff(), id, input.intoId());
    }
}
