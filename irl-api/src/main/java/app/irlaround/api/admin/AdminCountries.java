package app.irlaround.api.admin;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.Country;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Countries are data: an admin adds or enables one and then its cities (with no code change). A country can only be hidden once it has
 * no visible cities, so visible cities always belong to an enabled country.
 */
@Service
public class AdminCountries {
    private static final List<String> FIELDS = List.of("code", "names", "currency", "defaultTimezone", "languages", "status");
    private static final Set<String> ISO_CODES = Set.of(Locale.getISOCountries());
    private static final String SELECT = "SELECT code, names::text AS names, currency, default_timezone, languages, status FROM irl.countries";

    private final Db db;
    private final AuditLog audit;
    private final ObjectMapper json;

    public AdminCountries(Db db, AuditLog audit, ObjectMapper json) {
        this.db = db;
        this.audit = audit;
        this.json = json;
    }

    public Cursors.Page<Country> list(String status, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !AdminCities.STATUSES.contains(status)) throw ApiException.invalid("status", "Use live, coming_soon or hidden.");
        int limit = Cursors.limit(requestedLimit);
        int offset = Cursors.decodeOffset(cursor);
        MapSqlParameterSource p = Db.p("limit", limit + 1, "offset", offset, "status", status == null || status.isBlank() ? null : status);
        List<Country> rows = db.list(SELECT + " WHERE cast(:status AS text) IS NULL OR status = :status ORDER BY code LIMIT :limit OFFSET :offset", p, this::row);
        boolean more = rows.size() > limit;
        return new Cursors.Page<>(more ? rows.subList(0, limit) : rows, more ? Cursors.encodeOffset(offset + limit) : null);
    }

    public Country one(String code) {
        return db.one(SELECT + " WHERE code = :c", Db.p("c", code), this::row).orElseThrow(ApiException::notFound);
    }

    @Transactional
    public Country create(UUID actor, JsonNode body) {
        Map<String, Object> values = validate(body, true);
        String code = (String) values.get("code");
        try {
            db.update("INSERT INTO irl.countries (code, names, currency, default_timezone, languages, status) "
                            + "VALUES (:code, CAST(:names AS jsonb), :currency, :zone, CAST(:languages AS text[]), :status)",
                    Db.p("code", code, "names", values.get("names"), "currency", values.get("currency"), "zone", values.get("defaultTimezone"),
                            "languages", values.get("languages"), "status", values.getOrDefault("status", "coming_soon")));
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("That country already exists.");
        }
        audit.record(actor, "country.create", "country", code, Map.of("status", values.getOrDefault("status", "coming_soon")));
        return one(code);
    }

    @Transactional
    public Country patch(UUID actor, String code, JsonNode body) {
        db.one("SELECT code FROM irl.countries WHERE code = :c FOR UPDATE", Db.p("c", code), (rs, i) -> rs.getString(1)).orElseThrow(ApiException::notFound);
        Map<String, Object> values = validate(body, false);
        if (values.isEmpty()) throw ApiException.badRequest("Send at least one field to change.");
        if ("hidden".equals(values.get("status"))
                && db.exists("SELECT 1 FROM irl.cities WHERE country_code = :c AND status <> 'hidden'", Db.p("c", code)))
            throw ApiException.conflict("Hide this country's cities first.");
        StringBuilder sql = new StringBuilder("UPDATE irl.countries SET code = code");
        MapSqlParameterSource p = Db.p("c", code);
        for (var entry : values.entrySet()) {
            sql.append(switch (entry.getKey()) {
                case "names" -> ", names = CAST(:names AS jsonb)";
                case "languages" -> ", languages = CAST(:languages AS text[])";
                case "defaultTimezone" -> ", default_timezone = :defaultTimezone";
                case "currency" -> ", currency = :currency";
                default -> ", status = :status";
            });
            Db.add(p, entry.getKey(), entry.getValue());
        }
        db.update(sql.append(" WHERE code = :c").toString(), p);
        audit.record(actor, "country.update", "country", code, new LinkedHashMap<>(values));
        return one(code);
    }

    private Map<String, Object> validate(JsonNode body, boolean create) {
        if (body == null || !body.isObject()) throw ApiException.badRequest("Send the country as a JSON object.");
        Map<String, String> errors = new LinkedHashMap<>();
        body.fieldNames().forEachRemaining(name -> {
            if (!FIELDS.contains(name) || !create && name.equals("code")) errors.put(name, "That field can't be set.");
        });
        Map<String, Object> values = new LinkedHashMap<>();
        if (create) {
            String code = AdminCities.text(body, "code", errors);
            if (code == null || !ISO_CODES.contains(code)) errors.putIfAbsent("code", "Use a 2-letter ISO country code such as IN.");
            else values.put("code", code);
        }
        if (create || body.has("names")) names(body.path("names"), values, errors);
        if (create || body.has("currency")) {
            String currency = AdminCities.text(body, "currency", errors);
            if (currency == null || !AdminCities.validCurrency(currency)) errors.putIfAbsent("currency", "Use a 3-letter currency code such as INR.");
            else values.put("currency", currency);
        }
        if (create || body.has("defaultTimezone")) {
            String zone = AdminCities.text(body, "defaultTimezone", errors);
            if (zone == null || !AdminCities.validZone(zone)) errors.putIfAbsent("defaultTimezone", "Use a time zone such as Asia/Kolkata.");
            else values.put("defaultTimezone", zone);
        }
        if (create || body.has("languages")) {
            List<String> languages = new ArrayList<>();
            body.path("languages").forEach(n -> languages.add(n.isTextual() ? n.asText() : ""));
            if (languages.isEmpty() || languages.size() > 10 || languages.stream().anyMatch(l -> !l.matches("[a-z]{2}"))
                    || languages.stream().distinct().count() != languages.size())
                errors.putIfAbsent("languages", "List up to 10 language codes such as [\"en\", \"hi\"].");
            else values.put("languages", "{" + String.join(",", languages) + "}");
        }
        if (body.has("status")) {
            String status = AdminCities.text(body, "status", errors);
            if (status == null || !AdminCities.STATUSES.contains(status)) errors.putIfAbsent("status", "Use live, coming_soon or hidden.");
            else values.put("status", status);
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        return values;
    }

    private void names(JsonNode node, Map<String, Object> values, Map<String, String> errors) {
        Map<String, String> names = new LinkedHashMap<>();
        boolean valid = node.isObject();
        for (var fields = node.fields(); valid && fields.hasNext(); ) {
            var field = fields.next();
            String name = field.getValue().isTextual() ? Text.clean(field.getValue().asText()) : null;
            valid = field.getKey().matches("[a-z]{2}") && name != null && name.codePointCount(0, name.length()) <= 80;
            if (valid) names.put(field.getKey(), name);
        }
        if (!valid || !names.containsKey("en")) {
            errors.putIfAbsent("names", "Give names per language, at least English: { \"en\": \"India\" }.");
            return;
        }
        try {
            values.put("names", json.writeValueAsString(names));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Names could not be written");
        }
    }

    private Country row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        Map<String, String> names;
        try {
            names = json.readValue(rs.getString("names"), new TypeReference<LinkedHashMap<String, String>>() { });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored country names are not readable");
        }
        names.putIfAbsent("hi", names.get("en"));
        return new Country(rs.getString("code"), names, rs.getString("currency").strip(), rs.getString("default_timezone"), Db.strings(rs, "languages"),
                rs.getString("status"));
    }
}
