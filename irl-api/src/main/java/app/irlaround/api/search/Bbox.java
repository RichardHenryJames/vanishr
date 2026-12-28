package app.irlaround.api.search;

import app.irlaround.api.common.ApiException;

/** A map viewport "west,south,east,north" in degrees. */
public record Bbox(double west, double south, double east, double north) {
    public static Bbox parse(String value) {
        if (value == null || value.isBlank()) return null;
        String[] parts = value.split(",");
        if (parts.length != 4) throw ApiException.invalid("bbox", "Use bbox=west,south,east,north.");
        double[] n = new double[4];
        try {
            for (int i = 0; i < 4; i++) n[i] = Double.parseDouble(parts[i].strip());
        } catch (NumberFormatException e) {
            throw ApiException.invalid("bbox", "Use bbox=west,south,east,north.");
        }
        for (double d : n) if (Double.isNaN(d) || Double.isInfinite(d)) throw ApiException.invalid("bbox", "Use bbox=west,south,east,north.");
        if (n[0] < -180 || n[2] > 180 || n[1] < -90 || n[3] > 90 || n[0] >= n[2] || n[1] >= n[3])
            throw ApiException.invalid("bbox", "The map area is not valid.");
        return new Bbox(n[0], n[1], n[2], n[3]);
    }

    /** SQL fragment using the GiST index (&&) plus an exact check, for a geography column. Binds :bw, :bs, :be, :bn. */
    public static String sql(String column) {
        return column + " && ST_MakeEnvelope(:bw, :bs, :be, :bn, 4326)::geography AND ST_X(" + column + "::geometry) BETWEEN :bw AND :be AND ST_Y("
                + column + "::geometry) BETWEEN :bs AND :bn";
    }

    public org.springframework.jdbc.core.namedparam.MapSqlParameterSource bind(org.springframework.jdbc.core.namedparam.MapSqlParameterSource p) {
        return p.addValue("bw", west).addValue("bs", south).addValue("be", east).addValue("bn", north);
    }
}
