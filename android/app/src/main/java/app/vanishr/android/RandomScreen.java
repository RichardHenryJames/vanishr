package app.vanishr.android;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import app.vanishr.android.NearbyScreen.ViewGroupMargins;

import java.io.IOException;
import java.util.UUID;

/**
 * The random chat sheet. The first time it shows the rules and asks for a nickname; then it searches until someone who is also
 * searching is found, saves them as a temporary contact and opens the chat. Age, nickname and interests are shared with Nearby.
 */
final class RandomScreen {
    private static final long POLL_MILLIS = 2_500;
    private static final long QUIET_AFTER = 20_000;

    private final NearbyScreen.Host host;
    private final Activity context;
    private final Ui design;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SecureSheet sheet;
    private LinearLayout body;
    private RandomChats.Api api;
    private View quiet;
    private boolean open, searching;
    private int generation;
    private long searchStarted;
    private final Runnable poll = this::poll;

    RandomScreen(NearbyScreen.Host host) {
        this.host = host; this.context = host.activity(); this.design = host.design();
    }

    private SharedPreferences prefs() { return context.getSharedPreferences("preferences", Context.MODE_PRIVATE); }
    private String key(String name) { return "nearby-" + name + "-" + host.engine().account().userId(); }
    private String str(int id) { return context.getString(id); }
    private String nickname() { return prefs().getString(key("nick"), ""); }

    /** {@code cancelled} runs when the person closes the search themselves; not when a stranger is found or something goes wrong. */
    void open(Runnable cancelled) {
        ChatEngine engine = host.engine();
        if (engine == null || engine.account() == null || !engine.authenticated()) return;
        if (Nearby.blockedAsMinor(context)) { host.message(str(R.string.nb_age_under)); return; }
        api = new RandomChats.Api(engine);
        body = new LinearLayout(context); body.setOrientation(LinearLayout.VERTICAL); body.setSaveEnabled(false);
        sheet = new SecureSheet.Builder(context).setTitle(str(R.string.rc_title)).setView(body).create();
        sheet.setOnCancelListener(dialog -> cancelled.run());
        sheet.setOnDismissListener(dialog -> {
            boolean wasSearching = searching;
            open = false; searching = false; generation++; ui.removeCallbacks(poll); sheet = null; body = null;
            if (wasSearching) stop();
        });
        open = true; generation++;
        host.show(sheet);
        // Waiting for someone is the point of this screen, so it does not dim while it is open.
        if (sheet.getWindow() != null) sheet.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (!prefs().getBoolean(key("adult"), false) && !NearbyScreen.active(context, engine)) agePage();
        else if (!prefs().getBoolean(key("random-rules"), false) || nickname().isEmpty()) setupPage();
        else search();
    }

    private void close() { if (sheet != null) sheet.dismiss(); }

    private void agePage() {
        body.removeAllViews();
        body.addView(heading(str(R.string.nb_age_title)));
        body.addView(note(str(R.string.rc_age_body), Ui.MUTED));
        NearbyScreen.ageForm(body, design, context, () -> { prefs().edit().putBoolean(key("adult"), true).apply(); setupPage(); },
                () -> { host.message(str(R.string.nb_age_under)); close(); });
    }

    private void setupPage() {
        body.removeAllViews();
        body.addView(heading(str(R.string.rc_intro_title)));
        bullet(str(R.string.rc_rule_nickname), R.drawable.ic_eye_off);
        bullet(str(R.string.rc_rule_keep), R.drawable.ic_user_round_plus);
        bullet(str(R.string.rc_rule_kind), R.drawable.ic_shield_check);
        Ui.Field name = design.field(str(R.string.nb_nickname), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
        name.input().setFilters(new InputFilter[]{new InputFilter.LengthFilter(24)});
        name.input().setText(nickname());
        ViewGroupMargins.add(body, name.view(), design.dp(12));
        TextView interestsTitle = design.text(str(R.string.nb_interests), 12, 700, Ui.MUTED); interestsTitle.setPadding(0, design.dp(14), 0, design.dp(8));
        body.addView(interestsTitle);
        long[] chosen = {prefs().getLong(key("interests"), 0)};
        body.addView(NearbyScreen.interestChips(design, context, chosen, () -> host.message(str(R.string.nb_interests_limit))), new LinearLayout.LayoutParams(-1, -2));
        ViewGroupMargins.add(body, design.button(str(R.string.rc_start), true, () -> {
            String value = name.input().getText().toString().strip().replaceAll("\\s+", " ");
            if (!NearbyScreen.validNickname(value)) { name.layout().setError(str(R.string.nb_nickname_error)); return; }
            prefs().edit().putString(key("nick"), value).putLong(key("interests"), chosen[0]).putBoolean(key("random-rules"), true).apply();
            search();
        }), design.dp(16));
    }

    private void searchingPage() {
        body.removeAllViews();
        RadarView radar = new RadarView(context);
        radar.searching();
        radar.setContentDescription(str(R.string.rc_searching));
        body.addView(radar, new LinearLayout.LayoutParams(-1, -2));
        TextView title = heading(str(R.string.rc_searching)); title.setGravity(Gravity.CENTER);
        body.addView(title, new LinearLayout.LayoutParams(-1, -2));
        TextView hint = note(str(R.string.rc_searching_hint), Ui.MUTED); hint.setGravity(Gravity.CENTER);
        body.addView(hint, new LinearLayout.LayoutParams(-1, -2));
        LinearLayout waiting = new LinearLayout(context); waiting.setOrientation(LinearLayout.VERTICAL); waiting.setSaveEnabled(false);
        TextView lonely = note(str(R.string.rc_quiet), Ui.INK); lonely.setGravity(Gravity.CENTER);
        waiting.addView(lonely, new LinearLayout.LayoutParams(-1, -2));
        ViewGroupMargins.add(waiting, design.button(str(R.string.nb_invite), false,
                () -> host.share(context.getString(R.string.rc_invite_text, PlayPolicy.PLAY_URL))), design.dp(8));
        waiting.setVisibility(View.GONE);
        quiet = waiting;
        body.addView(waiting, new LinearLayout.LayoutParams(-1, -2));
        ViewGroupMargins.add(body, design.button(str(R.string.rc_edit), false, () -> { searching = false; ui.removeCallbacks(poll); stop(); setupPage(); }), design.dp(16));
        ViewGroupMargins.add(body, design.button(str(R.string.nb_cancel), false, () -> { if (sheet != null) sheet.cancel(); }), design.dp(8));
    }

    private void search() {
        searching = true; searchStarted = SystemClock.elapsedRealtime();
        searchingPage();
        String nickname = nickname();
        long interests = prefs().getLong(key("interests"), 0);
        int token = ++generation;
        RandomChats.State[] found = new RandomChats.State[1];
        host.run(() -> found[0] = api.next(new RandomChats.Search(nickname, interests, true)),
                () -> { if (current(token)) handle(found[0]); }, failure -> { if (current(token)) fail(failure); });
    }

    private void poll() {
        if (!open || !searching) return;
        int token = generation;
        RandomChats.State[] found = new RandomChats.State[1];
        host.run(() -> found[0] = api.waiting(), () -> { if (current(token)) handle(found[0]); },
                failure -> { if (!current(token)) return; if (failure instanceof IOException) ui.postDelayed(poll, POLL_MILLIS * 2); else fail(failure); });
    }

    private boolean current(int token) { return open && searching && token == generation; }

    private void handle(RandomChats.State state) {
        if (state.is("matched")) { connect(state); return; }
        if (state.is("idle")) { search(); return; }
        if (quiet != null && SystemClock.elapsedRealtime() - searchStarted > QUIET_AFTER) quiet.setVisibility(View.VISIBLE);
        ui.removeCallbacks(poll); ui.postDelayed(poll, POLL_MILLIS);
    }

    private void connect(RandomChats.State state) {
        searching = false; ui.removeCallbacks(poll);
        ChatEngine engine = host.engine();
        boolean[] saved = {false};
        host.run(() -> {
            if (engine.addRandomPeer(state.userId(), state.sessionId()) == null) api.end(state.sessionId());
            else { api.ready(state.sessionId()); saved[0] = true; }
        }, () -> {
            UUID other = state.userId();
            if (!open) {
                // Cancelled at the very moment someone was found: end it, so neither side is left waiting.
                if (saved[0]) host.run(() -> { api.end(state.sessionId()); engine.leaveRandom(other); }, () -> { }, failure -> { });
                return;
            }
            if (!saved[0]) { search(); return; }
            close();
            host.openChat(other);
        }, this::fail);
    }

    private void stop() { host.run(api::stop, () -> { }, failure -> { }); }

    private void fail(Exception failure) {
        if (!open) return;
        searching = false; ui.removeCallbacks(poll);
        String text = null;
        if (failure instanceof RelayApi.ApiFailure api) {
            if (api.code.equals("adult_required") || api.code.equals("nearby_hidden")) {
                host.message(str(api.code.equals("nearby_hidden") ? R.string.nb_hidden_after_reports : R.string.nb_error_adult)); close(); return;
            }
            text = api.status == 429 ? str(R.string.rc_slow_down) : api.userMessage();
        } else if (failure instanceof IOException) text = str(R.string.nb_connect_error);
        if (text == null) { host.failure(failure); close(); return; }
        body.removeAllViews();
        body.addView(note(text, Ui.ERROR));
        ViewGroupMargins.add(body, design.button(str(R.string.rc_try_again), true, this::search), design.dp(12));
        ViewGroupMargins.add(body, design.button(str(R.string.nb_cancel), false, this::close), design.dp(8));
    }

    private TextView heading(String text) { TextView view = design.text(text, 18, 800, Ui.INK); view.setPadding(0, design.dp(4), 0, design.dp(6)); return view; }

    private TextView note(String text, int color) { TextView view = design.text(text, 13, 500, color); view.setPadding(0, design.dp(4), 0, design.dp(6)); return view; }

    private void bullet(String text, int icon) {
        LinearLayout line = new LinearLayout(context); line.setGravity(Gravity.CENTER_VERTICAL); line.setPadding(0, design.dp(6), 0, design.dp(6));
        line.addView(design.symbol(icon, 20, Ui.ACCENT));
        TextView label = design.text(text, 13, 500, Ui.INK); label.setPadding(design.dp(12), 0, 0, 0);
        line.addView(label, new LinearLayout.LayoutParams(0, -2, 1));
        body.addView(line, new LinearLayout.LayoutParams(-1, -2));
    }
}
