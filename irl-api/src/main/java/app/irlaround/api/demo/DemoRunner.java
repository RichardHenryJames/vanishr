package app.irlaround.api.demo;

import java.util.Comparator;
import java.util.List;
import app.irlaround.api.spi.Spi.DemoSeeder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Runs every DemoSeeder at startup, in order, only when irl.demo-data.enabled=true. Never enabled in production. */
@Component
@ConditionalOnProperty(prefix = "irl.demo-data", name = "enabled", havingValue = "true")
public class DemoRunner implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(DemoRunner.class);
    private final List<DemoSeeder> seeders;

    public DemoRunner(List<DemoSeeder> seeders) {
        this.seeders = seeders.stream().sorted(Comparator.comparingInt(DemoSeeder::order)).toList();
    }

    @Override
    public void run(ApplicationArguments args) {
        for (DemoSeeder seeder : seeders) {
            log.info("Seeding demo data: {}", seeder.getClass().getSimpleName());
            seeder.seed();
        }
        log.info("Demo data ready"); // scripts/irl-dev.ps1 waits for this line
    }
}
