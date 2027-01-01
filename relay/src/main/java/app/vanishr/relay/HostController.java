package app.vanishr.relay;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class HostController {
    @GetMapping("/health")
    Map<String, String> health() { return Map.of("status", "up"); }
}
