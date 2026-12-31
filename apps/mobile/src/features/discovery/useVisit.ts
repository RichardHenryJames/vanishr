import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** The server's home variants (0-15); each one is still cached. */
const VISITS = 16;
/** Coming back after this long counts as opening the app again. */
const AWAY_MS = 10 * 60_000;

export const otherVisit = (visit: number) => (visit + 1 + Math.floor(Math.random() * (VISITS - 1))) % VISITS;

/** A number for this visit (new on launch and after a while away), so feeds and lists do not open the same way every time. */
export function useVisit() {
  const [visit, setVisit] = useState(() => Math.floor(Math.random() * VISITS));
  useEffect(() => {
    let leftAt: number | null = null;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        leftAt ??= Date.now();
        return;
      }
      if (leftAt !== null && Date.now() - leftAt >= AWAY_MS) setVisit(otherVisit);
      leftAt = null;
    });
    return () => sub.remove();
  }, []);
  return [visit, setVisit] as const;
}
