package app.irlaround.api.admin;

import java.util.UUID;
import app.irlaround.api.admin.AdminCities.AdminCity;
import app.irlaround.api.admin.AdminCollections.AdminCollection;
import app.irlaround.api.admin.AdminCollections.CollectionInput;
import app.irlaround.api.admin.AdminCommunities.AdminCommunityRow;
import app.irlaround.api.admin.AdminOverview.Overview;
import app.irlaround.api.admin.AdminVenues.AdminVenueRow;
import app.irlaround.api.admin.AdminVenues.VenueEdit;
import app.irlaround.api.common.ChangesPublicContent;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.model.Dtos.AdminOrganizerRow;
import app.irlaround.api.model.Dtos.AuditEntry;
import app.irlaround.api.model.Dtos.Country;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The rest of /v1/admin: overview, audit, venues, organizers, communities, cities, countries and collections. Every method checks the
 * caller's role in the database first; cities and countries are admin only, everything else is for moderators and admins.
 */
@RestController
@ChangesPublicContent
public class AdminContentController {
    /** Optional note, reason or message that goes with an action. */
    public record NoteInput(String reason, String note) {
        String text() {
            return reason != null ? reason : note;
        }
    }

    private final Staff staff;
    private final AdminOverview overview;
    private final AdminAudit auditLog;
    private final AdminVenues venues;
    private final AdminOrganizers organizers;
    private final AdminCommunities communities;
    private final AdminCities cities;
    private final AdminCountries countries;
    private final AdminCollections collections;

    public AdminContentController(Staff staff, AdminOverview overview, AdminAudit auditLog, AdminVenues venues, AdminOrganizers organizers,
                                  AdminCommunities communities, AdminCities cities, AdminCountries countries, AdminCollections collections) {
        this.staff = staff;
        this.overview = overview;
        this.auditLog = auditLog;
        this.venues = venues;
        this.organizers = organizers;
        this.communities = communities;
        this.cities = cities;
        this.countries = countries;
        this.collections = collections;
    }

    @GetMapping("/v1/admin/overview")
    public Overview overview() {
        staff.staff();
        return overview.get();
    }

    @GetMapping("/v1/admin/audit")
    public Cursors.Page<AuditEntry> audit(@RequestParam(required = false) String action, @RequestParam(required = false) String actor,
                                          @RequestParam(required = false) String targetType, @RequestParam(required = false) String cursor,
                                          @RequestParam(required = false) Integer limit) {
        staff.staff();
        return auditLog.list(action, actor, targetType, cursor, limit);
    }

    // ------------------------------------------------------------------ venues

    @GetMapping("/v1/admin/venues")
    public Cursors.Page<AdminVenueRow> venues(@RequestParam(required = false) String status, @RequestParam(required = false) String source,
                                              @RequestParam(required = false) String type, @RequestParam(required = false) String city,
                                              @RequestParam(required = false) String q, @RequestParam(required = false) String cursor,
                                              @RequestParam(required = false) Integer limit) {
        staff.staff();
        return venues.list(status, source, type, city, q, cursor, limit);
    }

    @PostMapping("/v1/admin/venues/{id}/approve")
    public AdminVenueRow approveVenue(@PathVariable UUID id, @RequestBody(required = false) NoteInput input) {
        return venues.approve(staff.staff(), id, input == null ? null : input.text());
    }

    @PostMapping("/v1/admin/venues/{id}/hide")
    public AdminVenueRow hideVenue(@PathVariable UUID id, @RequestBody(required = false) NoteInput input) {
        return venues.hide(staff.staff(), id, input == null ? null : input.text());
    }

    @PatchMapping("/v1/admin/venues/{id}")
    public AdminVenueRow editVenue(@PathVariable UUID id, @RequestBody VenueEdit edit) {
        return venues.edit(staff.staff(), id, edit);
    }

    // ------------------------------------------------------------------ organizers

    @GetMapping("/v1/admin/organizers")
    public Cursors.Page<AdminOrganizerRow> organizers(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                                      @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.staff();
        return organizers.list(status, q, cursor, limit);
    }

    @PostMapping("/v1/admin/organizers/{id}/verify")
    public AdminOrganizerRow verifyOrganizer(@PathVariable UUID id, @RequestBody(required = false) NoteInput input) {
        return organizers.verify(staff.staff(), id, input == null ? null : input.text());
    }

    @PostMapping("/v1/admin/organizers/{id}/reject")
    public AdminOrganizerRow rejectOrganizer(@PathVariable UUID id, @RequestBody NoteInput input) {
        return organizers.reject(staff.staff(), id, input.text());
    }

    // ------------------------------------------------------------------ communities

    @GetMapping("/v1/admin/communities")
    public Cursors.Page<AdminCommunityRow> communities(@RequestParam(required = false) String status, @RequestParam(required = false) String city,
                                                       @RequestParam(required = false) String q, @RequestParam(required = false) String cursor,
                                                       @RequestParam(required = false) Integer limit) {
        staff.staff();
        return communities.list(status, city, q, cursor, limit);
    }

    @PostMapping("/v1/admin/communities/{id}/approve")
    public AdminCommunityRow approveCommunity(@PathVariable UUID id, @RequestBody(required = false) NoteInput input) {
        return communities.approve(staff.staff(), id, input == null ? null : input.text());
    }

    @PostMapping("/v1/admin/communities/{id}/hide")
    public AdminCommunityRow hideCommunity(@PathVariable UUID id, @RequestBody(required = false) NoteInput input) {
        return communities.hide(staff.staff(), id, input == null ? null : input.text());
    }

    @PostMapping("/v1/admin/communities/{id}/remove")
    public AdminCommunityRow removeCommunity(@PathVariable UUID id, @RequestBody(required = false) NoteInput input) {
        return communities.remove(staff.staff(), id, input == null ? null : input.text());
    }

    // ------------------------------------------------------------------ cities (admin only)

    @GetMapping("/v1/admin/cities")
    public Cursors.Page<AdminCity> cities(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                          @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.admin();
        return cities.list(status, q, cursor, limit);
    }

    @PostMapping("/v1/admin/cities")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminCity createCity(@RequestBody JsonNode body) {
        return cities.create(staff.admin(), body);
    }

    @PatchMapping("/v1/admin/cities/{id}")
    public AdminCity patchCity(@PathVariable UUID id, @RequestBody JsonNode body) {
        return cities.patch(staff.admin(), id, body);
    }

    // ------------------------------------------------------------------ countries (admin only)

    @GetMapping("/v1/admin/countries")
    public Cursors.Page<Country> countries(@RequestParam(required = false) String status, @RequestParam(required = false) String cursor,
                                           @RequestParam(required = false) Integer limit) {
        staff.admin();
        return countries.list(status, cursor, limit);
    }

    @PostMapping("/v1/admin/countries")
    @ResponseStatus(HttpStatus.CREATED)
    public Country createCountry(@RequestBody JsonNode body) {
        return countries.create(staff.admin(), body);
    }

    @PatchMapping("/v1/admin/countries/{code}")
    public Country patchCountry(@PathVariable String code, @RequestBody JsonNode body) {
        return countries.patch(staff.admin(), code, body);
    }

    // ------------------------------------------------------------------ collections

    @GetMapping("/v1/admin/collections")
    public Cursors.Page<AdminCollection> collections(@RequestParam(required = false) String city, @RequestParam(required = false) String status,
                                                     @RequestParam(required = false) String cursor, @RequestParam(required = false) Integer limit) {
        staff.staff();
        return collections.list(city, status, cursor, limit);
    }

    @GetMapping("/v1/admin/collections/{id}")
    public AdminCollection collection(@PathVariable UUID id) {
        staff.staff();
        return collections.one(id);
    }

    @PostMapping("/v1/admin/collections")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminCollection createCollection(@RequestBody CollectionInput input) {
        return collections.create(staff.staff(), input);
    }

    @PatchMapping("/v1/admin/collections/{id}")
    public AdminCollection updateCollection(@PathVariable UUID id, @RequestBody CollectionInput input) {
        return collections.update(staff.staff(), id, input);
    }

    @DeleteMapping("/v1/admin/collections/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCollection(@PathVariable UUID id) {
        collections.delete(staff.staff(), id);
    }
}
