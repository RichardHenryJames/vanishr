package app.irlaround.api;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Text;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.Ordered;
import org.springframework.core.PriorityOrdered;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Refuses to start a production deployment (irl.production=true) that is misconfigured in a way that would be unsafe: a short JWT
 * secret, the console or no mail sender, missing or non-https CORS origins and base URLs, demo data enabled, or an unwritable media
 * directory. Half-configured store-review access is refused in any mode. It runs before any other bean (so before the database
 * migrations) and its message names settings, never values.
 */
@Component
public class IrlStartupGuard implements BeanFactoryPostProcessor, EnvironmentAware, PriorityOrdered {
    private Environment environment;

    @Override
    public void setEnvironment(Environment environment) {
        this.environment = environment;
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }

    @Override
    public void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory) {
        IrlProperties properties = Binder.get(environment).bind("irl", IrlProperties.class).orElse(null);
        if (properties == null) return;
        verify(properties);
    }

    /** @throws IllegalStateException listing every problem of {@link #problems} */
    public static void verify(IrlProperties properties) {
        List<String> problems = problems(properties);
        if (!problems.isEmpty())
            throw new IllegalStateException("IRL Around refuses to start" + (properties.production() ? " in production: " : ": ")
                    + String.join("; ", problems) + ". See docs/irl/ENVIRONMENT.md.");
    }

    /** Store-review settings are checked always, everything else only when irl.production is true. Messages never contain configured values. */
    public static List<String> problems(IrlProperties p) {
        List<String> problems = new ArrayList<>(reviewProblems(p.review()));
        if (!p.production()) return problems;
        if (p.jwt().secret().getBytes(StandardCharsets.UTF_8).length < 32) problems.add("irl.jwt.secret (IRL_JWT_SECRET) must be at least 32 bytes");
        String provider = p.mail().provider().strip().toLowerCase(Locale.ROOT);
        if (provider.isEmpty() || provider.equals("none") || provider.equals("console"))
            problems.add("irl.mail.provider (IRL_MAIL_PROVIDER) must be a real provider such as acs or brevo, not console or none");
        else if (!provider.equals("brevo") && !provider.equals("acs")) problems.add("irl.mail.provider (IRL_MAIL_PROVIDER) is not a known provider");
        else {
            if (provider.equals("brevo") && p.mail().brevoApiKey().isBlank()) problems.add("irl.mail.brevo-api-key (IRL_MAIL_BREVO_API_KEY) is required for brevo");
            if (provider.equals("acs") && (p.mail().acsEndpoint().isBlank() || p.mail().acsAccessKey().isBlank()))
                problems.add("irl.mail.acs-endpoint and irl.mail.acs-access-key (IRL_MAIL_ACS_ENDPOINT, IRL_MAIL_ACS_ACCESS_KEY) are required for acs");
            if (p.mail().from().isBlank()) problems.add("irl.mail.from (IRL_MAIL_FROM) is required");
        }
        List<String> origins = p.cors().allowedOrigins().stream().map(String::strip).filter(o -> !o.isEmpty()).toList();
        if (origins.isEmpty()) problems.add("irl.cors.allowed-origins (IRL_CORS_ORIGINS) must list the web origins");
        else if (origins.stream().anyMatch(o -> !o.startsWith("https://"))) problems.add("irl.cors.allowed-origins (IRL_CORS_ORIGINS) must all be https origins");
        if (!publicHttps(p.webBaseUrl())) problems.add("irl.web-base-url (IRL_WEB_BASE_URL) must be a public https URL");
        if (!publicHttps(p.apiBaseUrl())) problems.add("irl.api-base-url (IRL_API_BASE_URL) must be a public https URL");
        if (p.demoData().enabled()) problems.add("irl.demo-data.enabled (IRL_DEMO_DATA) must be false");
        if (!writable(Path.of(p.media().directory()))) problems.add("irl.media.directory (IRL_MEDIA_DIR) must be a writable directory");
        return problems;
    }

    private static List<String> reviewProblems(IrlProperties.Review review) {
        String email = review.email().strip();
        String code = review.code().strip();
        List<String> problems = new ArrayList<>();
        if (email.isEmpty() && code.isEmpty()) return problems;
        if (email.isEmpty() || code.isEmpty()) {
            problems.add("irl.review.email (IRL_REVIEW_EMAIL) and irl.review.code (IRL_REVIEW_CODE) must be set together or not at all");
            return problems;
        }
        try {
            Text.email(email);
        } catch (ApiException invalid) {
            problems.add("irl.review.email (IRL_REVIEW_EMAIL) must be an email address");
        }
        if (!code.matches("[0-9]{6}")) problems.add("irl.review.code (IRL_REVIEW_CODE) must be exactly 6 digits");
        return problems;
    }

    /** Loopback names are refused too: they are the fallbacks, so accepting them would hide a missing setting. */
    private static boolean publicHttps(String url) {
        if (!url.startsWith("https://")) return false;
        try {
            String host = URI.create(url).getHost();
            return host != null && !host.equalsIgnoreCase("localhost") && !host.startsWith("127.") && !host.equals("[::1]");
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    private static boolean writable(Path directory) {
        try {
            Files.createDirectories(directory);
            Path probe = Files.createTempFile(directory, ".irl-write-check", ".tmp");
            Files.delete(probe);
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }
}
