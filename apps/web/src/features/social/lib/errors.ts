'use client';

import { ApiError } from '@irl/shared';
import { useCallback } from 'react';
import { useI18n } from '@/i18n/client';

export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError && error.fields ? error.fields : {};
}

export function errorStatus(error: unknown): number {
  return error instanceof ApiError ? error.status : 0;
}

/**
 * A sentence for a failed request. The API writes its validation and conflict messages in English, so those are shown as is to
 * English readers and replaced by a localised line for Hindi.
 */
export function useApiErrorText(): (error: unknown) => string {
  const { t, locale } = useI18n();
  return useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError)) return t('social.common.network');
      if (error.status === 429) return t('social.common.rateLimited');
      if (error.status === 404 || error.status === 410) return t('social.common.gone');
      if (error.status === 413) return t('social.common.tooLarge');
      if (error.status >= 500) return t('social.common.genericError');
      if (locale === 'en' && error.message) return error.message;
      return error.status === 403 ? t('social.common.notAllowed') : t('social.common.genericError');
    },
    [t, locale],
  );
}
