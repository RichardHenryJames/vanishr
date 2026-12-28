package app.irlaround.api.common;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Database access for the platform schema. Constructing it applies the platform migrations (classpath:db/irl, history in
 * irl.flyway_schema_history), independently of the legacy relay's Flyway configuration.
 */
@Component
public class Db {
    private final NamedParameterJdbcTemplate jdbc;

    public Db(DataSource dataSource) {
        Flyway.configure().dataSource(dataSource).schemas("irl").defaultSchema("irl")
                .locations("classpath:db/irl").load().migrate();
        this.jdbc = new NamedParameterJdbcTemplate(dataSource);
    }

    /** Named parameters from alternating name/value pairs. Instants and enums are converted. */
    public static MapSqlParameterSource p(Object... pairs) {
        MapSqlParameterSource source = new MapSqlParameterSource();
        for (int i = 0; i < pairs.length; i += 2) add(source, (String) pairs[i], pairs[i + 1]);
        return source;
    }

    public static MapSqlParameterSource add(MapSqlParameterSource source, String name, Object value) {
        if (value instanceof Instant instant) value = OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
        else if (value instanceof Enum<?> e) value = e.name();
        return source.addValue(name, value);
    }

    public <T> List<T> list(String sql, MapSqlParameterSource params, RowMapper<T> mapper) {
        return jdbc.query(sql, params, mapper);
    }

    public <T> Optional<T> one(String sql, MapSqlParameterSource params, RowMapper<T> mapper) {
        List<T> rows = jdbc.query(sql, params, mapper);
        return rows.isEmpty() ? Optional.empty() : Optional.ofNullable(rows.get(0));
    }

    public <T> List<T> column(String sql, MapSqlParameterSource params, Class<T> type) {
        return jdbc.queryForList(sql, params, type);
    }

    public int update(String sql, MapSqlParameterSource params) {
        return jdbc.update(sql, params);
    }

    public <T> T value(String sql, MapSqlParameterSource params, Class<T> type) {
        return jdbc.queryForObject(sql, params, type);
    }

    public long count(String sql, MapSqlParameterSource params) {
        Long result = jdbc.queryForObject(sql, params, Long.class);
        return result == null ? 0 : result;
    }

    public boolean exists(String sql, MapSqlParameterSource params) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (" + sql + ")", params, Boolean.class));
    }

    /** Executes one batched statement. */
    public void batch(String sql, Collection<MapSqlParameterSource> rows) {
        if (!rows.isEmpty()) jdbc.batchUpdate(sql, rows.toArray(MapSqlParameterSource[]::new));
    }

    public static UUID uuid(ResultSet rs, String column) throws SQLException {
        return rs.getObject(column, UUID.class);
    }

    public static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    public static Double nullableDouble(ResultSet rs, String column) throws SQLException {
        double value = rs.getDouble(column);
        return rs.wasNull() ? null : value;
    }

    public static Integer nullableInt(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }

    public static List<String> strings(ResultSet rs, String column) throws SQLException {
        java.sql.Array array = rs.getArray(column);
        if (array == null) return List.of();
        return java.util.Arrays.stream((Object[]) array.getArray()).map(String::valueOf).toList();
    }

    public static List<UUID> uuids(ResultSet rs, String column) throws SQLException {
        java.sql.Array array = rs.getArray(column);
        if (array == null) return List.of();
        return java.util.Arrays.stream((Object[]) array.getArray()).map(o -> o instanceof UUID u ? u : UUID.fromString(o.toString())).toList();
    }
}
