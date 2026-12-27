package app.vanishr.android;

import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.android.material.button.MaterialButton;

/** The strip over a random chat: what the pairing is doing, and the choices Keep, Next and Leave. */
final class RandomBar {
    interface Actions { void keep(); void next(); void leave(); }

    final LinearLayout view;
    private final Context context;
    private final TextView text;
    private final MaterialButton keep, next;
    private final ImageButton leave;
    private RandomChats.State state;

    RandomBar(Context context, Ui design, Actions actions) {
        this.context = context;
        view = new LinearLayout(context); view.setOrientation(LinearLayout.VERTICAL); view.setSaveEnabled(false);
        view.setPadding(design.dp(16), design.dp(8), design.dp(10), design.dp(10));
        view.setBackgroundColor(Ui.TINT);
        LinearLayout top = new LinearLayout(context); top.setGravity(Gravity.CENTER_VERTICAL);
        top.addView(design.symbol(R.drawable.ic_shuffle, 18, Ui.ACCENT));
        text = design.text("", 12, 700, Ui.INK); text.setPadding(design.dp(10), 0, design.dp(6), 0);
        top.addView(text, new LinearLayout.LayoutParams(0, -2, 1));
        leave = design.icon(R.drawable.ic_x, context.getString(R.string.rc_leave), actions::leave);
        top.addView(leave, new LinearLayout.LayoutParams(design.dp(40), design.dp(40)));
        view.addView(top, new LinearLayout.LayoutParams(-1, -2));
        LinearLayout buttons = new LinearLayout(context);
        keep = design.button(context.getString(R.string.rc_keep), true, actions::keep);
        keep.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        buttons.addView(keep);
        next = design.button(context.getString(R.string.rc_next), false, actions::next);
        LinearLayout.LayoutParams nextSize = new LinearLayout.LayoutParams(0, -2, 1); nextSize.setMarginStart(design.dp(8)); nextSize.setMarginEnd(design.dp(6));
        buttons.addView(next, nextSize);
        view.addView(buttons, new LinearLayout.LayoutParams(-1, -2));
        show(null, "");
    }

    void show(RandomChats.State value, String name) {
        state = value;
        String message;
        if (value == null) message = context.getString(R.string.rc_connecting);
        else if (value.is("friends")) message = context.getString(R.string.rc_friends, name);
        else if (value.is("ended")) message = context.getString(R.string.rc_ended, name);
        else if (!value.peerReady()) message = context.getString(R.string.rc_connecting);
        else if (value.kept()) message = context.getString(R.string.rc_waiting_keep, name);
        else if (value.peerKept()) message = context.getString(R.string.rc_wants_keep, name);
        else if (value.sharedInterests() > 0) message = context.getString(R.string.rc_chatting_shared, name, value.sharedInterests());
        else message = context.getString(R.string.rc_chatting, name);
        if (!message.contentEquals(text.getText())) { text.setText(message); text.announceForAccessibility(message); }
        boolean over = value != null && (value.is("friends") || value.is("ended"));
        keep.setVisibility(over ? View.GONE : View.VISIBLE);
        keep.setEnabled(value != null && value.is("matched") && !value.kept());
        next.setText(context.getString(value != null && value.is("ended") ? R.string.rc_find_new : R.string.rc_next));
        next.setVisibility(value != null && value.is("friends") ? View.GONE : View.VISIBLE);
        leave.setVisibility(value != null && value.is("friends") ? View.GONE : View.VISIBLE);
    }

    boolean canWrite() { return state != null && (state.is("friends") || state.is("matched") && state.peerReady()); }
}
