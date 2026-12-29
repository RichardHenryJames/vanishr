/** Recent searches of signed-out visitors, kept on this device only. Signed-in history lives in the account. */
const KEY = 'irl_recent_searches';
export const RECENT_LIMIT = 8;

export function pushRecent(list: readonly string[], query: string): string[] {
  const value = query.trim().slice(0, 80);
  if (value.length < 2) return [...list];
  return [value, ...list.filter((q) => q.toLocaleLowerCase() !== value.toLocaleLowerCase())].slice(0, RECENT_LIMIT);
}

export function dropRecent(list: readonly string[], query: string): string[] {
  return list.filter((q) => q !== query);
}

const listeners = new Set<() => void>();
let cached: { raw: string | null; list: string[] } = { raw: null, list: [] };

export function readRecent(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cached.list;
  }
  if (raw !== cached.raw) {
    let list: unknown = [];
    try {
      list = raw ? JSON.parse(raw) : [];
    } catch {
      list = [];
    }
    cached = { raw, list: Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string').slice(0, RECENT_LIMIT) : [] };
  }
  return cached.list;
}

export function writeRecent(list: string[]): void {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    cached = { raw: JSON.stringify(list), list };
  }
  for (const fn of listeners) fn();
}

export function subscribeRecent(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
