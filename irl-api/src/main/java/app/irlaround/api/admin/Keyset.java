package app.irlaround.api.admin;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

/** Keyset pagination over (time, id): the filter and the ordering that go with an opaque cursor. */
public final class Keyset {
    private Keyset() { }

    /** Adds the "after the cursor" condition to a query that already has a WHERE clause. */
    public static void after(StringBuilder sql, MapSqlParameterSource params, String cursor, String timeColumn, String idColumn, boolean ascending,
                             boolean uuidId) {
        Cursors.TimeKey key = Cursors.decodeTime(cursor);
        if (key == null) return;
        Object id;
        try {
            id = uuidId ? UUID.fromString(key.id()) : (Object) Long.parseLong(key.id());
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("cursor", "The page cursor is not valid.");
        }
        Db.add(params, "kt", key.time());
        Db.add(params, "ki", id);
        sql.append(" AND (").append(timeColumn).append(", ").append(idColumn).append(ascending ? ") > " : ") < ").append("(:kt, :ki)");
    }

    public static String order(String timeColumn, String idColumn, boolean ascending) {
        String direction = ascending ? " ASC" : " DESC";
        return " ORDER BY " + timeColumn + direction + ", " + idColumn + direction;
    }

    /** Builds a page from limit+1 rows: the cursor points at the last shown row. */
    public static <R, T> Cursors.Page<T> page(List<R> rows, int limit, java.util.function.Function<R, Instant> time,
                                              java.util.function.Function<R, Object> id, java.util.function.Function<List<R>, List<T>> map) {
        return Cursors.page(rows, limit, row -> Cursors.encodeTime(time.apply(row), id.apply(row)), map);
    }
}
