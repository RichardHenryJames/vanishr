package app.vanishr.android;

import android.app.Activity;
import android.content.Context;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdLoader;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.nativead.MediaView;
import com.google.android.gms.ads.nativead.NativeAd;
import com.google.android.gms.ads.nativead.NativeAdOptions;
import com.google.android.gms.ads.nativead.NativeAdView;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

/**
 * The ads that pay for IRL: a banner under the chat list, one ad among the people in Nearby and a full-screen ad once a random chat is over.
 * There are none inside a conversation or on the sign-in, age, safety and report screens. The ads library starts only when someone who is
 * signed in first reaches the chat list, after the consent check Google asks for. Debug and QA builds use Google's test ad units.
 */
final class Ads {
    private static final String BANNER = BuildConfig.DEBUG ? "ca-app-pub-3940256099942544/9214589741" : "ca-app-pub-2225161543339119/1648594637";
    private static final String INTERSTITIAL = BuildConfig.DEBUG ? "ca-app-pub-3940256099942544/1033173712" : "ca-app-pub-2225161543339119/5343939249";
    private static final String NATIVE = BuildConfig.DEBUG ? "ca-app-pub-3940256099942544/2247696110" : "ca-app-pub-2225161543339119/5559919485";
    private static final long FULL_SCREEN_GAP = 90_000, FULL_SCREEN_EXPIRY = 55 * 60_000, NATIVE_FRESH = 5 * 60_000, BANNER_RETRY = 60_000;

    /** Instrumented tests turn ads off, so that no ad changes the screens they check. */
    static volatile boolean enabled = true;

    // Kept for the whole process, so that a new activity (a change of theme) does not restart the pacing of full-screen ads.
    private static int chatsEnded, chatsEndedAtLastAd;
    private static long lastFullScreen;

    private final Activity activity;
    private final Ui design;
    private ConsentInformation consent;
    private boolean asked, started;

    private LinearLayout bannerHolder;
    private AdView banner;
    private boolean bannerLoaded, bannerCollapsed, keyboardUp;
    private long bannerRequested;

    private InterstitialAd interstitial;
    private long interstitialLoaded;
    private boolean loadingInterstitial, fullScreen;

    private NativeAd nativeAd, nextNativeAd;
    private NativeAdView nativeView;
    private long nativeLoaded;
    private boolean loadingNative;
    private FrameLayout nativeSlot;

    Ads(Activity activity, Ui design) { this.activity = activity; this.design = design; }

    /** Called when the chat list is shown: asks for consent where the law wants it, then starts the ads library once. */
    void start() {
        if (!enabled || asked) return;
        asked = true;
        consent = UserMessagingPlatform.getConsentInformation(activity);
        consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> initialize()),
                error -> initialize());
        // Consent given in an earlier session lets the ads start right away.
        initialize();
    }

    private void initialize() {
        if (started || activity.isDestroyed() || !consent.canRequestAds()) return;
        started = true;
        // Everyone here is an adult, but strangers meet here, so the ads are kept to what suits a teenager.
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
                .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_T).build());
        Context app = activity.getApplicationContext();
        new Thread(() -> MobileAds.initialize(app, status -> activity.runOnUiThread(() -> {
            loadBanner();
            loadInterstitial();
            loadNative();
        })), "ads-start").start();
    }

    // ------------------------------------------------------------------ banner

    /** Puts the banner at the foot of the chat list. The same banner moves to each new list, so a redraw does not ask for another. */
    void showBanner(LinearLayout home) {
        if (!enabled) return;
        if (bannerHolder == null) buildBanner();
        if (bannerHolder.getParent() != home) {
            detachBanner();
            home.addView(bannerHolder, new LinearLayout.LayoutParams(-1, -2));
        }
        if (bannerCollapsed) {
            if (bannerLoaded) bannerCollapsed = false;
            else if (SystemClock.elapsedRealtime() - bannerRequested > BANNER_RETRY) loadBanner();
        }
        applyBanner();
    }

    void detachBanner() {
        if (bannerHolder != null && bannerHolder.getParent() instanceof ViewGroup parent) parent.removeView(bannerHolder);
    }

    /** The banner steps aside while the keyboard is up, so that typing cannot land on it. */
    void keyboard(boolean up) { keyboardUp = up; applyBanner(); }

    // The standard anchored banner (about 60dp) rather than the newer large one, which takes a seventh of the chat list.
    @SuppressWarnings("deprecation")
    private void buildBanner() {
        bannerHolder = new LinearLayout(activity); bannerHolder.setOrientation(LinearLayout.VERTICAL); bannerHolder.setSaveEnabled(false);
        View line = new View(activity); line.setBackgroundColor(Ui.LINE);
        bannerHolder.addView(line, new LinearLayout.LayoutParams(-1, Math.max(1, design.dp(1))));
        banner = new AdView(activity);
        banner.setAdUnitId(BANNER);
        int wide = activity.getResources().getConfiguration().screenWidthDp;
        AdSize size = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, wide > 720 ? 640 : wide);
        banner.setAdSize(size);
        banner.setAdListener(new AdListener() {
            @Override public void onAdLoaded() { bannerLoaded = true; }
            // Without an ad the space closes up. It opens again only when the list is next shown, so nothing appears under a finger.
            @Override public void onAdFailedToLoad(@NonNull LoadAdError error) {
                if (!bannerLoaded) { bannerCollapsed = true; applyBanner(); }
            }
        });
        // The height is reserved before the ad arrives, so that nothing moves when it does.
        FrameLayout space = new FrameLayout(activity);
        space.addView(banner, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        bannerHolder.addView(space, new LinearLayout.LayoutParams(-1, size.getHeightInPixels(activity)));
        loadBanner();
    }

    private void loadBanner() {
        if (!started || banner == null || activity.isDestroyed()) return;
        bannerRequested = SystemClock.elapsedRealtime();
        banner.loadAd(new AdRequest.Builder().build());
    }

    private void applyBanner() {
        if (bannerHolder != null) bannerHolder.setVisibility(keyboardUp || bannerCollapsed ? View.GONE : View.VISIBLE);
    }

    // ------------------------------------------------------------------ full screen, after random chats

    /** A random chat was ended by this person. */
    void randomChatEnded() { chatsEnded++; loadInterstitial(); }

    /**
     * Shows the full-screen ad at the end of random chatting, when one is ready: not after the very first chat, not twice for the same
     * chats and never within a minute and a half of the last one. Call only once the screen the person chose is drawn.
     */
    void showAfterRandomChat() {
        long now = SystemClock.elapsedRealtime();
        if (!enabled || chatsEnded < 2 || chatsEnded == chatsEndedAtLastAd || lastFullScreen != 0 && now - lastFullScreen < FULL_SCREEN_GAP) return;
        if (interstitial != null && now - interstitialLoaded > FULL_SCREEN_EXPIRY) interstitial = null;
        if (interstitial == null) { loadInterstitial(); return; }
        InterstitialAd ad = interstitial;
        interstitial = null;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdDismissedFullScreenContent() { fullScreen = false; loadInterstitial(); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error) { fullScreen = false; loadInterstitial(); }
        });
        fullScreen = true;
        lastFullScreen = now;
        chatsEndedAtLastAd = chatsEnded;
        ad.show(activity);
    }

    /** True while a full-screen ad covers the app, so that the screen underneath is kept for when it closes. */
    boolean fullScreen() { return fullScreen; }

    private void loadInterstitial() {
        if (!started || interstitial != null || loadingInterstitial || activity.isDestroyed()) return;
        loadingInterstitial = true;
        InterstitialAd.load(activity.getApplicationContext(), INTERSTITIAL, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull InterstitialAd ad) {
                loadingInterstitial = false; interstitial = ad; interstitialLoaded = SystemClock.elapsedRealtime();
            }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError error) { loadingInterstitial = false; }
        });
    }

    // ------------------------------------------------------------------ among the people in Nearby

    /** The ad that goes among the people in Nearby, or null while none is ready. */
    View nearbyAd() {
        if (!enabled) return null;
        takeNativeAd();
        loadNative();
        nativeSlot = null;
        if (nativeView != null && nativeView.getParent() instanceof ViewGroup parent) parent.removeView(nativeView);
        return nativeView;
    }

    /** A place at the end of Nearby that takes the ad when it arrives, so that its arrival never moves anything under a finger. */
    View nearbyAdSlot() {
        if (!enabled) return null;
        nativeSlot = new FrameLayout(activity);
        nativeSlot.setSaveEnabled(false);
        return nativeSlot;
    }

    private void loadNative() {
        if (!started || loadingNative || activity.isDestroyed()) return;
        if (nextNativeAd != null || nativeAd != null && SystemClock.elapsedRealtime() - nativeLoaded < NATIVE_FRESH) return;
        loadingNative = true;
        new AdLoader.Builder(activity, NATIVE)
                .forNativeAd(ad -> {
                    loadingNative = false;
                    if (activity.isDestroyed()) { ad.destroy(); return; }
                    nextNativeAd = ad;
                    if (nativeSlot != null && nativeSlot.isAttachedToWindow() && nativeSlot.getChildCount() == 0) {
                        takeNativeAd();
                        nativeSlot.addView(nativeView);
                    }
                })
                .withAdListener(new AdListener() {
                    @Override public void onAdFailedToLoad(@NonNull LoadAdError error) { loadingNative = false; }
                })
                .withNativeAdOptions(new NativeAdOptions.Builder().setAdChoicesPlacement(NativeAdOptions.ADCHOICES_TOP_RIGHT).build())
                .build()
                .loadAd(new AdRequest.Builder().build());
    }

    // A newer ad replaces the one kept from before only between drawings of the page, never while it is being looked at.
    private void takeNativeAd() {
        if (nextNativeAd == null) return;
        if (nativeAd != null) nativeAd.destroy();
        nativeAd = nextNativeAd;
        nextNativeAd = null;
        nativeLoaded = SystemClock.elapsedRealtime();
        nativeView = nativeCard(nativeAd);
    }

    private NativeAdView nativeCard(NativeAd ad) {
        NativeAdView view = new NativeAdView(activity);
        view.setSaveEnabled(false);
        LinearLayout card = column();
        card.setPadding(design.dp(12), design.dp(12), design.dp(12), design.dp(12));
        card.setBackground(design.background(Ui.SURFACE, 12, Ui.LINE));
        LinearLayout top = new LinearLayout(activity); top.setGravity(Gravity.CENTER_VERTICAL);
        ImageView icon = new ImageView(activity);
        if (ad.getIcon() != null) icon.setImageDrawable(ad.getIcon().getDrawable()); else icon.setVisibility(View.GONE);
        top.addView(icon, new LinearLayout.LayoutParams(design.dp(40), design.dp(40)));
        LinearLayout words = column();
        // The right side stays free for the AdChoices mark.
        words.setPadding(ad.getIcon() == null ? 0 : design.dp(10), 0, design.dp(24), 0);
        TextView headline = line(ad.getHeadline(), 14, 700, Ui.INK);
        words.addView(headline);
        LinearLayout about = new LinearLayout(activity); about.setGravity(Gravity.CENTER_VERTICAL); about.setPadding(0, design.dp(3), 0, 0);
        TextView badge = design.text(activity.getString(R.string.ad_label), 10, 800, Ui.ACCENT);
        badge.setPadding(design.dp(5), 0, design.dp(5), 0);
        badge.setBackground(design.background(Ui.TINT, 4, Ui.ACCENT));
        about.addView(badge);
        TextView advertiser = line(ad.getAdvertiser() != null ? ad.getAdvertiser() : ad.getStore(), 12, 500, Ui.MUTED);
        advertiser.setPadding(design.dp(6), 0, 0, 0);
        about.addView(advertiser, new LinearLayout.LayoutParams(0, -2, 1));
        words.addView(about);
        top.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        card.addView(top, new LinearLayout.LayoutParams(-1, -2));
        MediaView media = new MediaView(activity);
        media.setImageScaleType(ImageView.ScaleType.CENTER_CROP);
        LinearLayout.LayoutParams mediaSize = new LinearLayout.LayoutParams(-1, design.dp(160)); mediaSize.topMargin = design.dp(10);
        card.addView(media, mediaSize);
        TextView body = design.text(ad.getBody() == null ? "" : ad.getBody(), 12, 500, Ui.MUTED);
        body.setMaxLines(2); body.setEllipsize(TextUtils.TruncateAt.END); body.setPadding(0, design.dp(8), 0, 0);
        card.addView(body);
        // Tinted and outlined, unlike the solid "Say hi" buttons around it, so that nobody taps an ad by mistake.
        TextView action = line(ad.getCallToAction(), 13, 700, Ui.ACCENT);
        action.setGravity(Gravity.CENTER);
        action.setBackground(design.background(Ui.TINT, 20, Ui.ACCENT));
        action.setPadding(design.dp(12), design.dp(10), design.dp(12), design.dp(10));
        LinearLayout.LayoutParams actionSize = new LinearLayout.LayoutParams(-1, -2); actionSize.topMargin = design.dp(10);
        card.addView(action, actionSize);
        if (ad.getCallToAction() == null) action.setVisibility(View.GONE);
        view.addView(card, new FrameLayout.LayoutParams(-1, -2));
        view.setHeadlineView(headline);
        view.setAdvertiserView(advertiser);
        view.setBodyView(body);
        view.setCallToActionView(action);
        view.setIconView(icon);
        view.setMediaView(media);
        if (ad.getMediaContent() != null) media.setMediaContent(ad.getMediaContent());
        view.setNativeAd(ad);
        return view;
    }

    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(activity); layout.setOrientation(LinearLayout.VERTICAL); layout.setSaveEnabled(false); return layout;
    }

    private TextView line(String text, int size, int weight, int color) {
        TextView view = design.text(text == null ? "" : text, size, weight, color);
        view.setSingleLine(true); view.setEllipsize(TextUtils.TruncateAt.END);
        return view;
    }

    // ------------------------------------------------------------------ privacy choice and lifecycle

    /** True where the law gives a choice about personalised ads, which then has to stay reachable. */
    boolean privacyChoices() {
        return consent != null && consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    void showPrivacyChoices() { UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> { }); }

    void resume() {
        fullScreen = false;
        if (banner != null) banner.resume();
    }

    void pause() { if (banner != null) banner.pause(); }

    void destroy() {
        detachBanner();
        if (banner != null) banner.destroy();
        if (nativeView != null) nativeView.destroy();
        if (nativeAd != null) nativeAd.destroy();
        if (nextNativeAd != null) nextNativeAd.destroy();
    }
}
