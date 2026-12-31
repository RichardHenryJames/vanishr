package app.irlaround.api.feed;

import java.util.Set;
import app.irlaround.api.catalog.CatalogService;
import app.irlaround.api.common.ChangesPublicContent;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Drops cached public content (the home feed and the catalog) after a successful write through a {@link ChangesPublicContent}
 * controller, once its transaction is over.
 */
@Configuration
public class HomeFeedInvalidation implements WebMvcConfigurer {
    private static final Set<String> READS = Set.of("GET", "HEAD", "OPTIONS");
    private final HomeFeedCache cache;
    private final CatalogService catalog;

    public HomeFeedInvalidation(HomeFeedCache cache, CatalogService catalog) {
        this.cache = cache;
        this.catalog = catalog;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception failure) {
                if (handler instanceof HandlerMethod method && !READS.contains(request.getMethod()) && response.getStatus() < 300
                        && method.getBeanType().isAnnotationPresent(ChangesPublicContent.class)) {
                    cache.invalidate();
                    catalog.invalidate();
                }
            }
        }).addPathPatterns("/v1/**");
    }
}
