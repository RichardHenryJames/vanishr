package app.vanishr.android;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.view.MotionEvent;
import android.view.View;
import android.view.animation.LinearInterpolator;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * A radar of the people nearby. Distance is real, rounded to the same steps as the list, but the angle of a dot is only a stable
 * arbitrary spread: it says nothing about which direction a person is in.
 */
final class RadarView extends View {
    private record Dot(Nearby.Person person, float angle, float fraction) { }

    private final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG), fill = new Paint(Paint.ANTI_ALIAS_FLAG), sweep = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG), halo = new Paint(Paint.ANTI_ALIAS_FLAG), label = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final List<Dot> dots = new ArrayList<>();
    private int radiusKm = 25;
    private boolean distances = true;
    private float phase;
    private ValueAnimator spin;
    private Consumer<UUID> onPerson;

    RadarView(Context context) {
        super(context);
        ring.setStyle(Paint.Style.STROKE); ring.setStrokeWidth(dp(1));
        halo.setStyle(Paint.Style.FILL);
        label.setTextSize(dp(10)); label.setTextAlign(Paint.Align.LEFT);
        setSaveEnabled(false);
        setFilterTouchesWhenObscured(true);
    }

    private float dp(int value) { return value * getResources().getDisplayMetrics().density; }

    /** Spreads nearby IDs apart, so that two accounts with alike IDs do not sit on top of each other. */
    private static long mix(long value) {
        value ^= value >>> 33; value *= 0xff51afd7ed558ccdL; value ^= value >>> 33; value *= 0xc4ceb9fe1a85ec53L; value ^= value >>> 33;
        return value;
    }

    void onPerson(Consumer<UUID> listener) { onPerson = listener; }

    /** The sweep alone, with no distance labels: the animation while random chat searches. */
    void searching() { distances = false; show(List.of(), 25); }

    void show(List<Nearby.Person> people, int radiusKm) {
        this.radiusKm = radiusKm;
        dots.clear();
        int[] buckets = {0, 10, 25, 50, 100};
        for (Nearby.Person person : people) {
            int index = 0;
            for (int i = 0; i < buckets.length; i++) if (buckets[i] == person.distanceKm()) index = i;
            float inner = index == 0 ? 0f : buckets[index - 1], outer = buckets[index];
            float fraction = index == 0 ? 0.14f : Math.min(1f, ((inner + outer) / 2f) / radiusKm);
            long hash = mix(person.userId().getLeastSignificantBits() ^ person.userId().getMostSignificantBits());
            float angle = (float) ((Math.floorMod(hash, 3600L)) / 3600.0 * Math.PI * 2);
            // Dots in the same ring are spread by their own arbitrary angle and nudged in or out so that they rarely sit on each other.
            float nudge = ((Math.floorMod(hash >>> 12, 100L)) / 100f - 0.5f) * 0.12f;
            dots.add(new Dot(person, angle, Math.max(0.1f, Math.min(0.96f, fraction + nudge))));
        }
        setContentDescription(people.isEmpty() ? null : getResources().getString(R.string.nb_radar_desc, people.size()));
        invalidate();
    }

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (ValueAnimator.areAnimatorsEnabled()) {
            spin = ValueAnimator.ofFloat(0f, 360f);
            spin.setDuration(5000); spin.setRepeatCount(ValueAnimator.INFINITE); spin.setInterpolator(new LinearInterpolator());
            spin.addUpdateListener(animation -> { phase = (float) animation.getAnimatedValue(); invalidate(); });
            spin.start();
        }
    }

    @Override protected void onDetachedFromWindow() {
        if (spin != null) { spin.cancel(); spin = null; }
        super.onDetachedFromWindow();
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        setMeasuredDimension(width, Math.min(width, (int) dp(280)));
    }

    private float outerRadius() { return Math.min(getWidth(), getHeight()) / 2f - dp(8); }

    @Override protected void onDraw(Canvas canvas) {
        float cx = getWidth() / 2f, cy = getHeight() / 2f, outer = outerRadius();
        fill.setShader(new RadialGradient(cx, cy, outer, new int[]{Ui.TINT, Ui.SURFACE}, new float[]{0.2f, 1f}, Shader.TileMode.CLAMP));
        canvas.drawCircle(cx, cy, outer, fill);
        fill.setShader(null);
        ring.setColor(Ui.LINE);
        label.setColor(Ui.MUTED);
        for (int bucket : new int[]{10, 25, 50, 100}) {
            if (bucket > radiusKm) continue;
            float radius = outer * bucket / radiusKm;
            canvas.drawCircle(cx, cy, radius, ring);
            if (distances) canvas.drawText(getResources().getString(R.string.nb_km, bucket), cx + radius * 0.707f + dp(2), cy - radius * 0.707f + dp(10), label);
        }
        canvas.drawCircle(cx, cy, outer, ring);
        if (spin != null) {
            int accent = Ui.ACCENT;
            sweep.setShader(new SweepGradient(cx, cy, new int[]{Color.TRANSPARENT, Color.TRANSPARENT, Color.argb(70, Color.red(accent), Color.green(accent), Color.blue(accent))},
                    new float[]{0f, 0.75f, 1f}));
            canvas.save();
            canvas.rotate(phase, cx, cy);
            canvas.drawCircle(cx, cy, outer, sweep);
            canvas.restore();
        }
        for (Dot item : dots) {
            float x = cx + (float) Math.cos(item.angle()) * item.fraction() * outer, y = cy + (float) Math.sin(item.angle()) * item.fraction() * outer;
            boolean now = item.person().activity() != null;
            int color = now ? Ui.WARM : item.person().sharedInterests() > 0 ? Ui.ACCENT : Ui.BLUE;
            halo.setColor(Color.argb(60, Color.red(color), Color.green(color), Color.blue(color)));
            canvas.drawCircle(x, y, dp(now ? 13 : 10), halo);
            dot.setColor(color);
            canvas.drawCircle(x, y, dp(now ? 6 : 5), dot);
        }
        // "You": a white disc with a green ring, so that it is never mistaken for a person.
        halo.setColor(Color.argb(70, Color.red(Ui.PRIMARY), Color.green(Ui.PRIMARY), Color.blue(Ui.PRIMARY)));
        canvas.drawCircle(cx, cy, dp(13), halo);
        dot.setColor(Color.WHITE);
        canvas.drawCircle(cx, cy, dp(8), dot);
        ring.setColor(Ui.PRIMARY); ring.setStrokeWidth(dp(3));
        canvas.drawCircle(cx, cy, dp(7), ring);
        ring.setStrokeWidth(dp(1));
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) return onPerson != null && !dots.isEmpty();
        if (event.getActionMasked() != MotionEvent.ACTION_UP || onPerson == null) return false;
        float cx = getWidth() / 2f, cy = getHeight() / 2f, outer = outerRadius(), reach = dp(26);
        Dot nearest = null;
        float best = reach * reach;
        for (Dot item : dots) {
            float x = cx + (float) Math.cos(item.angle()) * item.fraction() * outer, y = cy + (float) Math.sin(item.angle()) * item.fraction() * outer;
            float distance = (x - event.getX()) * (x - event.getX()) + (y - event.getY()) * (y - event.getY());
            if (distance < best) { best = distance; nearest = item; }
        }
        if (nearest == null) return false;
        performClick();
        onPerson.accept(nearest.person().userId());
        return true;
    }

    @Override public boolean performClick() { return super.performClick(); }
}
