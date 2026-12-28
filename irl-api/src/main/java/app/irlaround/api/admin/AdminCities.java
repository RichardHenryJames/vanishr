package app.irlaround.api.admin;

import java.time.ZoneId;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.City;
import app.irlaround.api.model.Dtos.LatLng;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Cities are data: an admin adds one (or sets it live) with no code change. The time zone must be a real zone id, the currency
 * a real ISO 4217 code, the centre a valid point.
 */
@Service
public class AdminCities {
    static final List<String> STATUSES = List.of("live", "coming_soon", "hidden");
    private static final List<String> FIELDS = List.of("slug", "name", "nameLocal", "countryCode", "timezone", "currency", "locale", "center", "radiusKm",
            "status", "sortOrder");

    private final Db db;
    private final AuditLog audit;

    public AdminCities(Db db, AuditLog audit) {
        this.db = db;
        this.audit = audit;
    }

    /** Ordered by sort order then name; the cursor is a bounded offset because a few hundred cities at most exist. */
    public Cursors.Page<City> list(String status, String q, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !STATUSES.contains(status)) throw ApiException.invalid("status", "Use live, coming_soon or hidden.");
        int limit = Cursors.limit(requestedLimit);
        int offset = Cursors.decodeOffset(cursor);
        MapSqlParameterSource p = Db.p("limit", limit + 1, "offset", offset);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (status != null && !status.isBlank()) {
            sql.append(" AND c.status = :status");
            Db.add(p, "status", status);
        }
        String term = Text.clean(q);
        if (term != null) {
            Db.add(p, "q", "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            sql.append(" AND (c.name ILIKE :q ESCAPE '\\' OR c.slug ILIKE :q ESCAPE '\\')");
        }
        sql.append(" ORDER BY c.sort_order, c.name, c.id LIMIT :limit OFFSET :offset");
        List<City> rows = db.list(sql.toString(), p, AdminCities::row);
        boolean more = rows.size() > limit;
        return new Cursors.Page<>(more ? rows.subList(0, limit) : rows, more ? Cursors.encodeOffset(offset + limit) : null);
    }

    public City one(UUID id) {
        return db.one(select() + " WHERE c.id = :id", Db.p("id", id), AdminCities::row).orElseThrow(ApiException::notFound);
    }

    @Transactional
    public City create(UUID actor, JsonNode body) {
        Map<String, Object> values = validate(body, true, null);
        MapSqlParameterSource p = Db.p("slug", values.get("slug"), "name", values.get("name"), "local", values.get("nameLocal"), "country", values.get("countryCode"),
                "tz", values.get("timezone"), "cur", values.get("currency"), "locale", values.getOrDefault("locale", "en"),
                "radius", values.getOrDefault("radiusKm", 40), "status", values.getOrDefault("status", "coming_soon"));
        LatLng center = (LatLng) values.get("center");
        Db.add(p, "lat", center.lat());
        Db.add(p, "lng", center.lng());
        Object sort = values.get("sortOrder");
        Db.add(p, "sort", sort != null ? sort : db.value("SELECT coalesce(max(sort_order), 0) + 10 FROM irl.cities", Db.p(), Integer.class));
        UUID id;
        try {
            id = db.one("INSERT INTO irl.cities (slug, name, name_local, country_code, timezone, currency, locale, center, radius_km, status, sort_order) "
                    + "VALUES (:slug, :name, :local, :country, :tz, :cur, :locale, " + Geo.POINT + ", :radius, :status, :sort) RETURNING id", p,
                    (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("A city with that slug already exists.");
        }
        audit.record(actor, "city.create", "city", id.toString(), Map.of("slug", values.get("slug"), "status", values.getOrDefault("status", "coming_soon")));
        return one(id);
    }

    @Transactional
    public City patch(UUID actor, UUID id, JsonNode body) {
        City current = db.one(select() + " WHERE c.id = :id FOR UPDATE OF c", Db.p("id", id), AdminCities::row).orElseThrow(ApiException::notFound);
        Map<String, Object> values = validate(body, false, current);
        if (values.isEmpty()) throw ApiException.badRequest("Send at least one field to change.");
        Map<String, String> columns = Map.of("slug", "slug", "name", "name", "nameLocal", "name_local", "countryCode", "country_code", "timezone", "timezone",
                "currency", "currency", "locale", "locale", "radiusKm", "radius_km", "status", "status", "sortOrder", "sort_order");
        StringBuilder sql = new StringBuilder("UPDATE irl.cities SET id = id");
        MapSqlParameterSource p = Db.p("id", id);
        Map<String, Object> changes = new LinkedHashMap<>();
        for (var entry : values.entrySet()) {
            if (entry.getKey().equals("center")) {
                LatLng center = (LatLng) entry.getValue();
                sql.append(", center = ").append(Geo.POINT);
                Db.add(p, "lat", center.lat());
                Db.add(p, "lng", center.lng());
                changes.put("center", "changed");
            } else {
                sql.append(", ").append(columns.get(entry.getKey())).append(" = :").append(entry.getKey());
                Db.add(p, entry.getKey(), entry.getValue());
                changes.put(entry.getKey(), entry.getValue());
            }
        }
        sql.append(" WHERE id = :id");
        try {
            db.update(sql.toString(), p);
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("A city with that slug already exists.");
        }
        audit.record(actor, "city.update", "city", id.toString(), changes);
        return one(id);
    }

    private Map<String, Object> validate(JsonNode body, boolean create, City current) {
        if (body == null || !body.isObject()) throw ApiException.badRequest("Send the city as a JSON object.");
        Map<String, String> errors = new LinkedHashMap<>();
        body.fieldNames().forEachRemaining(name -> {
            if (!FIELDS.contains(name)) errors.put(name, "That field can't be set.");
        });
        Map<String, Object> values = new LinkedHashMap<>();
        if (create || body.has("slug")) {
            String slug = text(body, "slug", errors);
            if (slug == null || !slug.matches("[a-z0-9-]{2,24}")) errors.putIfAbsent("slug", "Use 2 to 24 lower-case letters, digits or hyphens.");
            else values.put("slug", slug);
        }
        if (create || body.has("name")) {
            String name = Text.clean(text(body, "name", errors));
            if (name == null || name.codePointCount(0, name.length()) > 80) errors.putIfAbsent("name", "Use 1 to 80 characters.");
            else values.put("name", name);
        }
        if (body.has("nameLocal")) {
            String local = Text.clean(text(body, "nameLocal", errors));
            if (local != null && local.codePointCount(0, local.length()) > 80) errors.putIfAbsent("nameLocal", "Use at most 80 characters.");
            else values.put("nameLocal", local);
        } else if (create) {
            values.put("nameLocal", null);
        }
        if (create || body.has("countryCode")) {
            String country = text(body, "countryCode", errors);
            if (country == null || !country.matches("[A-Z]{2}")) errors.putIfAbsent("countryCode", "Use a 2-letter country code such as IN.");
            else values.put("countryCode", country);
        }
        if (create || body.has("timezone")) {
            String zone = text(body, "timezone", errors);
            if (zone == null || !ZoneId.getAvailableZoneIds().contains(zone) || !zone.contains("/") && !zone.equals("UTC")) {
                errors.putIfAbsent("timezone", "Use a time zone such as Asia/Kolkata.");
            } else {
                values.put("timezone", zone);
            }
        }
        if (create || body.has("currency")) {
            String currency = text(body, "currency", errors);
            boolean valid = false;
            if (currency != null && currency.matches("[A-Z]{3}")) {
                try {
                    Currency.getInstance(currency);
                    valid = true;
                } catch (IllegalArgumentException ignored) {
                    // not an ISO 4217 code
                }
            }
            if (!valid) errors.putIfAbsent("currency", "Use a 3-letter currency code such as INR.");
            else values.put("currency", currency);
        }
        if (body.has("locale")) {
            String locale = text(body, "locale", errors);
            if (locale == null || !locale.matches("[a-z]{2}(-[A-Z]{2})?")) errors.putIfAbsent("locale", "Use a locale such as en or hi.");
            else values.put("locale", locale);
        }
        if (create || body.has("center")) {
            JsonNode center = body.get("center");
            if (center != null && center.isObject() && center.path("lat").isNumber() && center.path("lng").isNumber()) {
                try {
                    Geo.validate("center", center.get("lat").asDouble(), center.get("lng").asDouble());
                    values.put("center", new LatLng(center.get("lat").asDouble(), center.get("lng").asDouble()));
                } catch (ApiException e) {
                    errors.putIfAbsent("center", "Enter a valid centre point.");
                }
            } else {
                errors.putIfAbsent("center", "Give the centre as { lat, lng }.");
            }
        }
        if (body.has("radiusKm")) {
            JsonNode radius = body.get("radiusKm");
            if (!radius.isIntegralNumber() || radius.asInt() < 1 || radius.asInt() > 200) errors.putIfAbsent("radiusKm", "Use 1 to 200 km.");
            else values.put("radiusKm", radius.asInt());
        }
        if (body.has("status")) {
            String status = text(body, "status", errors);
            if (status == null || !STATUSES.contains(status)) errors.putIfAbsent("status", "Use live, coming_soon or hidden.");
            else values.put("status", status);
        }
        if (body.has("sortOrder")) {
            JsonNode sort = body.get("sortOrder");
            if (!sort.isIntegralNumber() || sort.asInt() < 0 || sort.asInt() > 100_000) errors.putIfAbsent("sortOrder", "Use a number from 0 to 100000.");
            else values.put("sortOrder", sort.asInt());
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        return values;
    }

    private static String text(JsonNode body, String field, Map<String, String> errors) {
        JsonNode node = body.get(field);
        if (node == null || node.isNull()) return null;
        if (!node.isTextual()) {
            errors.putIfAbsent(field, "Use text.");
            return null;
        }
        return node.asText().strip();
    }

    private static String select() {
        return "SELECT c.id, c.slug, c.name, c.name_local, c.country_code, c.timezone, c.currency, c.locale, " + Geo.columns("c.center", "center")
                + ", c.radius_km, c.status FROM irl.cities c";
    }

    private static City row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new City(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), rs.getString("name_local"), rs.getString("country_code").strip(),
                rs.getString("timezone"), rs.getString("currency").strip(), rs.getString("locale"), Geo.read(rs, "center"), rs.getInt("radius_km"),
                rs.getString("status"));
    }
}
