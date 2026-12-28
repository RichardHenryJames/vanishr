package app.irlaround.api.spi;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.model.Dtos.VenueSummary;

/**
 * Extension points between modules, so each can be built and tested alone. Implementations are Spring beans in the owning
 * module; consumers inject {@code ObjectProvider<...>} and degrade gracefully when one is absent.
 */
public final class Spi {
    private Spi() { }

    /** Implemented by the discovery module. Results keep the order of {@code ids}; unknown or hidden ids are skipped. */
    public interface EventCards {
        List<EventCard> load(Collection<UUID> ids, UUID viewer, LatLng near);
    }

    /** Implemented by the discovery module. */
    public interface VenueCards {
        List<VenueSummary> load(Collection<UUID> ids, LatLng near);
    }

    /** Implemented by the social module. Blocked and private communities the viewer cannot see are skipped. */
    public interface CommunityCards {
        List<CommunitySummary> load(Collection<UUID> ids, UUID viewer);
    }

    /** Implemented by the social module. */
    public interface PlanCards {
        List<PlanSummary> load(Collection<UUID> ids, UUID viewer);
    }

    /** Seeds clearly flagged demo content (confidence 'demo') when irl.demo-data.enabled=true. Must be idempotent. */
    public interface DemoSeeder {
        /** Lower runs first: users 10, organizers and venues 20, events 30, communities 40, plans 50, social graph 60. */
        int order();

        void seed();
    }

    /**
     * Lets another module add sections to the home feed (for example "Where people are going this weekend" from the places module).
     * Implemented by any module; the discovery module's home feed collects every bean and merges the sections by {@code position}
     * (the feed places its own sections at 100, 200, 300 ...; return 150 to appear between the first two). Must be fast (indexed) and
     * return an empty list when it has nothing to show. A section is a {@link app.irlaround.api.model.Dtos.HomeSection}.
     */
    public interface HomeSectionProvider {
        record Positioned(int position, app.irlaround.api.model.Dtos.HomeSection section) { }

        List<Positioned> sections(java.util.UUID cityId, String citySlug, UUID viewer, LatLng near);
    }

    /** Deletes or anonymises a module's personal data when an account is deleted. Runs inside one transaction. */
    public interface ErasureContributor {
        void erase(UUID userId);
    }

    /** Adds a named section to the user's data export. Values must be JSON serialisable. */
    public interface ExportContributor {
        Map<String, Object> export(UUID userId);
    }
}
