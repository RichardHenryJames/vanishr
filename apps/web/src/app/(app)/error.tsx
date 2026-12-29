'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';

/** A page failed to render. Keep the shell, say so plainly, and offer a retry. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error.digest ?? error.name);
  }, [error]);
  return <ErrorState offline={error.message === 'api-unavailable'} onRetry={reset} />;
}
