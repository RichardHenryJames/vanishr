package app.irlaround.api.venues;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.Cities;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.EventCardsService;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.OrganizerSummary;
import app.irlaround.api.model.Dtos.VenueDetail;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.organizers.Memberships;
import app.irlaround.api.search.Bbox;
import app.irlaround.api.search.Keyset;
import app.irlaround.api.search.QueryText;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import app.irlaround.api.safety.AutoModeration;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Venue lists (popularity, distance, text relevance), detail, creation and edits. */
@Component
public class VenueService {
    private static final Set<String> KINDS = Set.of("venue", "landmark", "outdoor");
    private static final Set<String> PATCHABLE = Set.of("name", "description", "address", "locality", "location", "categoryIds", "kind", "coverImageId",
            "website", "instagramHandle", "venueType");
    private static final int MAX_CATEGORIES = 5;

    public record Query(String city, String q, String category, String type, Double lat, Double lng, Integer radiusKm, String bbox, String sort,
                        String cursor, Integer limit) { }

    private record Draft(String name, String description, UUID cityId, String address, String locality, double lat, double lng, List<String> categoryIds,
                         String kind, UUID cover, String website, String instagram, UUID organizerId, String venueType, boolean verifiedOrganizer) { }

    private record Existing(UUID id, UUID cityId, String citySlug, String status, String source, boolean canEdit, VenueInput input) { }

    private final Db db;
    private final Cities cities;
    private final EventAccess access;
    private final VenueCardsService cards;
    private final EventCardsService eventCards;
    private final Images images;
    private final Memberships memberships;
    private final RateLimits limits;
    private final ObjectMapper json;
    private final Clock clock;
    private final AutoModeration auto;
    private final VenuePhotos photos;
    private final TransactionTemplate tx;

    public VenueService(Db db, Cities cities, EventAccess access, VenueCardsService cards, EventCardsService eventCards, Images images,
                        Memberships memberships, RateLimits limits, ObjectMapper json, Clock clock, AutoModeration auto, VenuePhotos photos,
                        PlatformTransactionManager txManager) {
        this.db = db;
        this.cities = cities;
        this.access = access;
        this.cards = cards;
        this.eventCards = eventCards;
        this.images = images;
        this.memberships = memberships;
        this.limits = limits;
        this.json = json;
        this.clock = clock;
        this.auto = auto;
        this.photos = photos;
        this.tx = new TransactionTemplate(txManager);
    }

    // ------------------------------------------------------------------ list

    @Transactional(readOnly = true)
    public Cursors.Page<VenueSummary> list(Caller caller, Query query) {
        QueryText.useTypoThreshold(db);
        int limit = Cursors.limit(query.limit());
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        List<String> where = new ArrayList<>(List.of("v.status = 'active'"));
        LatLng near = Geo.optional("lat", query.lat(), query.lng());
        if (query.city() != null && !query.city().isBlank()) {
            where.add("v.city_id = :city");
            p.addValue("city", cities.requireBrowsable(query.city()).id());
        }
        if (query.type() != null && !query.type().isBlank()) {
            where.add("v.venue_type = :type");
            p.addValue("type", query.type().strip().toLowerCase(Locale.ROOT));
        }
        if (query.category() != null && !query.category().isBlank()) {
            where.add("(v.category_ids @> ARRAY[cast(:category AS text)] OR v.venue_type IN (SELECT vt.id FROM irl.venue_types vt WHERE vt.category_id = :category))");
            p.addValue("category", query.category().strip());
        }
        QueryText text = QueryText.parse(query.q());
        boolean searching = !text.isEmpty();
        if (searching) {
            where.add(text.matches("v.search", "v.name"));
            p.addValue("tsq", text.tsQuery()).addValue("phrase", text.phrase());
        }
        Bbox bbox = Bbox.parse(query.bbox());
        if (bbox != null) {
            where.add(Bbox.sql("v.location"));
            bbox.bind(p);
        }
        String sort = query.sort() == null || query.sort().isBlank() ? (searching ? "relevance" : near != null ? "distance" : "popular") : query.sort();
        if (!Set.of("popular", "distance", "relevance").contains(sort)) throw ApiException.invalid("sort", "Use popular, distance or relevance.");
        if (sort.equals("distance") && near == null) throw ApiException.invalid("lat", "Distance sorting needs lat and lng.");
        if (sort.equals("relevance") && !searching) sort = "popular";
        if (near != null) {
            int radius = query.radiusKm() == null ? 15 : Math.max(1, Math.min(100, query.radiusKm()));
            p.addValue("nlat", near.lat()).addValue("nlng", near.lng()).addValue("radiusM", radius * 1000.0);
            if (sort.equals("distance") || query.radiusKm() != null) where.add("ST_DWithin(v.location, ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography, :radiusM)");
        }
        String filter = String.join(" AND ", where);
        List<UUID> ids;
        String next = null;
        if (sort.equals("popular")) {
            Keyset.Key key = Keyset.decode(query.cursor());
            String after = "";
            if (key != null) {
                after = " AND (v.popularity < cast(:kv AS real) OR (v.popularity = cast(:kv AS real) AND v.id < :kid))";
                p.addValue("kv", key.value()).addValue("kid", key.id());
            }
            record Row(UUID id, float popularity) { }
            List<Row> rows = db.list("SELECT v.id, v.popularity FROM irl.venues v WHERE " + filter + after + " ORDER BY v.popularity DESC, v.id DESC LIMIT :limit", p,
                    (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getFloat("popularity")));
            boolean more = rows.size() > limit;
            List<Row> shown = more ? rows.subList(0, limit) : rows;
            ids = shown.stream().map(Row::id).toList();
            if (more) next = Keyset.encode(shown.get(shown.size() - 1).popularity(), shown.get(shown.size() - 1).id());
        } else {
            int offset = Cursors.decodeOffset(query.cursor());
            p.addValue("offset", offset);
            String order = sort.equals("distance")
                    ? "ST_Distance(v.location, ST_SetSRID(ST_MakePoint(:nlng, :nlat), 4326)::geography), v.id"
                    : QueryText.score("v.search", "v.name") + " DESC, v.popularity DESC, v.id";
            List<UUID> rows = db.column("SELECT v.id FROM irl.venues v WHERE " + filter + " ORDER BY " + order + " LIMIT :limit OFFSET :offset", p, UUID.class);
            boolean more = rows.size() > limit;
            ids = more ? rows.subList(0, limit) : rows;
            if (more) next = Cursors.encodeOffset(offset + limit);
        }
        return new Cursors.Page<>(cards.load(ids, near, caller), next);
    }

    // ------------------------------------------------------------------ detail

    public UUID idBySlug(String city, String slug) {
        return db.one("SELECT v.id FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE c.slug = :c AND v.slug = :s",
                Db.p("c", city == null ? "" : city.toLowerCase(Locale.ROOT), "s", slug == null ? "" : slug.toLowerCase(Locale.ROOT)),
                (rs, i) -> Db.uuid(rs, "id")).orElseThrow(ApiException::notFound);
    }

    public VenueDetail detail(UUID id, Caller caller, LatLng near) {
        VenueSummary summary = cards.load(List.of(id), near, caller).stream().findFirst().orElseThrow(ApiException::notFound);
        record Extra(String description, List<UUID> imageIds, UUID cover, String website, String instagram, String hoursJson, String hoursRaw, String source,
                     boolean canEdit) { }
        Extra x = db.one("SELECT CASE WHEN :hindi THEN coalesce(v.description_hi, v.description) ELSE v.description END AS description, "
                        + "v.image_ids, v.cover_media_id, v.website, v.instagram_handle, v.opening_hours::text AS hours, v.opening_hours_raw, v.source, "
                        + canEdit("v", caller) + " AS can_edit FROM irl.venues v WHERE v.id = :id", EventAccess.bind(Db.p("id", id, "hindi", "hi".equals(Viewer.lang())), caller),
                (rs, i) -> new Extra(rs.getString("description"), Db.uuids(rs, "image_ids"), Db.uuid(rs, "cover_media_id"), rs.getString("website"),
                        rs.getString("instagram_handle"), rs.getString("hours"), rs.getString("opening_hours_raw"), rs.getString("source"), rs.getBoolean("can_edit")))
                .orElseThrow(ApiException::notFound);
        List<UUID> visitors = photos.visible(id);
        List<UUID> imageIds = new ArrayList<>(new LinkedHashSet<>(x.cover() == null ? x.imageIds() : concat(x.cover(), x.imageIds())));
        imageIds.addAll(visitors.stream().filter(v -> !imageIds.contains(v)).toList());
        Map<UUID, ImageRef> found = images.load(imageIds);
        List<ImageRef> gallery = imageIds.stream().map(found::get).filter(Objects::nonNull).toList();
        if (gallery.isEmpty() && summary.cover() != null) gallery = List.of(summary.cover()); // the representative photo
        List<OrganizerSummary> organizers = db.list("SELECT o.id, o.slug, o.name, (o.verification_status = 'verified') AS verified, " + Images.columns("lm", "logo")
                        + " FROM irl.venue_organizers vo JOIN irl.organizers o ON o.id = vo.organizer_id AND o.status = 'active' "
                        + "LEFT JOIN irl.media_assets lm ON lm.id = o.logo_media_id AND lm.status = 'ready' WHERE vo.venue_id = :v ORDER BY vo.created_at, o.id LIMIT 10",
                Db.p("v", id), (rs, i) -> new OrganizerSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), images.read(rs, "logo"),
                        rs.getBoolean("verified")));
        List<UUID> upcomingIds = db.column("SELECT e.id FROM irl.events e WHERE e.venue_id = :v AND " + EventAccess.listed("e", caller)
                        + " AND e.starts_at >= now() - interval '30 days' AND coalesce(e.ends_at, e.starts_at + interval '6 hours') >= now() ORDER BY e.starts_at, e.id LIMIT 12",
                EventAccess.bind(Db.p("v", id), caller), UUID.class);
        List<EventCard> upcoming = eventCards.load(upcomingIds, caller, near, Viewer.lang());
        return new VenueDetail(summary, x.description(), gallery, x.website(), x.instagram(), hours(x.hoursJson(), x.hoursRaw(), x.source()), organizers, upcoming,
                x.canEdit(), visitors);
    }

    private static List<UUID> concat(UUID first, List<UUID> rest) {
        List<UUID> all = new ArrayList<>();
        all.add(first);
        all.addAll(rest);
        return all;
    }

    private Map<String, String> hours(String jsonText, String raw, String source) {
        Map<String, String> out = new LinkedHashMap<>();
        if (jsonText != null) {
            try {
                JsonNode node = json.readTree(jsonText);
                if (node.isObject()) node.fields().forEachRemaining(e -> out.put(e.getKey(), e.getValue().asText()));
            } catch (JsonProcessingException ignored) {
                // stored hours that are not valid JSON are ignored
            }
        }
        if (out.isEmpty() && raw != null && !raw.isBlank()) {
            out.put("raw", raw);
            if ("osm".equals(source)) out.put("source", "from OpenStreetMap, may be out of date");
        }
        return out.isEmpty() ? null : out;
    }

    /** SQL: may the caller edit this venue? Staff, members of a linked organizer, or the creator of a user-made venue. */
    static String canEdit(String v, Caller caller) {
        if (!caller.signedIn()) return "FALSE";
        if (caller.staff()) return "TRUE";
        return "((" + v + ".created_by = :viewer AND " + v + ".source = 'user') OR EXISTS (SELECT 1 FROM irl.venue_organizers eo JOIN irl.organizer_members em "
                + "ON em.organizer_id = eo.organizer_id WHERE eo.venue_id = " + v + ".id AND em.user_id = :viewer))";
    }

    // ------------------------------------------------------------------ create and update

    public VenueDetail create(UUID user, VenueInput input) {
        UUID id = tx.execute(status -> {
            Caller caller = access.caller(user);
            Draft d = validate(input, caller, null, true);
            if (!caller.staff()) limits.require("venue-create:" + user, 10, 86400);
            if (db.exists("SELECT 1 FROM irl.venues WHERE city_id = :c AND lower(name) = lower(:n) AND status <> 'hidden' AND ST_DWithin(location, "
                    + "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, 60)", Db.p("c", d.cityId(), "n", d.name(), "lat", d.lat(), "lng", d.lng())))
                throw ApiException.duplicate("A place with this name is already listed here.");
            boolean active = caller.staff() || d.verifiedOrganizer() || auto.publishes(user);
            UUID venueId = UUID.randomUUID();
            db.update("INSERT INTO irl.venues (id, city_id, slug, name, description, address, locality, location, category_ids, kind, cover_media_id, image_ids, website, "
                            + "instagram_handle, status, confidence, created_by, venue_type, source) VALUES (:id, :city, :slug, :name, :description, :address, :locality, "
                            + "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, cast(:categories AS text[]), :kind, :cover, '{}', :website, :instagram, :status, "
                            + "'confirmed', :user, :type, :source)",
                    Db.p("id", venueId, "city", d.cityId(), "slug", uniqueSlug(d.cityId(), d.name()), "name", d.name(), "description", d.description(),
                            "address", d.address(), "locality", d.locality(), "lat", d.lat(), "lng", d.lng(), "categories", array(d.categoryIds()), "kind", d.kind(),
                            "cover", d.cover(), "website", d.website(), "instagram", d.instagram(), "status", active ? "active" : "pending_review", "user", user,
                            "type", d.venueType(), "source", caller.staff() ? "admin" : "user"));
            if (d.organizerId() != null)
                db.update("INSERT INTO irl.venue_organizers (venue_id, organizer_id, role) VALUES (:v, :o, 'owner') ON CONFLICT DO NOTHING", Db.p("v", venueId, "o", d.organizerId()));
            return venueId;
        });
        return detail(id, access.caller(user), null);
    }

    public VenueDetail update(UUID user, UUID id, JsonNode patch) {
        tx.executeWithoutResult(status -> {
            Caller caller = access.caller(user);
            Existing ex = loadEditable(id, caller);
            if (!patch.isObject()) throw ApiException.badRequest("Send the fields to change.");
            patch.fieldNames().forEachRemaining(name -> {
                if (!PATCHABLE.contains(name)) throw ApiException.invalid(name, "That field can't be changed.");
            });
            if (!caller.staff() && !"user".equals(ex.source()) && !"admin".equals(ex.source()))
                throw ApiException.forbidden("This place comes from a public source. Ask us to correct it.");
            VenueInput merged = merge(ex.input(), patch);
            Draft d = validate(merged, caller, ex, false);
            db.update("UPDATE irl.venues SET name = :name, description = :description, address = :address, locality = :locality, "
                            + "location = ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, category_ids = cast(:categories AS text[]), kind = :kind, "
                            + "cover_media_id = :cover, website = :website, instagram_handle = :instagram, venue_type = :type, updated_at = now() WHERE id = :id",
                    Db.p("id", id, "name", d.name(), "description", d.description(), "address", d.address(), "locality", d.locality(), "lat", d.lat(), "lng", d.lng(),
                            "categories", array(d.categoryIds()), "kind", d.kind(), "cover", d.cover(), "website", d.website(), "instagram", d.instagram(),
                            "type", d.venueType()));
        });
        return detail(id, access.caller(user), null);
    }

    private Existing loadEditable(UUID id, Caller caller) {
        MapSqlParameterSource p = EventAccess.bind(Db.p("id", id), caller);
        Existing ex = db.one("SELECT v.id, v.city_id, c.slug AS city_slug, v.status, v.source, " + canEdit("v", caller) + " AS can_edit, v.name, v.description, v.address, "
                        + "v.locality, " + Geo.columns("v.location", "loc") + ", v.category_ids, v.kind, v.cover_media_id, v.website, v.instagram_handle, v.venue_type "
                        + "FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id WHERE v.id = :id AND " + VenueCardsService.visible("v", caller) + " FOR UPDATE OF v", p,
                (rs, i) -> new Existing(Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("city_slug"), rs.getString("status"), rs.getString("source"),
                        rs.getBoolean("can_edit"),
                        new VenueInput(rs.getString("name"), rs.getString("description"), Db.uuid(rs, "city_id"), rs.getString("address"), rs.getString("locality"),
                                Geo.read(rs, "loc"), Db.strings(rs, "category_ids"), rs.getString("kind"), Db.uuid(rs, "cover_media_id"), rs.getString("website"),
                                rs.getString("instagram_handle"), null, rs.getString("venue_type"))))
                .orElseThrow(ApiException::notFound);
        if (!ex.canEdit()) throw ApiException.forbidden("Only the people who manage this place can change it.");
        return ex;
    }

    private VenueInput merge(VenueInput current, JsonNode patch) {
        try {
            ObjectNode base = (ObjectNode) json.valueToTree(current);
            ((ObjectNode) patch).fields().forEachRemaining(e -> base.set(e.getKey(), e.getValue()));
            return json.treeToValue(base, VenueInput.class);
        } catch (JsonProcessingException | IllegalArgumentException e) {
            throw ApiException.badRequest("The place details are not valid.");
        }
    }

    private Draft validate(VenueInput in, Caller caller, Existing existing, boolean creating) {
        Text.Checks checks = Text.checks();
        String name = Text.clean(in.name());
        checks.length(name == null ? "" : name, 2, 120, "name");
        String description = Text.clean(in.description());
        checks.length(description, 0, 3000, "description");
        String address = Text.clean(in.address());
        checks.length(address, 0, 300, "address");
        String locality = Text.clean(in.locality());
        checks.length(locality, 0, 80, "locality");
        Cities.Info city = cities.byId(in.cityId()).filter(c -> !"hidden".equals(c.status())).orElse(null);
        if (city == null) {
            checks.require(false, "cityId", "Choose a city.");
            checks.verify();
        }
        checks.require(existing == null ? "live".equals(city.status()) || caller.staff() : city.id().equals(existing.cityId()), "cityId",
                existing == null ? "This city is not open yet." : "A place can't move to another city.");
        double lat = 0, lng = 0;
        LatLng point = in.location();
        boolean valid = point != null && Math.abs(point.lat()) <= 90 && Math.abs(point.lng()) <= 180 && !Double.isNaN(point.lat()) && !Double.isNaN(point.lng());
        checks.require(valid, "location", "Choose the place on the map.");
        if (valid) {
            lat = Geo.round(point.lat());
            lng = Geo.round(point.lng());
            checks.require(cities.contains(city.id(), lat, lng), "location", "That place is too far from " + city.name() + ".");
        }
        List<String> categories = new ArrayList<>(new LinkedHashSet<>(in.categoryIds() == null ? List.<String>of() : in.categoryIds()));
        checks.require(categories.size() <= MAX_CATEGORIES, "categoryIds", "Choose at most " + MAX_CATEGORIES + " categories.");
        if (!categories.isEmpty() && categories.size() <= MAX_CATEGORIES)
            checks.require(db.column("SELECT id FROM irl.categories WHERE id IN (:ids)", Db.p("ids", categories), String.class).size() == categories.size(), "categoryIds",
                    "Choose categories from the list.");
        String kind = in.kind() == null ? "venue" : in.kind();
        checks.require(KINDS.contains(kind), "kind", "Use venue, landmark or outdoor.");
        String type = in.venueType() == null || in.venueType().isBlank() ? "other" : in.venueType().strip();
        checks.require(db.exists("SELECT 1 FROM irl.venue_types WHERE id = :t", Db.p("t", type)), "venueType", "Choose a place type from the list.");
        String website = null;
        try {
            website = Text.httpsUrl("website", in.website());
        } catch (ApiException e) {
            checks.require(false, "website", e.getMessage());
        }
        if (website != null) checks.length(website, 0, 200, "website");
        String instagram = null;
        try {
            instagram = Text.instagram(in.instagramHandle());
        } catch (ApiException e) {
            checks.require(false, "instagramHandle", e.getMessage());
        }
        UUID cover = in.coverImageId();
        if (cover != null && !(existing != null && cover.equals(existing.input().coverImageId()))) {
            boolean usable = db.exists("SELECT 1 FROM irl.media_assets WHERE id = :id AND status = 'ready' AND (owner_id = :u OR owner_id IS NULL OR :staff)",
                    Db.p("id", cover, "u", caller.id(), "staff", caller.staff()));
            checks.require(usable, "coverImageId", "Use a photo you uploaded.");
        }
        UUID organizerId = in.organizerId();
        boolean verified = false;
        if (creating) {
            if (organizerId == null) checks.require(caller.staff(), "organizerId", "Choose the organiser this place belongs to.");
            else {
                var access = memberships.access(caller.id(), organizerId).filter(a -> a.active() && (a.member() || caller.staff()));
                checks.require(access.isPresent(), "organizerId", "You can only add places for an organiser you belong to.");
                verified = access.map(Memberships.Access::verified).orElse(false);
            }
        }
        checks.verify();
        return new Draft(name, description, city.id(), address, locality, lat, lng, categories, kind, cover, website, instagram, organizerId, type, verified);
    }

    private String uniqueSlug(UUID cityId, String name) {
        String base = slugBase(name);
        for (int attempt = 0; attempt < 8; attempt++) {
            String slug = attempt == 0 && !db.exists("SELECT 1 FROM irl.venues WHERE city_id = :c AND slug = :s", Db.p("c", cityId, "s", base)) ? base
                    : base + "-" + Text.slugSuffix();
            if (!db.exists("SELECT 1 FROM irl.venues WHERE city_id = :c AND slug = :s", Db.p("c", cityId, "s", slug))) return slug;
        }
        return base + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    public static String slugBase(String name) {
        String ascii = java.text.Normalizer.normalize(name == null ? "" : name, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        String slug = ascii.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (slug.length() > 60) slug = slug.substring(0, 60).replaceAll("-+$", "");
        return slug.length() < 2 ? "place" : slug;
    }

    static String array(List<String> values) {
        return "{" + String.join(",", values.stream().map(v -> "\"" + v.replace("\\", "\\\\").replace("\"", "\\\"") + "\"").toList()) + "}";
    }
}
