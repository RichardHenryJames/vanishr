import * as Haptics from 'expo-haptics';
import { prefs } from '@/state/prefs';

const enabled = () => prefs.get().haptics;
const safe = (fn: () => Promise<void>) => {
  if (!enabled()) return;
  fn().catch(() => undefined);
};

/** Haptics map from UX-BAR 5: light = tap or snap, medium = toggle, success = commit, warning/error = rejected. */
export const haptics = {
  tick: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  toggle: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  selection: () => safe(() => Haptics.selectionAsync()),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
