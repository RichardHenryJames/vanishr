/** Pure update rules, kept free of native modules so they can be unit tested. */

export type OtaStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'upToDate' | 'error' | 'disabled';

export const FOREGROUND_CHECK_INTERVAL_MS = 30 * 60_000;

/** A foreground check is allowed at most every 30 minutes, and never while one runs or an update already waits. */
export function shouldCheckOnForeground(now: number, lastCheck: number | null, status: OtaStatus): boolean {
  if (status === 'disabled' || status === 'checking' || status === 'downloading' || status === 'ready') return false;
  return lastCheck === null || now - lastCheck >= FOREGROUND_CHECK_INTERVAL_MS;
}

/** Numeric dotted comparison ("1.2.0" > "1.1.9"); missing parts count as 0 and suffixes like "-qa" are ignored. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.split('-')[0]!.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * The only case that blocks the app: the installed BINARY is older than the server's minimum. The JavaScript bundle version
 * (expoConfig.version) is never used here, because an OTA update can change it without changing the binary.
 */
export function isUpdateRequired(installedBinary: string | null | undefined, minimum: string | null | undefined): boolean {
  if (!installedBinary || !minimum || !/^\d+(\.\d+)*/.test(minimum)) return false;
  return compareVersions(installedBinary, minimum) < 0;
}

export type LaunchKind = 'embedded' | 'ota' | 'recovered';

/**
 * expo-updates falls back by itself when a downloaded update crashes on launch: it marks the launch as an emergency and runs
 * the last good (usually embedded) bundle. The app tells the person, and the next published update replaces the broken one.
 */
export function launchKind(info: { isEmbeddedLaunch: boolean; isEmergencyLaunch: boolean }): LaunchKind {
  if (info.isEmergencyLaunch) return 'recovered';
  return info.isEmbeddedLaunch ? 'embedded' : 'ota';
}
