package app.vanishr.android;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Nearby: opt-in discovery of adults in the same area. The phone turns its approximate location into the index of a grid cell about
 * 5.5 km across and sends only that, together with a nickname and choices from fixed lists. Two people can talk only after both have said hi.
 */
final class Nearby {
    static final double CELL_DEGREES = 0.05;
    static final int MAX_INTERESTS = 8;
    static final int INTERESTS = 24;
    static final int ACTIVITIES = 12;
    static final int ACTIVITY_MINUTES = 120;
    static final int[] RADII = {25, 50, 100};
    private static final long RECENT_FIX = 6L * 3_600_000;
    private static final long FIX_WAIT = 8_000;

    record Cell(int x, int y) { }
    record Mine(String nickname, long interests, Integer activity, long activityUntil, long visibleUntil) { }
    record Person(UUID userId, String nickname, long interests, int sharedInterests, Integer activity, int distanceKm, long activeAt, boolean waved) { }
    record Incoming(UUID userId, String nickname, long interests, int sharedInterests, Integer activity, int distanceKm, long createdAt) { }
    record Match(UUID userId, long createdAt) { }
    record Inbox(List<Incoming> incoming, List<Match> matches, int outgoing) { }
    record WaveResult(boolean matched) { }
    record Update(int cellX, int cellY, String nickname, long interests, Integer activity, int activityMinutes, boolean adult) { }

    enum Age { INVALID, UNDER, ADULT }

    /** Latitude and longitude of the city centres in R.array.nb_city_names, in the same order. */
    static final double[][] CITIES = {
        {28.61, 77.21}, {19.08, 72.88}, {12.97, 77.59}, {17.39, 78.49}, {13.08, 80.27}, {22.57, 88.36}, {18.52, 73.86}, {23.02, 72.57},
        {26.91, 75.79}, {26.85, 80.95}, {30.73, 76.78}, {23.26, 77.41}, {22.72, 75.86}, {25.59, 85.14}, {21.15, 79.09}, {9.93, 76.27},
        {21.17, 72.83}, {17.69, 83.22}, {11.02, 76.96}, {26.14, 91.74}, {20.30, 85.82}, {23.34, 85.31}, {30.32, 78.03}, {28.54, 77.39},
        {28.46, 77.03}, {30.90, 75.86}, {25.32, 82.97}, {8.52, 76.94}, {21.25, 81.63}, {22.31, 73.18}};

    private Nearby() { }

    /** The grid cell a position falls in; the position itself is not kept. */
    static Cell cell(double latitude, double longitude) {
        int x = (int) Math.floor((longitude + 180) / CELL_DEGREES), y = (int) Math.floor((latitude + 90) / CELL_DEGREES);
        return new Cell(Math.max(0, Math.min(7200, x)), Math.max(0, Math.min(3600, y)));
    }

    /** Checks a typed date of birth on this phone; neither the date nor the age is stored or sent. */
    static Age age(int day, int month, int year, LocalDate today) {
        LocalDate born;
        try { born = LocalDate.of(year, month, day); }
        catch (DateTimeException invalid) { return Age.INVALID; }
        if (year < 1900 || born.isAfter(today)) return Age.INVALID;
        return Period.between(born, today).getYears() >= 18 ? Age.ADULT : Age.UNDER;
    }

    static boolean has(long interests, int index) { return (interests >> index & 1L) != 0; }

    static long toggle(long interests, int index) { return interests ^ (1L << index); }

    /** Whether this phone has been told Nearby is for adults only and the person is under 18; remembered for a day. */
    static boolean blockedAsMinor(Context context) {
        return context.getSharedPreferences("preferences", Context.MODE_PRIVATE).getLong("nearby-minor-until", 0) > System.currentTimeMillis();
    }

    static void markMinor(Context context) {
        context.getSharedPreferences("preferences", Context.MODE_PRIVATE).edit().putLong("nearby-minor-until", System.currentTimeMillis() + 86_400_000L).apply();
    }

    static boolean locationGranted(Context context) {
        return context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * The approximate cell of this phone, or null when there is no fix. Only the coarse permission is used, so Android itself hands out
     * an approximate position; it is turned into a cell at once and not stored.
     */
    static void locate(Context context, Consumer<Cell> result) {
        Handler main = new Handler(Looper.getMainLooper());
        LocationManager manager = context.getSystemService(LocationManager.class);
        if (manager == null || !locationGranted(context)) { result.accept(null); return; }
        List<String> providers = Build.VERSION.SDK_INT >= 31
                ? List.of(LocationManager.FUSED_PROVIDER, LocationManager.NETWORK_PROVIDER) : List.of(LocationManager.NETWORK_PROVIDER);
        Location best = null;
        for (String provider : providers) {
            try {
                Location last = manager.getLastKnownLocation(provider);
                if (last != null && System.currentTimeMillis() - last.getTime() < RECENT_FIX && (best == null || last.getTime() > best.getTime())) best = last;
            } catch (SecurityException | IllegalArgumentException unavailable) { /* this provider cannot answer */ }
        }
        if (best != null) { result.accept(cell(best.getLatitude(), best.getLongitude())); return; }
        boolean[] answered = {false};
        CancellationSignal cancel = new CancellationSignal();
        Consumer<Location> done = location -> main.post(() -> {
            if (answered[0]) return;
            answered[0] = true; cancel.cancel();
            result.accept(location == null ? null : cell(location.getLatitude(), location.getLongitude()));
        });
        int asked = 0;
        for (String provider : providers) {
            try {
                if (!manager.isProviderEnabled(provider)) continue;
                if (Build.VERSION.SDK_INT >= 30) manager.getCurrentLocation(provider, cancel, context.getMainExecutor(), done::accept);
                else manager.requestSingleUpdate(provider, new android.location.LocationListener() {
                    @Override public void onLocationChanged(Location location) { done.accept(location); }
                    @Override public void onProviderEnabled(String name) { }
                    @Override public void onProviderDisabled(String name) { }
                    @Override public void onStatusChanged(String name, int status, android.os.Bundle extras) { }
                }, Looper.getMainLooper());
                asked++;
            } catch (SecurityException | IllegalArgumentException unavailable) { /* try the next provider */ }
        }
        if (asked == 0) { done.accept(null); return; }
        main.postDelayed(() -> done.accept(null), FIX_WAIT);
    }

    /** The relay calls for Nearby, made with the signed-in account's session. */
    static final class Api {
        private final ChatEngine engine;

        Api(ChatEngine engine) { this.engine = engine; }

        /** The person's own nearby profile, or null when they are not in Nearby (or it has expired). */
        Mine mine() throws Exception {
            try { return engine.groupApi().call("GET", "/nearby/profile", null, Mine.class); }
            catch (RelayApi.ApiFailure failure) { if (failure.status == 404) return null; throw failure; }
        }

        Mine update(Update update) throws Exception { return engine.groupApi().call("PUT", "/nearby/profile", update, Mine.class); }

        void remove() throws Exception { engine.groupApi().call("DELETE", "/nearby/profile", null, Void.class); }

        Person[] people(int radiusKm) throws Exception {
            Person[] people = engine.groupApi().call("GET", "/nearby/people?radius=" + radiusKm, null, Person[].class);
            return people == null ? new Person[0] : people;
        }

        WaveResult wave(UUID userId) throws Exception { return engine.groupApi().call("POST", "/nearby/waves/" + userId, null, WaveResult.class); }

        void dismiss(UUID userId) throws Exception { engine.groupApi().call("DELETE", "/nearby/waves/" + userId, null, Void.class); }

        Inbox inbox() throws Exception {
            Inbox inbox = engine.groupApi().call("GET", "/nearby/waves", null, Inbox.class);
            return inbox == null ? new Inbox(List.of(), List.of(), 0) : new Inbox(
                    inbox.incoming() == null ? List.of() : inbox.incoming(), inbox.matches() == null ? List.of() : inbox.matches(), inbox.outgoing());
        }

        /** Saves every match as a chat-only contact; returns the people saved just now. A match whose account is gone is skipped. */
        List<UUID> saveMatches(Inbox inbox) throws Exception {
            java.util.ArrayList<UUID> added = new java.util.ArrayList<>();
            for (Match match : inbox.matches()) {
                if (engine.peer(match.userId()) != null) continue;
                try { engine.addNearbyMatch(match.userId()); }
                catch (RelayApi.ApiFailure unavailable) { if (unavailable.status == 404) continue; throw unavailable; }
                added.add(match.userId());
            }
            return added;
        }
    }
}
