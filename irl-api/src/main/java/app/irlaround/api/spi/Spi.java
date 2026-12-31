package app.irlaround.api.spi;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;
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

    /** A home section item that shows a venue. The feed shows each venue only once across its sections. */
    public interface VenueItem {
        UUID shownVenueId();
    }

    /**
     * Lets another module add sections to the home feed (for example "Where people are going this weekend" from the places module).
     * Implemented by any module; the discovery module's home feed collects every bean and merges the sections by {@code position}
     * (the feed places its own sections at 100, 200, 300 ...; return 150 to appear between the first two). Must be fast (indexed) and
     * return an empty list when it has nothing to show. A section is a {@link app.irlaround.api.model.Dtos.HomeSection}.
     */
    public interface HomeSectionProvider {
        /**
         * How the feed varies a section between visits. The strongest candidate always stays first; the other places are filled with a
         * sample of the next {@code pool} candidates, shuffled, or kept in rank order when the order means something (distance, time).
         * A pool of 0 turns rotation off.
         */
        record Rotation(int pool, boolean keepOrder) {
            public static final Rotation NONE = new Rotation(0, true);
            public static final Rotation EVENTS = new Rotation(36, false);
            public static final Rotation PLACES = new Rotation(60, false);
            public static final Rotation RANKED = new Rotation(24, true);
        }

        record Positioned(int position, app.irlaround.api.model.Dtos.HomeSection section, Rotation rotation) {
            public Positioned(int position, app.irlaround.api.model.Dtos.HomeSection section) {
                this(position, section, Rotation.NONE);
            }
        }

        /** Sections ready to show, in rank order, at most 12 items each. */
        List<Positioned> sections(java.util.UUID cityId, String citySlug, UUID viewer, LatLng near);

        /**
         * The same sections in two steps, so the feed can drop repeats and vary the choice before anything is loaded: each section
         * lists more candidates than it shows (cheap placeholders are fine; venue ones implement {@link VenueItem}), and
         * {@link Offer#load} turns the chosen items into real ones in one batch.
         */
        default Offer offer(java.util.UUID cityId, String citySlug, UUID viewer, LatLng near) {
            return new Offer(sections(cityId, citySlug, viewer, near), chosen -> chosen);
        }

        record Offer(List<Positioned> sections, UnaryOperator<List<Positioned>> load) { }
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
