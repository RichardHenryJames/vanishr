package app.irlaround.api.common;

import java.sql.ResultSet;
import java.sql.SQLException;
import app.irlaround.api.model.Dtos.LatLng;

/** Geography helpers. Coordinates are never logged or stored for users. */
public final class Geo {
    /** SQL for a geography point from named parameters :lng and :lat. */
    public static final String POINT = "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography";

    private Geo() { }

    /** Select list fragment for a nullable geography column, read back with {@link #read}. */
    public static String columns(String column, String prefix) {
        return "ST_Y(" + column + "::geometry) AS " + prefix + "_lat, ST_X(" + column + "::geometry) AS " + prefix + "_lng";
    }

    public static LatLng read(ResultSet rs, String prefix) throws SQLException {
        double lat = rs.getDouble(prefix + "_lat");
        if (rs.wasNull()) return null;
        double lng = rs.getDouble(prefix + "_lng");
        return new LatLng(round(lat), round(lng));
    }

    /** Rounds to 6 decimals (about 11 cm), which is enough for a venue and keeps payloads small. */
    public static double round(double degrees) {
        return Math.round(degrees * 1_000_000d) / 1_000_000d;
    }

    public static void validate(String field, Double lat, Double lng) {
        if (lat == null || lng == null || lat.isNaN() || lng.isNaN() || lat < -90 || lat > 90 || lng < -180 || lng > 180)
            throw ApiException.invalid(field, "Enter a valid location.");
    }

    /** Both present and valid, or both absent. */
    public static LatLng optional(String field, Double lat, Double lng) {
        if (lat == null && lng == null) return null;
        validate(field, lat, lng);
        return new LatLng(lat, lng);
    }

    /** Great-circle distance in kilometres. */
    public static double haversineKm(double lat1, double lng1, double lat2, double lng2) {
        double dLat = Math.toRadians(lat2 - lat1), dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** Distance rounded to 0.1 km for display; null when unknown. */
    public static Double km(Double meters) {
        return meters == null ? null : Math.round(meters / 100d) / 10d;
    }
}
