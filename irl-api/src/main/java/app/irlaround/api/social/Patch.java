package app.irlaround.api.social;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Iterator;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;

/** Typed access to a PATCH body so that "absent" and "null" can be told apart. Unknown fields are rejected. */
public final class Patch {
    private final JsonNode node;

    private Patch(JsonNode node) {
        this.node = node;
    }

    public static Patch of(JsonNode body, Set<String> allowed) {
        if (body == null || !body.isObject()) throw ApiException.badRequest("The request is not valid.");
        for (Iterator<String> names = body.fieldNames(); names.hasNext(); ) {
            String name = names.next();
            if (!allowed.contains(name)) throw ApiException.invalid(name, "This field can't be changed.");
        }
        return new Patch(body);
    }

    public boolean isEmpty() {
        return node.isEmpty();
    }

    public boolean has(String field) {
        return node.has(field);
    }

    /** Cleaned text, or null for JSON null and blank text. */
    public String text(String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) return null;
        if (!value.isTextual()) throw ApiException.invalid(field, "Enter text.");
        return Text.clean(value.asText());
    }

    public UUID uuid(String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) return null;
        try {
            return UUID.fromString(value.asText());
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid(field, "That id is not valid.");
        }
    }

    public Integer integer(String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) return null;
        if (!value.isIntegralNumber() || !value.canConvertToInt()) throw ApiException.invalid(field, "Enter a whole number.");
        return value.asInt();
    }

    public Instant instant(String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) return null;
        try {
            return Instant.parse(value.asText());
        } catch (DateTimeParseException e) {
            throw ApiException.invalid(field, "Use a date and time like 2026-12-31T18:30:00Z.");
        }
    }
}
