import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { router, type Href } from 'expo-router';
import { api } from '@/api/client';
import { sessionStore } from '@/auth/session';
import { kv } from '@/storage/kv';
import { createStore } from '@/state/createStore';
import { prefs } from '@/state/prefs';
import { routeForTarget, targetFromPush } from '@/linking/parse';

export const CHANNEL_ID = 'irl_default';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  // eslint-disable-next-line import/namespace -- re-exported through a .ts barrel the resolver cannot follow
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'IRL Around', importance: Notifications.AndroidImportance.DEFAULT });
}

export async function pushPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const current = await Notifications.getPermissionsAsync();
  return current.granted ? 'granted' : current.canAskAgain ? 'undetermined' : 'denied';
}

/** Registers this device's FCM/APNs token for the signed-in person. `ask` shows the system permission prompt. */
export async function registerPush({ ask }: { ask: boolean }): Promise<boolean> {
  try {
    if (sessionStore.get().status !== 'signedIn') return false;
    // Android 13 shows the permission prompt only once a channel exists.
    await ensureChannel();
    let granted = (await Notifications.getPermissionsAsync()).granted;
    if (!granted && ask) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return false;
    await saveToken(String((await Notifications.getDevicePushTokenAsync()).data));
    return true;
  } catch {
    // No Google services or offline: push stays off and is retried on the next launch.
    return false;
  }
}

async function saveToken(token: string) {
  await api.me.addPushToken({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android', deviceLabel: Device.modelName ?? undefined });
  await kv.set('pushToken', token);
}

/** A gentle in-app explanation shown once, after the person first saves or says they are going (never at launch). */
export const pushPromptStore = createStore<{ visible: boolean }>({ visible: false });

export async function maybeAskForPush() {
  if (prefs.get().seen.pushPrompt || sessionStore.get().status !== 'signedIn') return;
  if ((await pushPermission()) !== 'undetermined') return;
  prefs.markSeen('pushPrompt');
  pushPromptStore.set({ visible: true });
}

/** Keeps the token fresh and sends notification taps through the deep link router. */
export function usePush(ready: boolean) {
  const signedIn = sessionStore.use((s) => s.status === 'signedIn');
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    // Exists before the first push arrives, so background messages use it instead of a generic channel.
    void ensureChannel().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!ready || !signedIn) return;
    void registerPush({ ask: false });
    // FCM and APNs can rotate the device token while the app runs. Use the token from the event: asking for it again here
    // would emit another event and loop.
    const sub = Notifications.addPushTokenListener((token) => void saveToken(String(token.data)).catch(() => undefined));
    return () => sub.remove();
  }, [ready, signedIn]);

  useEffect(() => {
    if (!ready || !response) return;
    const request = response.notification.request;
    const remote = request.trigger && 'remoteMessage' in request.trigger ? request.trigger.remoteMessage?.data : undefined;
    const target = targetFromPush(request.content.data) ?? targetFromPush(remote);
    Notifications.clearLastNotificationResponse();
    router.push(routeForTarget(target) as Href);
  }, [ready, response]);
}
