import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { createStore } from '@/state/createStore';
import { launchKind, shouldCheckOnForeground, type OtaStatus } from './logic';

/** Downloads happen in the background; nothing restarts the app until the person taps "Restart". */
const enabled = Updates.isEnabled && !__DEV__;

export const otaStore = createStore<{ status: OtaStatus; lastCheck: number | null }>({
  status: enabled ? 'idle' : 'disabled',
  lastCheck: null,
});

export async function checkForUpdate(): Promise<OtaStatus> {
  const { status } = otaStore.get();
  if (!enabled || status === 'checking' || status === 'downloading') return status;
  if (status === 'ready') return status;
  otaStore.set({ status: 'checking' });
  try {
    const found = await Updates.checkForUpdateAsync();
    otaStore.set({ lastCheck: Date.now() });
    if (!found.isAvailable && !found.isRollBackToEmbedded) {
      otaStore.set({ status: 'upToDate' });
      return 'upToDate';
    }
    otaStore.set({ status: 'downloading' });
    const fetched = await Updates.fetchUpdateAsync();
    const next: OtaStatus = fetched.isNew || fetched.isRollBackToEmbedded ? 'ready' : 'upToDate';
    otaStore.set({ status: next });
    return next;
  } catch {
    otaStore.set({ status: 'error', lastCheck: Date.now() });
    return 'error';
  }
}

export function restartForUpdate() {
  Updates.reloadAsync().catch(() => otaStore.set({ status: 'error' }));
}

/** Mount once at the root: checks on launch and on return to the foreground (at most every 30 minutes). */
export function useOtaAutoChecks() {
  const native = Updates.useUpdates();

  // The native check on launch (checkAutomatically: ON_LOAD) may finish a download before JavaScript asks.
  useEffect(() => {
    if (enabled && native.isUpdatePending) otaStore.set({ status: 'ready' });
  }, [native.isUpdatePending]);

  useEffect(() => {
    if (!enabled) return;
    void checkForUpdate();
    const sub = AppState.addEventListener('change', (state) => {
      const { lastCheck, status } = otaStore.get();
      if (state === 'active' && shouldCheckOnForeground(Date.now(), lastCheck, status)) void checkForUpdate();
    });
    return () => sub.remove();
  }, []);
}

export function useOtaUpdates() {
  const status = otaStore.use((s) => s.status);
  const lastCheck = otaStore.use((s) => s.lastCheck);
  return { status, lastCheck, check: checkForUpdate, reload: restartForUpdate };
}

export function currentLaunch() {
  return {
    kind: enabled ? launchKind(Updates) : ('embedded' as const),
    enabled,
    updateId: Updates.updateId,
    channel: Updates.channel,
    runtimeVersion: Updates.runtimeVersion,
    createdAt: Updates.createdAt,
  };
}
