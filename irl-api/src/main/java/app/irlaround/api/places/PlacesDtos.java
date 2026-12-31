package app.irlaround.api.places;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.model.Dtos.Friends;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.spi.Spi;
import com.fasterxml.jackson.annotation.JsonUnwrapped;

/** Response and request shapes of the places module. Mirrors the "places and I'm going" section of packages/shared/src/types.ts. */
public final class PlacesDtos {
    private PlacesDtos() { }

    /** Body of PUT /v1/venues/{id}/going. {@code date} is the local date in the venue's city (YYYY-MM-DD). */
    public record GoingInput(String date, String window, String visibility, String note) { }

    public record GoingEntry(String date, String window, String visibility, String note) { }

    public record GoingDay(String date, int count, List<UserSummary> friends, List<UserSummary> people, GoingEntry mine) { }

    public record VenueGoing(UUID venueId, String timezone, List<GoingDay> days) { }

    public record GoingPlan(VenueSummary venue, GoingEntry entry, Friends overlap) implements Spi.VenueItem {
        @Override public UUID shownVenueId() {
            return venue.id();
        }
    }

    /** {@code date} is null when the card covers a range of days (for example the weekend). */
    public record HangoutGoing(String date, int count, Friends friends) { }

    /** {@code viewerGoing}/{@code viewerDate}: the signed-in viewer's own plans on the card's date or within its range. */
    public record HangoutCard(@JsonUnwrapped VenueSummary venue, HangoutGoing going, boolean viewerGoing, String viewerDate) implements Spi.VenueItem {
        static HangoutCard of(VenueSummary venue, HangoutGoing going, LocalDate viewerDate) {
            return new HangoutCard(venue, going, viewerDate != null, viewerDate == null ? null : viewerDate.toString());
        }

        @Override public UUID shownVenueId() {
            return venue.id();
        }
    }
}
