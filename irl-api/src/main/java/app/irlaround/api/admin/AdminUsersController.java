package app.irlaround.api.admin;

import java.util.UUID;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.model.Dtos.AdminUserRow;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ChangesPublicContent
public class AdminUsersController {
    public record ReasonInput(String reason) { }

    public record RoleInput(String role) { }

    private final Staff staff;
    private final AdminUsers users;

    public AdminUsersController(Staff staff, AdminUsers users) {
        this.staff = staff;
        this.users = users;
    }

    @GetMapping("/v1/admin/users")
    public Cursors.Page<AdminUserRow> list(@RequestParam(required = false) String q, @RequestParam(required = false) String status,
                                           @RequestParam(required = false) String role, @RequestParam(required = false) String cursor,
                                           @RequestParam(required = false) Integer limit) {
        return users.list(staff.staff(), q, status, role, cursor, limit);
    }

    @PostMapping("/v1/admin/users/{id}/suspend")
    public AdminUserRow suspend(@PathVariable UUID id, @RequestBody ReasonInput input) {
        return users.suspend(staff.staff(), id, input.reason());
    }

    @PostMapping("/v1/admin/users/{id}/restore")
    public AdminUserRow restore(@PathVariable UUID id, @RequestBody(required = false) ReasonInput input) {
        return users.restore(staff.staff(), id, input == null ? null : input.reason());
    }

    @PutMapping("/v1/admin/users/{id}/role")
    public AdminUserRow role(@PathVariable UUID id, @RequestBody RoleInput input) {
        return users.changeRole(staff.admin(), id, input.role());
    }
}
