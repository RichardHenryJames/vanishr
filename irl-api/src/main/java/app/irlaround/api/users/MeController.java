package app.irlaround.api.users;

import java.util.Map;
import app.irlaround.api.common.ApiErrorHandler;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.Me;
import app.irlaround.api.model.Dtos.Preferences;
import app.irlaround.api.model.Dtos.ReferralInfo;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in user's own account. Every response is private and uncached. */
@RestController
@RequestMapping("/v1/me")
public class MeController {
    private final MeService service;
    private final MeDeletion deletion;
    private final MeExport export;

    public MeController(MeService service, MeDeletion deletion, MeExport export) {
        this.service = service;
        this.deletion = deletion;
        this.export = export;
    }

    @GetMapping
    ResponseEntity<Me> me() {
        return privateJson(service.me(Viewer.require()));
    }

    @PatchMapping
    ResponseEntity<Me> patch(@RequestBody JsonNode body) {
        return privateJson(service.patch(Viewer.require(), body));
    }

    @PutMapping("/interests")
    ResponseEntity<Me> interests(@RequestBody JsonNode body) {
        return privateJson(service.setInterests(Viewer.require(), body));
    }

    @GetMapping("/preferences")
    ResponseEntity<Preferences> preferences() {
        return privateJson(service.preferences(Viewer.require()));
    }

    @PutMapping("/preferences")
    ResponseEntity<Preferences> setPreferences(@RequestBody JsonNode body) {
        return privateJson(service.setPreferences(Viewer.require(), body));
    }

    @PostMapping("/push-tokens")
    ResponseEntity<Void> addPushToken(@RequestBody JsonNode body) {
        service.addPushToken(Viewer.require(), body);
        return ResponseEntity.noContent().header(HttpHeaders.CACHE_CONTROL, "no-store").build();
    }

    @DeleteMapping("/push-tokens/{token}")
    ResponseEntity<Void> removePushToken(@PathVariable String token) {
        service.removePushToken(Viewer.require(), token);
        return ResponseEntity.noContent().header(HttpHeaders.CACHE_CONTROL, "no-store").build();
    }

    @GetMapping("/referral")
    ResponseEntity<ReferralInfo> referral() {
        return privateJson(service.referral(Viewer.require()));
    }

    @DeleteMapping
    ResponseEntity<Void> delete(@RequestBody JsonNode body) {
        if (body == null || !body.isObject() || !body.path("confirm").isTextual() || !body.get("confirm").asText().equals("DELETE"))
            throw ApiException.invalid("confirm", "Send {\"confirm\":\"DELETE\"} to delete your account.");
        deletion.delete(Viewer.require());
        return ResponseEntity.noContent().header(HttpHeaders.CACHE_CONTROL, "no-store").build();
    }

    @GetMapping("/export")
    ResponseEntity<Map<String, Object>> export() {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"irl-around-my-data.json\"")
                .header(HttpHeaders.VARY, "Authorization, Accept-Language").body(export.export(Viewer.require()));
    }

    @ExceptionHandler(MeService.FieldConflict.class)
    ResponseEntity<Map<String, Object>> conflict(MeService.FieldConflict e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(ApiErrorHandler.body("conflict", e.getMessage(), Map.of(e.field(), e.getMessage())));
    }

    private static <T> ResponseEntity<T> privateJson(T body) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .header(HttpHeaders.VARY, "Authorization, Accept-Language").body(body);
    }
}
