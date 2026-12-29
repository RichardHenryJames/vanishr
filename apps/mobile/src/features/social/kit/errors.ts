import { ApiError } from '@irl/shared';
import { tNow } from '@/i18n/useT';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';

export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError && error.fields ? error.fields : {};
}

export const isStatus = (error: unknown, status: number) => error instanceof ApiError && error.status === status;

/** A message safe to show: the server never echoes request bodies. Network failures get the offline sentence. */
export function errorText(error: unknown, fallback?: string): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return tNow('errors.rateLimited');
    if (error.message) return error.message;
  }
  return fallback ?? tNow('errors.network');
}

/** Error haptic plus a toast, optionally with Retry. */
export function failToast(error: unknown, retry?: () => void, fallback?: string) {
  haptics.error();
  showToast({
    message: errorText(error, fallback ?? tNow('errors.saveFailed')),
    icon: 'alert-circle',
    actionLabel: retry ? tNow('toast.retry') : undefined,
    onAction: retry,
  });
}
