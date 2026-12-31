package app.irlaround.api.events;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import app.irlaround.api.common.ApiException;

/** "Today", "tomorrow", "weekend" and "week" evaluated in a city's time zone. Weekend is Friday 17:00 to Sunday 23:59. */
public final class Windows {
    private Windows() { }

    /** Half-open interval [start, end). */
    public record Window(Instant start, Instant end) {
        public boolean contains(Instant t) {
            return t != null && !t.isBefore(start) && t.isBefore(end);
        }
    }

    public static Window today(Instant now, ZoneId zone) {
        LocalDate day = now.atZone(zone).toLocalDate();
        return new Window(day.atStartOfDay(zone).toInstant(), day.plusDays(1).atStartOfDay(zone).toInstant());
    }

    public static Window tomorrow(Instant now, ZoneId zone) {
        LocalDate day = now.atZone(zone).toLocalDate().plusDays(1);
        return new Window(day.atStartOfDay(zone).toInstant(), day.plusDays(1).atStartOfDay(zone).toInstant());
    }

    /** The weekend that is under way or, on Monday to Thursday, the coming one. */
    public static Window weekend(Instant now, ZoneId zone) {
        ZonedDateTime local = now.atZone(zone);
        LocalDate day = local.toLocalDate();
        LocalDate friday = switch (local.getDayOfWeek()) {
            case SATURDAY -> day.minusDays(1);
            case SUNDAY -> day.minusDays(2);
            default -> day.with(TemporalAdjusters.nextOrSame(DayOfWeek.FRIDAY));
        };
        return new Window(friday.atTime(17, 0).atZone(zone).toInstant(), friday.plusDays(3).atStartOfDay(zone).toInstant());
    }

    /** The next seven days, plus what is already under way today, so "this week" never hides what "today" shows. */
    public static Window week(Instant now, ZoneId zone) {
        return new Window(today(now, zone).start(), now.plusSeconds(7 * 24 * 3600L));
    }

    /** One of today, tomorrow, weekend, week; null for no filter; anything else is a validation error. */
    public static Window of(String when, Instant now, ZoneId zone) {
        if (when == null || when.isBlank()) return null;
        return switch (when) {
            case "today" -> today(now, zone);
            case "tomorrow" -> tomorrow(now, zone);
            case "weekend" -> weekend(now, zone);
            case "week" -> week(now, zone);
            default -> throw ApiException.invalid("when", "Use today, tomorrow, weekend or week.");
        };
    }
}
