package app.irlaround.api.messaging;

import java.util.UUID;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.messaging.MessagingService.SendInput;
import app.irlaround.api.model.Dtos.Conversation;
import app.irlaround.api.model.Dtos.Message;
import app.irlaround.api.model.Dtos.Messages;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MessagingController {
    public record DmInput(UUID userId) { }

    public record ReadInput(Long lastMessageId) { }

    public record MuteInput(Boolean muted) { }

    private final MessagingService messaging;

    public MessagingController(MessagingService messaging) {
        this.messaging = messaging;
    }

    @GetMapping("/v1/conversations")
    public ResponseEntity<Page<Conversation>> list(@RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(messaging.list(Viewer.require(), cursor, limit));
    }

    @GetMapping("/v1/conversations/unread-count")
    public ResponseEntity<MessagingService.UnreadCount> unreadCount() {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(messaging.unread(Viewer.require()));
    }

    @GetMapping("/v1/conversations/{id}")
    public ResponseEntity<Conversation> one(@PathVariable UUID id) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(messaging.get(Viewer.require(), id));
    }

    @PostMapping("/v1/conversations/dm")
    public Conversation dm(@RequestBody DmInput input) {
        return messaging.dm(Viewer.require(), input.userId());
    }

    @GetMapping("/v1/events/{id}/conversation")
    public Conversation event(@PathVariable UUID id) {
        return messaging.open(Viewer.require(), "event", id);
    }

    @GetMapping("/v1/plans/{id}/conversation")
    public Conversation plan(@PathVariable UUID id) {
        return messaging.open(Viewer.require(), "plan", id);
    }

    @GetMapping("/v1/communities/{id}/conversation")
    public Conversation community(@PathVariable UUID id) {
        return messaging.open(Viewer.require(), "community", id);
    }

    @GetMapping("/v1/conversations/{id}/messages")
    public ResponseEntity<Messages> messages(@PathVariable UUID id, @RequestParam(required = false) Long before, @RequestParam(required = false) Long after,
                                             @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(messaging.messages(Viewer.require(), id, before, after, limit));
    }

    @PostMapping("/v1/conversations/{id}/messages")
    public ResponseEntity<Message> send(@PathVariable UUID id, @RequestBody SendInput input) {
        return ResponseEntity.status(HttpStatus.CREATED).body(messaging.send(Viewer.require(), id, input));
    }

    @PostMapping("/v1/conversations/{id}/read")
    public ResponseEntity<Void> read(@PathVariable UUID id, @RequestBody ReadInput input) {
        messaging.read(Viewer.require(), id, input.lastMessageId());
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/v1/conversations/{id}/mute")
    public ResponseEntity<Void> mute(@PathVariable UUID id, @RequestBody MuteInput input) {
        messaging.mute(Viewer.require(), id, Boolean.TRUE.equals(input.muted()));
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/v1/conversations/{id}/messages/{messageId}")
    public ResponseEntity<Void> delete(@PathVariable UUID id, @PathVariable long messageId) {
        messaging.delete(Viewer.require(), id, messageId);
        return ResponseEntity.noContent().build();
    }
}
