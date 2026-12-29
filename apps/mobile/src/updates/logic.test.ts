import { FOREGROUND_CHECK_INTERVAL_MS, compareVersions, isUpdateRequired, launchKind, shouldCheckOnForeground } from './logic';

describe('over-the-air update rules', () => {
  it('checks on return to the foreground only when due and idle', () => {
    const now = 10 * FOREGROUND_CHECK_INTERVAL_MS;
    expect(shouldCheckOnForeground(now, null, 'idle')).toBe(true);
    expect(shouldCheckOnForeground(now, now - FOREGROUND_CHECK_INTERVAL_MS, 'upToDate')).toBe(true);
    expect(shouldCheckOnForeground(now, now - 1000, 'upToDate')).toBe(false);
    expect(shouldCheckOnForeground(now, null, 'downloading')).toBe(false);
    expect(shouldCheckOnForeground(now, null, 'ready')).toBe(false);
    expect(shouldCheckOnForeground(now, null, 'disabled')).toBe(false);
  });

  it('forces a store update only when the installed binary is older than the minimum', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBe(1);
    expect(compareVersions('1.2', '1.2.0-qa')).toBe(0);
    expect(isUpdateRequired('2.0.0', '2.0.1')).toBe(true);
    expect(isUpdateRequired('2.0.1', '2.0.1')).toBe(false);
    expect(isUpdateRequired(null, '2.0.1')).toBe(false);
    expect(isUpdateRequired('2.0.0', 'latest')).toBe(false);
  });

  it('reports a launch that fell back after a broken update', () => {
    expect(launchKind({ isEmbeddedLaunch: true, isEmergencyLaunch: true })).toBe('recovered');
    expect(launchKind({ isEmbeddedLaunch: false, isEmergencyLaunch: false })).toBe('ota');
    expect(launchKind({ isEmbeddedLaunch: true, isEmergencyLaunch: false })).toBe('embedded');
  });
});
