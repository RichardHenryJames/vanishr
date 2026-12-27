package app.vanishr.android;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.os.Handler;
import android.os.Looper;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;

import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * The Nearby sheet: one bottom sheet whose pages are swapped in place, because a second dialog would replace the sheet. The pages walk a
 * newcomer through confirming their age, understanding what location is used, and choosing a nickname and interests; then show a radar,
 * what people are up for right now, who said hi and who is nearby. Nothing here talks to a person except through "say hi", and a chat opens
 * only when both people have said it.
 */
final class NearbyScreen {
    interface Host {
        Activity activity();
        Ui design();
        ChatEngine engine();
        /** Runs the task on the work lane and answers on the main thread. */
        void run(Task task, Runnable done, Consumer<Exception> failed);
        void show(SecureSheet sheet);
        void message(String text);
        void failure(Exception failure);
        void openChat(UUID userId);
        void share(String text);
        void requestLocationPermission();
        /** The ad that goes among the people in Nearby, or null while there is none. */
        default View ad() { return null; }
        /** A place at the end of Nearby that takes an ad when it arrives, or null where there are no ads. */
        default View adSlot() { return null; }
    }

    @FunctionalInterface interface Task { void run() throws Exception; }

    private enum Page { LOADING, INTRO, AGE, LOCATION, CITY, PROFILE, MAIN, HIDDEN, PERSON, REPORT, BLOCK, LEAVE }

    private static final class Snapshot {
        Nearby.Mine mine;
        List<Nearby.Person> people = List.of();
        Nearby.Inbox inbox = new Nearby.Inbox(List.of(), List.of(), 0);
        List<UUID> added = List.of();
    }

    private static final long REFRESH_MILLIS = 30_000;

    private final Host host;
    private final Activity context;
    private final Ui design;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SecureSheet sheet;
    private LinearLayout body;
    private Nearby.Api api;
    private Page page = Page.LOADING;
    private Nearby.Mine mine;
    private List<Nearby.Person> people = List.of();
    private Nearby.Inbox inbox = new Nearby.Inbox(List.of(), List.of(), 0);
    private int radius = 25;
    private Nearby.Cell cell;
    private String nickname = "";
    private long interests;
    private Nearby.Person selected;
    private AccountSafety.Reason reportReason;
    private final Set<UUID> waving = new HashSet<>(), waved = new HashSet<>();
    private final List<UUID> fresh = new ArrayList<>();
    private Runnable afterCell;
    private boolean editing, loadingPeople, open;
    private String error;
    /** The page someone who has not joined yet returns to when a call fails: their filled-in profile once they got that far. */
    private Page newcomerPage = Page.INTRO;
    private int generation;
    private final Runnable refresh = () -> { if (open && (page == Page.MAIN)) reload(); };

    NearbyScreen(Host host) {
        this.host = host; this.context = host.activity(); this.design = host.design();
    }

    // ------------------------------------------------------------------ what this phone remembers

    static boolean active(Context context, ChatEngine engine) {
        return engine != null && engine.account() != null
                && context.getSharedPreferences("preferences", Context.MODE_PRIVATE).getBoolean("nearby-active-" + engine.account().userId(), false);
    }

    private SharedPreferences prefs() { return context.getSharedPreferences("preferences", Context.MODE_PRIVATE); }

    private String key(String name) { return "nearby-" + name + "-" + host.engine().account().userId(); }

    private void loadLocal() {
        nickname = prefs().getString(key("nick"), "");
        interests = prefs().getLong(key("interests"), 0);
        String saved = prefs().getString(key("cell"), "");
        cell = null;
        if (saved.matches("\\d+,\\d+")) {
            String[] parts = saved.split(",");
            cell = new Nearby.Cell(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]));
        }
    }

    private void saveLocal() {
        SharedPreferences.Editor editor = prefs().edit().putString(key("nick"), nickname).putLong(key("interests"), interests);
        if (cell != null) editor.putString(key("cell"), cell.x() + "," + cell.y());
        editor.apply();
    }

    private void setActive(boolean value) {
        SharedPreferences.Editor editor = prefs().edit().putBoolean(key("active"), value);
        if (value) editor.putBoolean(key("joined"), true);
        editor.apply();
    }

    // Whether this person has been in Nearby before. A nickname alone does not say so: random chat saves one too.
    private boolean joined() { return prefs().getBoolean(key("joined"), false); }

    // ------------------------------------------------------------------ small helpers

    private int dp(int value) { return design.dp(value); }
    private String str(int id) { return context.getString(id); }
    private String fmt(int id, Object... args) { return context.getString(id, args); }
    private String[] names(int array) { return context.getResources().getStringArray(array); }

    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(context); layout.setOrientation(LinearLayout.VERTICAL); layout.setSaveEnabled(false); return layout;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(context); layout.setOrientation(LinearLayout.HORIZONTAL); layout.setGravity(Gravity.CENTER_VERTICAL);
        layout.setSaveEnabled(false); return layout;
    }

    private TextView heading(String text) { TextView view = design.text(text, 18, 800, Ui.INK); view.setPadding(0, dp(4), 0, dp(6)); return view; }

    private TextView note(String text, int color) { TextView view = design.text(text, 13, 500, color); view.setPadding(0, dp(4), 0, dp(6)); return view; }

    private TextView section(String text) {
        TextView view = design.text(text, 12, 700, Ui.MUTED); view.setPadding(0, dp(16), 0, dp(8)); return view;
    }

    private void add(LinearLayout parent, View view, int top) {
        ViewGroupMargins.add(parent, view, dp(top));
    }

    private View button(String label, boolean primary, Runnable action) { return design.button(label, primary, action); }

    private Chip chip(String text, boolean checked, Consumer<Boolean> change) { return chip(design, context, text, checked, change); }

    static Chip chip(Ui design, Context context, String text, boolean checked, Consumer<Boolean> change) {
        Chip chip = new Chip(context);
        chip.setText(text); chip.setCheckable(true); chip.setChecked(checked); chip.setCheckedIconVisible(false);
        chip.setTextSize(13); chip.setTypeface(design.font(600));
        int[][] states = {{android.R.attr.state_checked}, {}};
        chip.setChipBackgroundColor(new ColorStateList(states, new int[]{Ui.TINT, Ui.SURFACE}));
        chip.setChipStrokeColor(new ColorStateList(states, new int[]{Ui.ACCENT, Ui.OUTLINE}));
        chip.setChipStrokeWidth(design.dp(1));
        chip.setTextColor(new ColorStateList(states, new int[]{Ui.ACCENT, Ui.INK}));
        chip.setEnsureMinTouchTargetSize(true);
        chip.setOnCheckedChangeListener((view, value) -> change.accept(value));
        return chip;
    }

    private ChipGroup chips() {
        ChipGroup group = new ChipGroup(context);
        group.setChipSpacingHorizontal(dp(8)); group.setChipSpacingVertical(0); group.setSaveEnabled(false);
        return group;
    }

    private String distance(int km) { return km == 0 ? str(R.string.nb_distance_here) : fmt(R.string.nb_distance_about, km); }

    private static String capital(String text) {
        return text.isEmpty() ? text : text.substring(0, text.offsetByCodePoints(0, 1)).toUpperCase(Locale.getDefault()) + text.substring(text.offsetByCodePoints(0, 1));
    }

    private String upFor(Integer activity) {
        String[] labels = names(R.array.nb_activity_names);
        return activity == null || activity < 0 || activity >= labels.length ? "" : fmt(R.string.nb_up_for, labels[activity]);
    }

    /** Interests in common first, then the rest, as a short line. */
    private String interestLine(long theirs) {
        String[] labels = names(R.array.nb_interest_names);
        List<String> shared = new ArrayList<>(), other = new ArrayList<>();
        for (int index = 0; index < Math.min(labels.length, Nearby.INTERESTS); index++) {
            if (!Nearby.has(theirs, index)) continue;
            (Nearby.has(interests, index) ? shared : other).add(labels[index]);
        }
        List<String> all = new ArrayList<>(shared); all.addAll(other);
        if (all.isEmpty()) return "";
        String line = String.join(" \u00B7 ", all.subList(0, Math.min(3, all.size())));
        return all.size() > 3 ? line + " +" + (all.size() - 3) : line;
    }

    private String describe(Exception failure) {
        if (failure instanceof RelayApi.ApiFailure api) {
            switch (api.code) {
                case "nearby_off": return str(R.string.nb_error_off);
                case "adult_required": return str(R.string.nb_error_adult);
                case "nearby_hidden": return str(R.string.nb_hidden_after_reports);
                default: if (api.status == 400) return str(R.string.nb_nickname_error);
            }
            return api.userMessage();
        }
        if (failure instanceof IOException) return str(R.string.nb_connect_error);
        return null;
    }

    private void fail(Exception failure) {
        if (!open) return;
        String text = describe(failure);
        if (text == null) { host.failure(failure); return; }
        if (failure instanceof RelayApi.ApiFailure api && (api.code.equals("nearby_off") || api.code.equals("nearby_hidden"))) {
            mine = null; setActive(false);
            if (api.code.equals("nearby_hidden")) { host.message(text); close(); return; }
        }
        error = text; loadingPeople = false;
        show(mine != null ? Page.MAIN : joined() ? Page.HIDDEN : newcomerPage);
    }

    private void close() { if (sheet != null) sheet.dismiss(); }

    // ------------------------------------------------------------------ opening

    /** True while the sheet is on the screen. */
    boolean isOpen() { return open; }

    /** What follows once this phone's cell is known: a first profile for a newcomer, or a fresh publish for someone who is already in. */
    private Runnable defaultNext() {
        return () -> {
            if (mine == null && !joined()) { editing = false; show(Page.PROFILE); } else publish(null, 0, this::reload);
        };
    }

    /** {@code afterPermission} is the answer to the location prompt when this is the sheet coming back from it, and null otherwise. */
    void open(Boolean afterPermission) {
        ChatEngine engine = host.engine();
        if (engine == null || engine.account() == null || !engine.authenticated()) return;
        api = new Nearby.Api(engine);
        radius = prefs().getInt("nearby-radius", 25);
        loadLocal();
        generation++; error = null; fresh.clear(); selected = null; editing = false; afterCell = null; newcomerPage = Page.INTRO;
        body = column();
        sheet = new SecureSheet.Builder(context).setTitle(str(R.string.nb_title)).setView(body).create();
        sheet.setOnDismissListener(dialog -> { open = false; generation++; ui.removeCallbacks(refresh); sheet = null; body = null; });
        open = true;
        host.show(sheet);
        show(Page.LOADING);
        Snapshot start = new Snapshot();
        int token = generation;
        host.run(() -> start.mine = api.mine(), () -> {
            if (!open || token != generation) return;
            mine = start.mine;
            if (mine != null) { nickname = mine.nickname(); interests = mine.interests(); setActive(true); saveLocal(); }
            else setActive(false);
            if (afterPermission != null) {
                afterCell = defaultNext();
                if (afterPermission) locateThen(afterCell); else { host.message(str(R.string.nb_loc_denied)); show(Page.CITY); }
            } else if (mine != null) {
                boolean stale = cell == null || mine.visibleUntil() - System.currentTimeMillis() < 11L * 3_600_000;
                if (stale) publish(null, 0, this::reload); else reload();
            } else show(joined() ? Page.HIDDEN : Page.INTRO);
        }, this::fail);
    }

    // ------------------------------------------------------------------ data

    private void locateThen(Runnable next) {
        show(Page.LOADING);
        int token = generation;
        Nearby.locate(context, located -> {
            if (!open || token != generation) return;
            if (located == null) { host.message(str(R.string.nb_loc_denied)); show(Page.CITY); return; }
            cell = located; saveLocal();
            if (next != null) next.run();
        });
    }

    /** Publishes the profile (and with it a fresh cell, when this phone has one) for the next 12 hours. */
    private void publish(Integer activity, int minutes, Runnable done) {
        if (cell == null) { afterCell = () -> publish(activity, minutes, done); show(Page.LOCATION); return; }
        int token = generation;
        Nearby.Cell where = cell;
        Integer keep = activity; int keepMinutes = minutes;
        if (keep == null && mine != null && mine.activity() != null && mine.activityUntil() > System.currentTimeMillis()) {
            keep = mine.activity(); keepMinutes = (int) Math.max(15, Math.min(360, (mine.activityUntil() - System.currentTimeMillis()) / 60_000 + 1));
        }
        Integer sendActivity = keep; int sendMinutes = sendActivity == null ? 0 : keepMinutes;
        Snapshot result = new Snapshot();
        host.run(() -> result.mine = api.update(new Nearby.Update(where.x(), where.y(), nickname, interests, sendActivity, sendMinutes, true)),
                () -> {
                    if (!open || token != generation) return;
                    mine = result.mine; setActive(true); saveLocal();
                    if (done != null) done.run();
                }, this::fail);
    }

    private void reload() {
        if (!open) return;
        loadingPeople = true;
        int token = generation;
        Snapshot loaded = new Snapshot();
        int distance = radius;
        host.run(() -> {
            loaded.people = List.of(api.people(distance));
            loaded.inbox = api.inbox();
            loaded.added = api.saveMatches(loaded.inbox);
        }, () -> {
            if (!open || token != generation) return;
            boolean changed = !loaded.people.equals(people) || !loaded.inbox.equals(inbox) || !loaded.added.isEmpty() || error != null
                    || page != Page.MAIN || loadingPeople;
            loadingPeople = false; error = null;
            people = loaded.people; inbox = loaded.inbox;
            for (UUID added : loaded.added) if (!fresh.contains(added)) fresh.add(added);
            if (changed && (page == Page.LOADING || page == Page.MAIN || page == Page.HIDDEN)) show(Page.MAIN);
            ui.removeCallbacks(refresh); ui.postDelayed(refresh, REFRESH_MILLIS);
        }, this::fail);
    }

    private void sayHi(UUID userId) {
        if (!waving.add(userId)) return;
        int token = generation;
        boolean[] matched = {false};
        host.run(() -> matched[0] = api.wave(userId).matched(), () -> {
            waving.remove(userId);
            if (!open || token != generation) return;
            if (matched[0]) reload(); else { waved.add(userId); host.message(str(R.string.nb_hi_sent_toast)); show(page == Page.PERSON ? Page.MAIN : page); }
        }, failure -> { waving.remove(userId); fail(failure); });
    }

    private void notNow(UUID userId) {
        int token = generation;
        host.run(() -> api.dismiss(userId), () -> { if (open && token == generation) reload(); }, this::fail);
    }

    // ------------------------------------------------------------------ pages

    private void show(Page next) {
        if (body == null) return;
        page = next;
        body.removeAllViews();
        switch (next) {
            case LOADING -> loadingPage();
            case INTRO -> introPage();
            case AGE -> agePage();
            case LOCATION -> locationPage();
            case CITY -> cityPage();
            case PROFILE -> profilePage();
            case MAIN -> mainPage();
            case HIDDEN -> hiddenPage();
            case PERSON -> personPage();
            case REPORT -> reportPage();
            case BLOCK -> blockPage();
            case LEAVE -> leavePage();
        }
    }

    private void loadingPage() {
        add(body, note(str(R.string.nb_loading), Ui.MUTED), 24);
    }

    private RadarView demoRadar() {
        RadarView radar = new RadarView(context);
        radar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        List<Nearby.Person> sample = new ArrayList<>();
        int[] steps = {0, 10, 10, 25, 25, 25};
        for (int index = 0; index < steps.length; index++)
            sample.add(new Nearby.Person(UUID.nameUUIDFromBytes(("sample" + index).getBytes()), "", 0, index % 2, index == 2 ? 0 : null, steps[index], 0, false));
        radar.show(sample, 25);
        radar.setContentDescription(null);
        return radar;
    }

    private void bullet(String text, int icon) {
        LinearLayout line = row(); line.setPadding(0, dp(6), 0, dp(6));
        line.addView(design.symbol(icon, 20, Ui.ACCENT));
        TextView label = design.text(text, 13, 500, Ui.INK); label.setPadding(dp(12), 0, 0, 0);
        line.addView(label, new LinearLayout.LayoutParams(0, -2, 1));
        body.addView(line, new LinearLayout.LayoutParams(-1, -2));
    }

    private void introPage() {
        if (error != null) body.addView(note(error, Ui.ERROR));
        body.addView(demoRadar(), new LinearLayout.LayoutParams(-1, -2));
        body.addView(heading(str(R.string.nb_intro_title)));
        body.addView(note(str(R.string.nb_intro_body), Ui.MUTED));
        bullet(str(R.string.nb_point_area), R.drawable.ic_map_pin);
        bullet(str(R.string.nb_point_adults), R.drawable.ic_shield_check);
        bullet(str(R.string.nb_point_mutual), R.drawable.ic_message_circle);
        bullet(str(R.string.nb_point_control), R.drawable.ic_eye_off);
        add(body, button(str(R.string.nb_get_started), true, () -> {
            if (Nearby.blockedAsMinor(context)) { host.message(str(R.string.nb_age_under)); close(); return; }
            error = null;
            show(prefs().getBoolean(key("adult"), false) ? Page.LOCATION : Page.AGE);
        }), 16);
        add(body, button(str(R.string.nb_not_now), false, this::close), 8);
    }

    private void agePage() {
        body.addView(heading(str(R.string.nb_age_title)));
        body.addView(note(str(R.string.nb_age_body), Ui.MUTED));
        ageForm(body, design, context, () -> { prefs().edit().putBoolean(key("adult"), true).apply(); show(Page.LOCATION); },
                () -> { host.message(str(R.string.nb_age_under)); close(); });
        add(body, button(str(R.string.nb_back), false, () -> show(Page.INTRO)), 8);
    }

    /** The date-of-birth form, shared with random chat. The date is checked on this phone only, never stored or sent. */
    static void ageForm(LinearLayout body, Ui design, Context context, Runnable adult, Runnable under) {
        LinearLayout fields = new LinearLayout(context); fields.setSaveEnabled(false);
        Ui.Field day = design.field(context.getString(R.string.nb_day), InputType.TYPE_CLASS_NUMBER),
                month = design.field(context.getString(R.string.nb_month), InputType.TYPE_CLASS_NUMBER),
                year = design.field(context.getString(R.string.nb_year), InputType.TYPE_CLASS_NUMBER);
        day.input().setFilters(new InputFilter[]{new InputFilter.LengthFilter(2)});
        month.input().setFilters(new InputFilter[]{new InputFilter.LengthFilter(2)});
        year.input().setFilters(new InputFilter[]{new InputFilter.LengthFilter(4)});
        fields.addView(day.view(), new LinearLayout.LayoutParams(0, -2, 1));
        LinearLayout.LayoutParams middle = new LinearLayout.LayoutParams(0, -2, 1); middle.setMarginStart(design.dp(8)); middle.setMarginEnd(design.dp(8));
        fields.addView(month.view(), middle);
        fields.addView(year.view(), new LinearLayout.LayoutParams(0, -2, 1.4f));
        ViewGroupMargins.add(body, fields, design.dp(8));
        ViewGroupMargins.add(body, design.button(context.getString(R.string.nb_continue), true, () -> {
            int d, m, y;
            try {
                d = Integer.parseInt(day.input().getText().toString().trim());
                m = Integer.parseInt(month.input().getText().toString().trim());
                y = Integer.parseInt(year.input().getText().toString().trim());
            } catch (NumberFormatException blank) { year.layout().setError(context.getString(R.string.nb_age_error_date)); return; }
            switch (Nearby.age(d, m, y, LocalDate.now())) {
                case INVALID -> year.layout().setError(context.getString(R.string.nb_age_error_date));
                case UNDER -> { Nearby.markMinor(context); under.run(); }
                case ADULT -> adult.run();
            }
        }), design.dp(16));
    }

    private void locationPage() {
        body.addView(design.symbol(R.drawable.ic_map_pin, 36, Ui.ACCENT));
        body.addView(heading(str(R.string.nb_loc_title)));
        body.addView(note(str(R.string.nb_loc_body), Ui.INK));
        Runnable next = afterCell != null ? afterCell : defaultNext();
        afterCell = next;
        add(body, button(str(R.string.nb_continue), true, () -> {
            if (Nearby.locationGranted(context)) locateThen(next); else host.requestLocationPermission();
        }), 16);
        add(body, button(str(R.string.nb_loc_city), false, () -> show(Page.CITY)), 8);
        add(body, button(str(R.string.nb_not_now), false, this::close), 8);
    }

    private void cityPage() {
        body.addView(heading(str(R.string.nb_city_title)));
        String[] cities = names(R.array.nb_city_names);
        for (int index = 0; index < cities.length && index < Nearby.CITIES.length; index++) {
            double[] where = Nearby.CITIES[index];
            View item = button(cities[index], false, () -> {
                cell = Nearby.cell(where[0], where[1]); saveLocal();
                Runnable next = afterCell != null ? afterCell : () -> show(Page.PROFILE);
                next.run();
            });
            add(body, item, 6);
        }
        add(body, button(str(R.string.nb_back), false, () -> show(Page.LOCATION)), 12);
    }

    private void profilePage() {
        if (error != null) body.addView(note(error, Ui.ERROR));
        body.addView(heading(str(R.string.nb_profile_title)));
        Ui.Field name = design.field(str(R.string.nb_nickname), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
        name.input().setFilters(new InputFilter[]{new InputFilter.LengthFilter(24)});
        String suggestion = nickname.isEmpty() ? suggest() : nickname;
        name.input().setText(suggestion);
        add(body, name.view(), 4);
        body.addView(section(str(R.string.nb_interests)));
        long[] chosen = {interests};
        body.addView(interestChips(design, context, chosen, () -> host.message(str(R.string.nb_interests_limit))), new LinearLayout.LayoutParams(-1, -2));
        add(body, button(editing ? str(R.string.nb_save) : str(R.string.nb_save_go), true, () -> {
            String value = name.input().getText().toString().strip().replaceAll("\\s+", " ");
            if (!validNickname(value)) { name.layout().setError(str(R.string.nb_nickname_error)); return; }
            nickname = value; interests = chosen[0]; saveLocal();
            error = null; newcomerPage = Page.PROFILE;
            show(Page.LOADING);
            publish(null, 0, this::reload);
        }), 16);
        add(body, button(str(R.string.nb_back), false, () -> show(editing ? Page.MAIN : Page.INTRO)), 8);
    }

    static boolean validNickname(String value) {
        return value.length() >= 2 && value.length() <= 24 && value.matches("[\\p{L}\\p{M}\\p{N}][\\p{L}\\p{M}\\p{N} ._'-]*[\\p{L}\\p{M}\\p{N}]")
                && value.chars().filter(Character::isDigit).count() <= 4;
    }

    /** The interest picker, shared with random chat; {@code chosen} holds the selection bits. */
    static ChipGroup interestChips(Ui design, Context context, long[] chosen, Runnable tooMany) {
        ChipGroup group = new ChipGroup(context);
        group.setChipSpacingHorizontal(design.dp(8)); group.setChipSpacingVertical(0); group.setSaveEnabled(false);
        String[] labels = context.getResources().getStringArray(R.array.nb_interest_names);
        for (int index = 0; index < Math.min(labels.length, Nearby.INTERESTS); index++) {
            int which = index;
            Chip chip = chip(design, context, labels[index], Nearby.has(chosen[0], index), checked -> {
                if (checked == Nearby.has(chosen[0], which)) return;
                chosen[0] = Nearby.toggle(chosen[0], which);
            });
            chip.setOnClickListener(view -> {
                if (Long.bitCount(chosen[0]) > Nearby.MAX_INTERESTS) {
                    chosen[0] = Nearby.toggle(chosen[0], which); chip.setChecked(false); tooMany.run();
                }
            });
            group.addView(chip);
        }
        return group;
    }

    private String suggest() {
        ChatEngine engine = host.engine();
        String base = engine == null ? "" : engine.displayName();
        base = base == null ? "" : base.strip();
        if (base.contains("@") || base.isEmpty()) return "";
        return base.length() > 24 ? base.substring(0, 24).strip() : base;
    }

    private View personCard(UUID id, String nick, long theirs, Integer activity, int km, View actions, Runnable open) {
        LinearLayout card = column();
        card.setPadding(dp(14), dp(12), dp(14), dp(12));
        card.setBackground(design.background(Ui.SURFACE, 10, Ui.LINE));
        LinearLayout top = row();
        top.addView(design.avatar(nick, 44, design.avatarColor(id)));
        LinearLayout text = column(); text.setPadding(dp(12), 0, 0, 0);
        text.addView(design.text(nick, 14, 700, Ui.INK));
        String line = distance(km) + (activity == null ? "" : " \u00B7 " + upFor(activity));
        TextView detail = design.text(line, 12, 600, activity == null ? Ui.MUTED : Ui.WARM); detail.setPadding(0, dp(3), 0, 0);
        text.addView(detail);
        String interestsLine = interestLine(theirs);
        if (!interestsLine.isEmpty()) {
            TextView likes = design.text(interestsLine, 12, 500, Ui.MUTED); likes.setPadding(0, dp(3), 0, 0); text.addView(likes);
        }
        top.addView(text, new LinearLayout.LayoutParams(0, -2, 1));
        card.addView(top, new LinearLayout.LayoutParams(-1, -2));
        if (actions != null) { LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(-1, -2); size.topMargin = dp(10); card.addView(actions, size); }
        if (open != null) { card.setClickable(true); card.setFocusable(true); card.setOnClickListener(view -> open.run()); }
        return card;
    }

    private View statusBar() {
        LinearLayout bar = row();
        bar.setPadding(dp(12), dp(8), dp(8), dp(8));
        bar.setBackground(design.background(mine != null ? Ui.TINT : Ui.SURFACE, 10, mine != null ? 0 : Ui.LINE));
        View dot = new View(context); dot.setBackground(design.background(mine != null ? Ui.ACCENT : Ui.MUTED, 4, 0));
        bar.addView(dot, new LinearLayout.LayoutParams(dp(8), dp(8)));
        TextView label = design.text(mine != null ? str(R.string.nb_visible) : str(R.string.nb_hidden), 13, 700, Ui.INK); label.setPadding(dp(10), 0, 0, 0);
        bar.addView(label, new LinearLayout.LayoutParams(0, -2, 1));
        android.widget.Button toggle = design.button(mine != null ? str(R.string.nb_hide_me) : str(R.string.nb_show_me), false, this::toggleVisible);
        toggle.setLayoutParams(new LinearLayout.LayoutParams(-2, -2));
        bar.addView(toggle);
        return bar;
    }

    private void toggleVisible() {
        int token = generation;
        if (mine == null) { show(Page.LOADING); publish(null, 0, this::reload); return; }
        host.run(api::remove, () -> {
            if (!open || token != generation) return;
            mine = null; people = List.of(); inbox = new Nearby.Inbox(List.of(), List.of(), 0); setActive(false);
            ui.removeCallbacks(refresh); show(Page.HIDDEN);
        }, this::fail);
    }

    private void mainPage() {
        if (error != null) { body.addView(note(error, Ui.ERROR)); }
        body.addView(statusBar());
        for (UUID id : fresh) {
            ChatEngine.Peer peer = host.engine().peer(id);
            if (peer == null) continue;
            LinearLayout banner = row(); banner.setPadding(dp(12), dp(10), dp(8), dp(10));
            banner.setBackground(design.background(Ui.TINT, 10, Ui.ACCENT));
            TextView text = design.text(fmt(R.string.nb_matched, peer.name()), 13, 700, Ui.INK);
            banner.addView(text, new LinearLayout.LayoutParams(0, -2, 1));
            android.widget.Button openButton = design.button(str(R.string.nb_open_chat), true, () -> { close(); host.openChat(id); });
            openButton.setLayoutParams(new LinearLayout.LayoutParams(-2, -2));
            banner.addView(openButton);
            add(body, banner, 10);
        }
        RadarView radar = new RadarView(context);
        radar.show(people, radius);
        radar.onPerson(id -> { for (Nearby.Person person : people) if (person.userId().equals(id)) { selected = person; show(Page.PERSON); } });
        add(body, radar, 10);
        body.addView(note(str(R.string.nb_radar_note), Ui.MUTED));
        body.addView(section(str(R.string.nb_radius)));
        ChipGroup radii = chips(); radii.setSingleSelection(true); radii.setSelectionRequired(true);
        for (int km : Nearby.RADII) {
            Chip chip = chip(fmt(R.string.nb_km, km), km == radius, checked -> {
                if (!checked || km == radius) return;
                radius = km; prefs().edit().putInt("nearby-radius", km).apply(); reload(); show(Page.MAIN);
            });
            chip.setId(View.generateViewId());
            radii.addView(chip);
        }
        body.addView(radii, new LinearLayout.LayoutParams(-1, -2));
        body.addView(section(str(R.string.nb_now_title)));
        ChipGroup now = chips(); now.setSingleSelection(true); now.setSelectionRequired(false);
        String[] activities = names(R.array.nb_activity_names);
        Integer current = mine != null && mine.activityUntil() > System.currentTimeMillis() ? mine.activity() : null;
        boolean[] programmatic = {true};
        for (int index = 0; index < Math.min(activities.length, Nearby.ACTIVITIES); index++) {
            int which = index;
            Chip chip = chip(capital(activities[index]), current != null && current == index, checked -> {
                if (programmatic[0]) return;
                if (checked) publish(which, Nearby.ACTIVITY_MINUTES, this::reload);
                // Choosing another one unchecks this one first; only a group with nothing left checked means "nothing right now".
                else ui.post(() -> { if (open && now.getCheckedChipId() == View.NO_ID) clearActivity(); });
            });
            chip.setId(View.generateViewId());
            now.addView(chip);
        }
        programmatic[0] = false;
        body.addView(now, new LinearLayout.LayoutParams(-1, -2));
        body.addView(note(str(R.string.nb_now_hint), Ui.MUTED));
        if (!inbox.incoming().isEmpty()) {
            body.addView(section(fmt(R.string.nb_incoming_title, inbox.incoming().size())));
            for (Nearby.Incoming request : inbox.incoming()) {
                LinearLayout actions = row();
                android.widget.Button back = design.button(str(R.string.nb_hi_back), true, () -> sayHi(request.userId()));
                back.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1)); actions.addView(back);
                android.widget.Button later = design.button(str(R.string.nb_dismiss), false, () -> notNow(request.userId()));
                LinearLayout.LayoutParams laterSize = new LinearLayout.LayoutParams(0, -2, 1); laterSize.setMarginStart(dp(8)); actions.addView(later, laterSize);
                add(body, personCard(request.userId(), request.nickname(), request.interests(), request.activity(), request.distanceKm(), actions, null), 8);
            }
        }
        body.addView(section(str(R.string.nb_people)));
        Set<UUID> incomingFrom = new HashSet<>();
        for (Nearby.Incoming request : inbox.incoming()) incomingFrom.add(request.userId());
        boolean anyone = false;
        for (Nearby.Person person : people) if (!incomingFrom.contains(person.userId())) anyone = true;
        if (!anyone) {
            body.addView(note(loadingPeople ? str(R.string.nb_loading) : str(R.string.nb_empty), Ui.INK));
            if (!loadingPeople) body.addView(note(str(R.string.nb_empty_body), Ui.MUTED));
        }
        View ad = host.ad();
        boolean placed = ad != null;
        int listed = 0;
        for (Nearby.Person person : people) {
            if (incomingFrom.contains(person.userId())) continue;
            boolean sent = person.waved() || waved.contains(person.userId());
            android.widget.Button hi = design.button(sent ? str(R.string.nb_hi_sent) : str(R.string.nb_say_hi), !sent, () -> sayHi(person.userId()));
            hi.setEnabled(!sent && !waving.contains(person.userId()));
            add(body, personCard(person.userId(), person.nickname(), person.interests(), person.activity(), person.distanceKm(), hi,
                    () -> { selected = person; show(Page.PERSON); }), 8);
            if (++listed == 2 && ad != null) { add(body, ad, 16); ad = null; }
        }
        if (ad != null) add(body, ad, 16);
        add(body, button(str(R.string.nb_invite), false, () -> host.share(fmt(R.string.nb_invite_text, PlayPolicy.PLAY_URL))), 16);
        add(body, button(str(R.string.nb_change_area), false, this::changeArea), 8);
        add(body, button(str(R.string.nb_my_profile), false, () -> { editing = true; show(Page.PROFILE); }), 8);
        add(body, button(str(R.string.nb_leave), false, () -> show(Page.LEAVE)), 8);
        body.addView(note(str(R.string.nb_safety_note), Ui.MUTED));
        View slot = placed ? null : host.adSlot();
        if (slot != null) add(body, slot, 16);
    }

    private void changeArea() {
        afterCell = () -> publish(null, 0, this::reload);
        if (Nearby.locationGranted(context)) locateThen(afterCell); else show(Page.LOCATION);
    }

    /** Takes the "up for" status off: publishing again without one, since the relay keeps whatever was sent last. */
    private void clearActivity() {
        if (cell == null) return;
        int token = generation;
        Snapshot result = new Snapshot();
        Nearby.Cell where = cell;
        host.run(() -> result.mine = api.update(new Nearby.Update(where.x(), where.y(), nickname, interests, null, 0, true)),
                () -> { if (open && token == generation) { mine = result.mine; reload(); } }, this::fail);
    }

    private void hiddenPage() {
        if (error != null) body.addView(note(error, Ui.ERROR));
        body.addView(statusBar());
        add(body, demoRadar(), 10);
        body.addView(note(str(R.string.nb_hidden_note), Ui.MUTED));
        add(body, button(str(R.string.nb_leave), false, () -> show(Page.LEAVE)), 8);
    }

    private void personPage() {
        if (selected == null) { show(Page.MAIN); return; }
        Nearby.Person person = selected;
        boolean sent = person.waved() || waved.contains(person.userId());
        add(body, personCard(person.userId(), person.nickname(), person.interests(), person.activity(), person.distanceKm(), null, null), 4);
        add(body, button(sent ? str(R.string.nb_hi_sent) : str(R.string.nb_say_hi), !sent, () -> sayHi(person.userId())), 12);
        body.getChildAt(body.getChildCount() - 1).setEnabled(!sent && !waving.contains(person.userId()));
        add(body, button(str(R.string.nb_report), false, () -> { reportReason = null; show(Page.REPORT); }), 8);
        add(body, button(str(R.string.nb_block), false, () -> show(Page.BLOCK)), 8);
        add(body, button(str(R.string.nb_back), false, () -> show(Page.MAIN)), 8);
    }

    private void reportPage() {
        if (selected == null) { show(Page.MAIN); return; }
        Nearby.Person person = selected;
        body.addView(heading(fmt(R.string.nb_report_title, person.nickname())));
        if (reportReason == null) {
            String[] reasons = names(R.array.nb_report_reasons);
            for (int index = 0; index < reasons.length && index < AccountSafety.Reason.values().length; index++) {
                AccountSafety.Reason reason = AccountSafety.Reason.values()[index];
                add(body, button(reasons[index], false, () -> { reportReason = reason; show(Page.REPORT); }), 6);
            }
        } else {
            body.addView(note(str(R.string.nb_report_confirm), Ui.INK));
            add(body, button(str(R.string.nb_send_report), true, () -> {
                int token = generation;
                host.run(() -> host.engine().safety().report(person.userId(), reportReason, null), () -> {
                    if (!open || token != generation) return;
                    host.message(str(R.string.nb_report_sent)); error = null; show(Page.PERSON);
                }, this::fail);
            }), 12);
        }
        add(body, button(str(R.string.nb_back), false, () -> { if (reportReason != null) { reportReason = null; show(Page.REPORT); } else show(Page.PERSON); }), 8);
    }

    private void blockPage() {
        if (selected == null) { show(Page.MAIN); return; }
        Nearby.Person person = selected;
        body.addView(heading(fmt(R.string.nb_block_title, person.nickname())));
        body.addView(note(str(R.string.nb_block_body), Ui.INK));
        add(body, button(str(R.string.nb_block), true, () -> {
            int token = generation;
            host.run(() -> host.engine().safety().block(person.userId()), () -> {
                if (!open || token != generation) return;
                host.message(str(R.string.nb_blocked_done)); selected = null; error = null; reload(); show(Page.MAIN);
            }, this::fail);
        }), 12);
        add(body, button(str(R.string.nb_cancel), false, () -> show(Page.PERSON)), 8);
    }

    private void leavePage() {
        body.addView(heading(str(R.string.nb_leave)));
        body.addView(note(str(R.string.nb_leave_body), Ui.INK));
        add(body, button(str(R.string.nb_delete), true, () -> {
            int token = generation;
            host.run(() -> { if (mine != null) api.remove(); }, () -> {
                setActive(false);
                prefs().edit().remove(key("nick")).remove(key("interests")).remove(key("cell")).remove(key("joined")).apply();
                mine = null; nickname = ""; interests = 0; cell = null;
                if (open && token == generation) close();
            }, this::fail);
        }), 12);
        add(body, button(str(R.string.nb_cancel), false, () -> show(mine != null ? Page.MAIN : Page.HIDDEN)), 8);
    }

    /** Called by the screen when a background check found hellos waiting, to say so without opening the sheet. */
    static String incomingLabel(Context context, int count) { return String.format(Locale.getDefault(), context.getString(R.string.nb_incoming_count), count); }

    static final class ViewGroupMargins {
        static void add(LinearLayout parent, View view, int topPixels) {
            LinearLayout.LayoutParams params = view.getLayoutParams() instanceof LinearLayout.LayoutParams existing
                    ? new LinearLayout.LayoutParams(existing) : new LinearLayout.LayoutParams(-1, -2);
            params.topMargin = topPixels;
            if (params.width == 0 && params.weight == 0) params.width = -1;
            parent.addView(view, params);
        }
    }
}
