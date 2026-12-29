import mobileAds, {
  AdEventType,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  InterstitialAd,
  MaxAdContentRating,
  TestIds,
} from 'react-native-google-mobile-ads';
import { env } from '@/config/env';
import { createStore } from '@/state/createStore';
import { adUnitId, canShowFullScreen, FULL_SCREEN_EXPIRY_MS, type AdKind, type FullScreenState } from './policy';

export const adsStore = createStore<{ started: boolean; privacyChoices: boolean; enabled: boolean }>({
  started: false,
  privacyChoices: false,
  enabled: env.adsEnabledAtBuild,
});

export const unitId = (kind: AdKind) =>
  adUnitId(kind, {
    production: env.isProduction,
    configured: env.admob,
    test: { banner: TestIds.ADAPTIVE_BANNER, native: TestIds.NATIVE, interstitial: TestIds.INTERSTITIAL },
  });

let asked = false;

/**
 * Called once the feed is on screen (never earlier). Asks for consent where the law requires it, then starts the SDK with a
 * teen content rating. Any failure simply means no ads.
 */
export async function startAds(featureFlag: boolean) {
  adsStore.set({ enabled: env.adsEnabledAtBuild && featureFlag });
  if (asked || !env.adsEnabledAtBuild || !featureFlag) return;
  asked = true;
  try {
    await AdsConsent.gatherConsent().catch(() => undefined);
    const info = await AdsConsent.getConsentInfo();
    adsStore.set({ privacyChoices: info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED });
    if (!info.canRequestAds) return;
    await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.T });
    await mobileAds().initialize();
    adsStore.set({ started: true });
    loadFullScreen();
  } catch {
    asked = false;
  }
}

export async function showPrivacyChoices() {
  await AdsConsent.showPrivacyOptionsForm().catch(() => undefined);
}

const flows: FullScreenState = { completedFlows: 0, completedAtLastAd: 0, lastShownAt: null };
let interstitial: { ad: InterstitialAd; loadedAt: number } | null = null;
let loading = false;

function loadFullScreen() {
  const id = unitId('interstitial');
  const { started, enabled } = adsStore.get();
  if (!id || !started || !enabled || interstitial || loading) return;
  loading = true;
  const ad = InterstitialAd.createForAdRequest(id);
  ad.addAdEventListener(AdEventType.LOADED, () => {
    loading = false;
    interstitial = { ad, loadedAt: Date.now() };
  });
  ad.addAdEventListener(AdEventType.ERROR, () => {
    loading = false;
  });
  ad.addAdEventListener(AdEventType.CLOSED, loadFullScreen);
  ad.load();
}

/**
 * Call after a finished, non-sensitive flow (for example after creating an event) once the next screen is drawn.
 * Never call it from chat, sign-in, age, safety, report, going, visibility or onboarding.
 */
export function onFlowCompleted() {
  flows.completedFlows += 1;
  if (interstitial && Date.now() - interstitial.loadedAt > FULL_SCREEN_EXPIRY_MS) interstitial = null;
  if (!adsStore.get().enabled || !canShowFullScreen(Date.now(), flows) || !interstitial) {
    loadFullScreen();
    return;
  }
  const { ad } = interstitial;
  interstitial = null;
  flows.lastShownAt = Date.now();
  flows.completedAtLastAd = flows.completedFlows;
  ad.show().catch(loadFullScreen);
}
