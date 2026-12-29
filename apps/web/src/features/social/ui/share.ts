'use client';

import { useCallback } from 'react';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/i18n/client';

/** Native share sheet when the browser has one, otherwise the link is copied. */
export function useShare() {
  const { t } = useT();
  const toast = useToast();

  const copy = useCallback(
    async (url: string) => {
      try {
        await navigator.clipboard.writeText(url);
        toast({ tone: 'success', title: t('social.common.linkCopied') });
      } catch {
        toast({ tone: 'error', title: t('social.common.shareFailed') });
      }
    },
    [t, toast],
  );

  const share = useCallback(
    async (data: { title: string; text?: string; url: string }) => {
      const url = new URL(data.url, location.origin).toString();
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ ...data, url });
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return;
        }
      }
      await copy(url);
    },
    [copy],
  );

  return { share, copy };
}
