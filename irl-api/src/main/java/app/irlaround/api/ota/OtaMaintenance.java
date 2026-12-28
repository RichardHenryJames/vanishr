package app.irlaround.api.ota;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;

/** Hourly retention: the newest releases per target are kept, older releases, unreferenced assets and stale uploads are removed. */
@OtaComponent
public class OtaMaintenance {
    private static final Logger log = LoggerFactory.getLogger(OtaMaintenance.class);

    private final OtaReleases releases;
    private final OtaProperties properties;

    public OtaMaintenance(OtaReleases releases, OtaProperties properties) {
        this.releases = releases;
        this.properties = properties;
    }

    @Scheduled(initialDelayString = "PT10M", fixedDelayString = "PT1H")
    void scheduled() {
        try {
            releases.collect(properties.retainReleases());
        } catch (RuntimeException e) {
            log.warn("OTA maintenance failed: {}", e.getClass().getSimpleName());
        }
    }

    OtaReleases.Collected collectNow() {
        return releases.collect(properties.retainReleases());
    }
}
