package app.irlaround.api.notifications;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.AppNotification;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class NotificationsController {
    public record ReadInput(List<UUID> ids, Boolean all) { }

    private final NotificationsService notifications;

    public NotificationsController(NotificationsService notifications) {
        this.notifications = notifications;
    }

    @GetMapping("/v1/notifications")
    public ResponseEntity<Page<AppNotification>> list(@RequestParam(defaultValue = "false") boolean unread,
                                                      @RequestParam(required = false) String cursor,
                                                      @RequestParam(required = false) Integer limit) {
        UUID me = Viewer.require();
        Page<AppNotification> page = notifications.list(me, unread, cursor, limit);
        return ResponseEntity.ok().header("X-Unread-Count", Long.toString(notifications.unreadCount(me)))
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(page);
    }

    @GetMapping("/v1/notifications/unread-count")
    public ResponseEntity<Map<String, Long>> unreadCount() {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .body(Map.of("count", notifications.unreadCount(Viewer.require())));
    }

    @PostMapping("/v1/notifications/read")
    public ResponseEntity<Void> read(@RequestBody ReadInput input) {
        notifications.markRead(Viewer.require(), input.ids(), Boolean.TRUE.equals(input.all()));
        return ResponseEntity.noContent().build();
    }
}
