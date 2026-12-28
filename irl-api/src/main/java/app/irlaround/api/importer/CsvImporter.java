package app.irlaround.api.importer;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Currency;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.ImportResult;
import app.irlaround.api.model.Dtos.RowError;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * POST /v1/admin/imports/csv. The whole file is processed in one transaction and each row in a savepoint inside it, so a bad row
 * never spoils the others. A dry run does exactly the same work and then rolls everything back, which is why its counts are the
 * real ones. Row numbers count the header as row 1, so the first data row is row 2 (as in a spreadsheet).
 *
 * <p>Rows are validated here and handed to an {@link EventWriter}. An event is published straight away only when the source is
 * {@code permitted} and of kind csv, partner_api or editorial; every other import waits in the review queue. The {@code image_url}
 * column is accepted and ignored: images are uploaded separately so that licences are clear.
 */
@Service
public class CsvImporter {
    public static final int MAX_ROWS = 2000;
    public static final int MAX_BYTES = 2 * 1024 * 1024;
    static final List<String> COLUMNS = List.of("title", "description", "category", "starts_at", "ends_at", "venue", "address", "lat", "lng", "price_min",
            "price_max", "currency", "booking_url", "organizer", "external_id", "image_url");
    static final List<String> REQUIRED = List.of("title", "category", "starts_at");
    static final List<String> IMPORT_KINDS = List.of("csv", "editorial", "partner_api", "manual", "admin");
    static final List<String> PUBLISHING_KINDS = List.of("csv", "partner_api", "editorial");

    private record Source(UUID id, String kind, String permission) { }

    private record City(UUID id, String timezone, String currency, double lat, double lng, int radiusKm) { }

    /** A row that passed validation. {@code newVenue} is set when the venue is unknown and lat/lng allow creating a place to review. */
    private record Parsed(String title, String description, String category, Instant startsAt, Instant endsAt, UUID venueId, String venueName, String address,
                          Double lat, Double lng, BigDecimal min, BigDecimal max, String currency, String bookingUrl, UUID organizerId, String organizerMissing,
                          String externalId, boolean createVenue) { }

    private final Db db;
    private final EventWriter writer;
    private final PlatformTransactionManager transactions;
    private final AuditLog audit;

    public CsvImporter(Db db, EventWriter writer, PlatformTransactionManager transactions, AuditLog audit) {
        this.db = db;
        this.writer = writer;
        this.transactions = transactions;
        this.audit = audit;
    }

    public ImportResult run(UUID actor, boolean actorIsAdmin, UUID sourceId, UUID cityId, boolean dryRun, byte[] body) {
        if (body == null || body.length == 0) throw ApiException.badRequest("The file is empty.");
        if (body.length > MAX_BYTES) throw ApiException.tooLarge("The file is larger than 2 MB. Split it into smaller files.");
        Source source = db.one("SELECT id, kind, permission_status FROM irl.event_sources WHERE id = :id", Db.p("id", sourceId),
                (rs, i) -> new Source(Db.uuid(rs, "id"), rs.getString("kind"), rs.getString("permission_status"))).orElseThrow(ApiException::notFound);
        City city = db.one("SELECT id, timezone, currency, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng, radius_km FROM irl.cities WHERE id = :id",
                Db.p("id", cityId), (rs, i) -> new City(Db.uuid(rs, "id"), rs.getString("timezone"), rs.getString("currency").strip(), rs.getDouble("lat"),
                        rs.getDouble("lng"), rs.getInt("radius_km"))).orElseThrow(() -> ApiException.invalid("cityId", "That city doesn't exist."));
        if (!IMPORT_KINDS.contains(source.kind())) throw ApiException.invalid("sourceId", "This source can't receive CSV imports.");

        List<List<String>> records = Csv.parse(body, MAX_ROWS + 1);
        if (records.isEmpty()) throw ApiException.badRequest("The file is empty.");
        List<String> header = header(records.get(0));

        Instant started = Instant.now();
        boolean publish = source.permission().equals("permitted") && PUBLISHING_KINDS.contains(source.kind());
        TransactionTemplate outer = new TransactionTemplate(transactions);
        int[] venuesCreated = {0};
        ImportResult result = outer.execute(status -> {
            ImportResult counted = process(actor, actorIsAdmin, source, city, publish, header, records, venuesCreated);
            if (dryRun) {
                status.setRollbackOnly();
            } else {
                db.update("INSERT INTO irl.event_source_runs (source_id, started_at, finished_at, created_count, updated_count, skipped_count, duplicate_count, "
                                + "error_count, note) VALUES (:s, :st, now(), :c, :u, :sk, :d, :e, :n)",
                        Db.p("s", source.id(), "st", started, "c", counted.created(), "u", counted.updated(), "sk", counted.skipped(), "d", counted.duplicates(),
                                "e", counted.skipped(), "n", "CSV import" + (venuesCreated[0] > 0 ? ", " + venuesCreated[0] + " places added for review" : "")));
                db.update("UPDATE irl.event_sources SET last_synced_at = now() WHERE id = :s", Db.p("s", source.id()));
            }
            return counted;
        });
        if (!dryRun) {
            audit.record(actor, "source.import", "source", source.id().toString(), Map.of("created", result.created(), "updated", result.updated(),
                    "skipped", result.skipped(), "duplicates", result.duplicates(), "published", publish));
        }
        return result;
    }

    private static List<String> header(List<String> cells) {
        List<String> names = new ArrayList<>();
        for (String cell : cells) names.add(cell.strip().toLowerCase(Locale.ROOT));
        Set<String> seen = new HashSet<>(), repeated = new LinkedHashSet<>(), unknown = new LinkedHashSet<>();
        for (String name : names) {
            if (!seen.add(name)) repeated.add(name);
            if (!COLUMNS.contains(name)) unknown.add(name.isEmpty() ? "(empty)" : name);
        }
        List<String> missing = REQUIRED.stream().filter(c -> !names.contains(c)).toList();
        if (!missing.isEmpty()) throw ApiException.invalid("header", "The first row must name the columns. Missing: " + String.join(", ", missing) + ".");
        if (!unknown.isEmpty()) throw ApiException.invalid("header", "Unknown column: " + String.join(", ", unknown) + ". Allowed: " + String.join(", ", COLUMNS) + ".");
        if (!repeated.isEmpty()) throw ApiException.invalid("header", "A column appears twice: " + String.join(", ", repeated) + ".");
        return names;
    }

    private ImportResult process(UUID actor, boolean admin, Source source, City city, boolean publish, List<String> header, List<List<String>> records,
                                 int[] venuesCreated) {
        ZoneId zone = ZoneId.of(city.timezone());
        Map<String, String> categories = categories();
        Set<String> venueNames = new HashSet<>(), organizerNames = new HashSet<>();
        int venueColumn = header.indexOf("venue"), organizerColumn = header.indexOf("organizer");
        for (int r = 1; r < records.size(); r++) {
            if (venueColumn >= 0 && venueColumn < records.get(r).size() && !records.get(r).get(venueColumn).isBlank())
                venueNames.add(records.get(r).get(venueColumn).strip().toLowerCase(Locale.ROOT));
            if (organizerColumn >= 0 && organizerColumn < records.get(r).size() && !records.get(r).get(organizerColumn).isBlank())
                organizerNames.add(records.get(r).get(organizerColumn).strip().toLowerCase(Locale.ROOT));
        }
        Map<String, UUID> venues = venueNames.isEmpty() ? new HashMap<>() : lookup("SELECT id, lower(name) AS n FROM irl.venues WHERE city_id = :c AND lower(name) IN (:names) "
                + "AND status <> 'hidden' ORDER BY (status = 'active') DESC, created_at", Db.p("c", city.id(), "names", venueNames));
        Map<String, UUID> organizers = organizerNames.isEmpty() ? new HashMap<>() : lookup("SELECT id, lower(name) AS n FROM irl.organizers WHERE lower(name) IN (:names) "
                + "AND status = 'active' AND (city_id = :c OR city_id IS NULL) ORDER BY (verification_status = 'verified') DESC, created_at",
                Db.p("c", city.id(), "names", organizerNames));

        TransactionTemplate row = new TransactionTemplate(transactions);
        row.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
        List<RowError> errors = new ArrayList<>();
        int created = 0, updated = 0, skipped = 0, duplicates = 0;
        for (int r = 1; r < records.size(); r++) {
            List<String> cells = records.get(r);
            int number = r + 1;
            if (cells.stream().allMatch(String::isBlank)) continue;
            if (cells.size() > header.size()) {
                errors.add(new RowError(number, "This row has more values than the header has columns. Check for a stray comma or an unclosed quote."));
                skipped++;
                continue;
            }
            Map<String, String> values = new HashMap<>();
            for (int c = 0; c < header.size(); c++) {
                String value = c < cells.size() ? Text.clean(cells.get(c)) : null;
                if (value != null) values.put(header.get(c), value);
            }
            List<String> problems = new ArrayList<>();
            Parsed parsed = parse(values, city, zone, admin, categories, venues, organizers, problems);
            if (!problems.isEmpty()) {
                errors.add(new RowError(number, String.join(" ", problems)));
                skipped++;
                continue;
            }
            UUID[] newVenue = {null};
            try {
                EventWriter.Outcome outcome = row.execute(status -> {
                    UUID venueId = parsed.venueId();
                    if (venueId == null && parsed.createVenue()) {
                        venueId = createVenue(city, actor, parsed);
                        newVenue[0] = venueId;
                    }
                    String key = Dedupe.key(parsed.title(), parsed.startsAt(), zone, venueId, parsed.lat(), parsed.lng());
                    EventWriter.Outcome result = writer.write(new EventWriter.Candidate(city.id(), source.id(), actor, parsed.externalId(), parsed.title(),
                            parsed.description(), parsed.category(), venueId, parsed.organizerId(), parsed.venueName(), parsed.address(), parsed.lat(), parsed.lng(),
                            parsed.startsAt(), parsed.endsAt(), city.timezone(), parsed.min(), parsed.max(), parsed.currency(),
                            parsed.min() != null && parsed.min().signum() == 0 && (parsed.max() == null || parsed.max().signum() == 0), parsed.bookingUrl(), key, publish));
                    if (result == EventWriter.Outcome.DUPLICATE) status.setRollbackOnly();
                    return result;
                });
                switch (outcome) {
                    case CREATED -> created++;
                    case UPDATED -> updated++;
                    case DUPLICATE -> {
                        duplicates++;
                        continue;
                    }
                }
                if (newVenue[0] != null) {
                    venues.put(parsed.venueName().toLowerCase(Locale.ROOT), newVenue[0]);
                    venuesCreated[0]++;
                }
                if (parsed.organizerMissing() != null)
                    errors.add(new RowError(number, "Warning: the organiser \u201C" + parsed.organizerMissing() + "\u201D isn't on the platform, so the event was imported without one."));
            } catch (DataAccessException e) {
                errors.add(new RowError(number, "This row couldn't be saved. Check the values and try again."));
                skipped++;
            }
        }
        return new ImportResult(created, updated, skipped, duplicates, errors);
    }

    private Parsed parse(Map<String, String> v, City city, ZoneId zone, boolean admin, Map<String, String> categories, Map<String, UUID> venues,
                         Map<String, UUID> organizers, List<String> problems) {
        String title = v.get("title");
        if (title == null || title.codePointCount(0, title.length()) < 3 || title.codePointCount(0, title.length()) > 140) problems.add("The title needs 3 to 140 characters.");
        String description = v.get("description");
        if (description != null && description.length() > 8000) problems.add("The description is longer than 8000 characters.");
        String category = null;
        if (v.get("category") == null || (category = categories.get(v.get("category").toLowerCase(Locale.ROOT))) == null)
            problems.add("The category \u201C" + (v.get("category") == null ? "" : abbreviate(v.get("category"))) + "\u201D isn't one of ours. Use a category id or its English or Hindi name.");

        Instant starts = time("starts_at", v.get("starts_at"), zone, problems);
        Instant ends = v.get("ends_at") == null ? null : time("ends_at", v.get("ends_at"), zone, problems);
        if (starts != null && !admin && !starts.isAfter(Instant.now())) problems.add("The start is in the past. Only admins can import past events.");
        if (starts != null && ends != null && ends.isBefore(starts)) problems.add("The end is before the start.");

        String latText = v.get("lat"), lngText = v.get("lng");
        boolean locationGiven = latText != null || lngText != null;
        Double lat = null, lng = null;
        if (locationGiven) {
            if (latText == null || lngText == null) {
                problems.add("Give both lat and lng, or neither.");
            } else {
                Double parsedLat = number("lat", latText, problems), parsedLng = number("lng", lngText, problems);
                if (parsedLat != null && parsedLng != null) {
                    try {
                        Geo.validate("lat", parsedLat, parsedLng);
                        if (Geo.haversineKm(city.lat(), city.lng(), parsedLat, parsedLng) > 3.0 * city.radiusKm()) problems.add("The location is too far from the city.");
                        else {
                            lat = parsedLat;
                            lng = parsedLng;
                        }
                    } catch (ApiException e) {
                        problems.add("The lat and lng aren't a valid location.");
                    }
                }
            }
        }

        String venueName = v.get("venue");
        if (venueName != null && (venueName.codePointCount(0, venueName.length()) < 2 || venueName.codePointCount(0, venueName.length()) > 120)) {
            problems.add("The venue name needs 2 to 120 characters.");
            venueName = null;
        }
        UUID venueId = venueName == null ? null : venues.get(venueName.toLowerCase(Locale.ROOT));
        boolean createVenue = venueName != null && venueId == null && lat != null && lng != null;
        if (venueId == null && !createVenue && !locationGiven)
            problems.add(venueName == null ? "Say where it is: a venue we know, or lat and lng."
                    : "The venue \u201C" + abbreviate(venueName) + "\u201D isn't known yet. Add lat and lng so it can be created for review.");
        String address = v.get("address");
        if (address != null && address.length() > 300) problems.add("The address is longer than 300 characters.");

        BigDecimal min = price("price_min", v.get("price_min"), problems), max = price("price_max", v.get("price_max"), problems);
        if (min != null && max != null && max.compareTo(min) < 0) problems.add("The maximum price is below the minimum.");
        String currency = v.get("currency") == null ? city.currency() : v.get("currency").toUpperCase(Locale.ROOT);
        if (!currency.matches("[A-Z]{3}") || !validCurrency(currency)) problems.add("The currency must be a 3-letter code such as INR.");
        String url = null;
        if (v.get("booking_url") != null) {
            try {
                url = Text.httpsUrl("booking_url", v.get("booking_url"));
            } catch (ApiException e) {
                problems.add("The booking_url must be a full https:// link.");
            }
        }
        String externalId = v.get("external_id");
        if (externalId != null && externalId.length() > 120) problems.add("The external_id is longer than 120 characters.");

        String organizerName = v.get("organizer");
        UUID organizerId = organizerName == null ? null : organizers.get(organizerName.toLowerCase(Locale.ROOT));
        String missing = organizerName != null && organizerId == null ? abbreviate(organizerName) : null;
        return new Parsed(title, description, category, starts, ends, venueId, venueName, address, lat, lng, min, max, currency, url, organizerId, missing, externalId, createVenue);
    }

    private UUID createVenue(City city, UUID actor, Parsed parsed) {
        String base = Text.slug(parsed.venueName(), 70);
        for (int attempt = 0; attempt < 6; attempt++) {
            String slug = attempt == 0 ? base : base + "-" + Text.slugSuffix();
            var id = db.one("INSERT INTO irl.venues (city_id, slug, name, address, location, status, source, created_by) VALUES (:c, :slug, :name, :address, " + Geo.POINT
                            + ", 'pending_review', 'admin', :by) ON CONFLICT (city_id, slug) DO NOTHING RETURNING id",
                    Db.p("c", city.id(), "slug", slug, "name", parsed.venueName(), "address", parsed.address(), "lat", parsed.lat(), "lng", parsed.lng(), "by", actor),
                    (rs, i) -> Db.uuid(rs, "id"));
            if (id.isPresent()) return id.get();
        }
        throw new IllegalStateException("No free venue slug");
    }

    private Map<String, String> categories() {
        Map<String, String> map = new HashMap<>();
        db.list("SELECT id, name_en, name_hi FROM irl.categories", Db.p(), (rs, i) -> {
            map.put(rs.getString("id").toLowerCase(Locale.ROOT), rs.getString("id"));
            map.put(rs.getString("name_en").toLowerCase(Locale.ROOT), rs.getString("id"));
            map.put(rs.getString("name_hi").toLowerCase(Locale.ROOT), rs.getString("id"));
            return 0;
        });
        return map;
    }

    private Map<String, UUID> lookup(String sql, org.springframework.jdbc.core.namedparam.MapSqlParameterSource params) {
        Map<String, UUID> map = new HashMap<>();
        db.list(sql, params, (rs, i) -> {
            map.putIfAbsent(rs.getString("n"), Db.uuid(rs, "id"));
            return 0;
        });
        return map;
    }

    private static Instant time(String field, String text, ZoneId zone, List<String> problems) {
        if (text == null) {
            problems.add("The " + field + " is required.");
            return null;
        }
        try {
            return OffsetDateTime.parse(text).toInstant();
        } catch (DateTimeParseException ignored) {
            // try the local forms below
        }
        try {
            return LocalDateTime.parse(text.replace(' ', 'T')).atZone(zone).toInstant();
        } catch (DateTimeParseException ignored) {
            // try a plain date
        }
        try {
            return LocalDate.parse(text).atStartOfDay(zone).toInstant();
        } catch (DateTimeParseException e) {
            problems.add("The " + field + " \u201C" + abbreviate(text) + "\u201D isn't a date and time. Use 2026-12-31 18:30 (city time) or 2026-12-31T18:30:00+05:30.");
            return null;
        }
    }

    private static Double number(String field, String text, List<String> problems) {
        if (text == null) return null;
        try {
            double value = Double.parseDouble(text);
            if (Double.isNaN(value) || Double.isInfinite(value)) throw new NumberFormatException();
            return value;
        } catch (NumberFormatException e) {
            problems.add("The " + field + " \u201C" + abbreviate(text) + "\u201D isn't a number.");
            return null;
        }
    }

    private static BigDecimal price(String field, String text, List<String> problems) {
        if (text == null) return null;
        try {
            BigDecimal value = new BigDecimal(text.replace(",", ""));
            if (value.signum() < 0 || value.compareTo(new BigDecimal("99999999")) > 0) throw new NumberFormatException();
            return value.setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            problems.add("The " + field + " \u201C" + abbreviate(text) + "\u201D isn't a price of 0 or more.");
            return null;
        }
    }

    private static boolean validCurrency(String code) {
        try {
            Currency.getInstance(code);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static String abbreviate(String text) {
        return text.length() <= 40 ? text : text.substring(0, 37) + "...";
    }
}
