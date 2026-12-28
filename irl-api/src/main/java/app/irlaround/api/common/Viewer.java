package app.irlaround.api.common;

import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Who is calling, and in which language. */
public final class Viewer {
    private Viewer() { }

    /** The authenticated platform user id, set by the bearer filter. */
    public record Principal(UUID userId) {
        @Override public String toString() { return "Principal[redacted]"; }
    }

    public static Optional<UUID> id() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.getPrincipal() instanceof Principal p ? Optional.of(p.userId()) : Optional.empty();
    }

    public static UUID idOrNull() {
        return id().orElse(null);
    }

    public static UUID require() {
        return id().orElseThrow(ApiException::unauthorized);
    }

    /** "hi" or "en", from Accept-Language. */
    public static String lang() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes) {
            HttpServletRequest request = attributes.getRequest();
            String header = request.getHeader("Accept-Language");
            if (header != null && header.toLowerCase(Locale.ROOT).startsWith("hi")) return "hi";
        }
        return "en";
    }
}
