import { useState } from 'react';
import { useOffline } from '@/hooks/useOffline';

const MIN_MS = 450;
const MAX_MS = 12_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pull-to-refresh state. The ring always shows briefly (so it can spring back), and never hangs: React Query pauses
 * requests while offline and would otherwise leave it spinning.
 */
export function usePullRefresh(run: () => Promise<unknown>) {
  const offline = useOffline();
  const [pulling, setPulling] = useState(false);
  const refresh = () => {
    setPulling(true);
    const job = run().catch(() => undefined);
    void Promise.all([wait(MIN_MS), Promise.race([job, wait(offline ? MIN_MS : MAX_MS)])]).finally(() => setPulling(false));
  };
  return { pulling, refresh };
}
