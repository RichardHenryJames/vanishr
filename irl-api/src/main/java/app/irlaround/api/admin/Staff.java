package app.irlaround.api.admin;

import java.util.UUID;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.security.Accounts;
import org.springframework.stereotype.Component;

/** Role checks for /v1/admin/**. The role is read from the database (through Accounts) on every call, never from the token. */
@Component
public class Staff {
    private final Accounts accounts;

    public Staff(Accounts accounts) {
        this.accounts = accounts;
    }

    /** Moderator or admin; 401 when anonymous, 403 otherwise. */
    public UUID staff() {
        UUID user = Viewer.require();
        accounts.requireStaff(user);
        return user;
    }

    /** Admin only. */
    public UUID admin() {
        UUID user = Viewer.require();
        accounts.requireAdmin(user);
        return user;
    }

    public boolean isAdmin(UUID user) {
        return "admin".equals(accounts.role(user));
    }
}
