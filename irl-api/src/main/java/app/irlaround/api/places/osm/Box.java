package app.irlaround.api.places.osm;

/**
 * The bounding box of a way or relation ({@code out bb} in Overpass), used to tell a neighbourhood lawn from a city park and to spot the
 * same place mapped twice (a point inside the outline). Its area is an upper bound of the real one.
 */
public record Box(double minLat, double minLon, double maxLat, double maxLon) {
    private static final double METRES_PER_DEGREE = 111_320;

    public double areaSquareMetres() {
        double height = (maxLat - minLat) * METRES_PER_DEGREE;
        double width = (maxLon - minLon) * METRES_PER_DEGREE * Math.cos(Math.toRadians((minLat + maxLat) / 2));
        return Math.max(0, height) * Math.max(0, width);
    }

    public boolean contains(double lat, double lon, double marginMetres) {
        double dLat = marginMetres / METRES_PER_DEGREE;
        double dLon = dLat / Math.max(0.1, Math.cos(Math.toRadians(lat)));
        return lat >= minLat - dLat && lat <= maxLat + dLat && lon >= minLon - dLon && lon <= maxLon + dLon;
    }
}
