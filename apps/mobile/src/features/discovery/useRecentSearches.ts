import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { createStore } from '@/state/createStore';
import { kv } from '@/storage/kv';
import { showToast } from '@/ui/Toast';
import { tNow } from '@/i18n/useT';

const MAX = 10;
const local = createStore<{ items: string[]; loaded: boolean }>({ items: [], loaded: false });

async function loadLocal() {
  if (local.get().loaded) return;
  const items = await kv.get<string[]>('recentSearches', []);
  local.set((s) => ({ loaded: true, items: s.items.length ? s.items : items }));
}

function writeLocal(items: string[]) {
  local.set({ items, loaded: true });
  void kv.set('recentSearches', items);
}

/** Recent searches: the server keeps them for signed-in people; otherwise they stay on this phone. */
export function useRecentSearches() {
  const userId = useSession().user?.id ?? null;
  const client = useQueryClient();
  const items = local.use((s) => s.items);
  const key = ['searchHistory', userId];
  const remote = useQuery({ queryKey: key, queryFn: () => api.me.searchHistory(), enabled: Boolean(userId) });
  const [hidden, setHidden] = useState<string[]>([]);

  useEffect(() => {
    void loadLocal();
  }, []);

  const failed = () => showToast({ message: tNow('errors.saveFailed'), icon: 'alert-circle' });

  return {
    items: userId ? (remote.data ?? []).filter((q) => !hidden.includes(q)) : items,
    add(query: string) {
      setHidden((h) => h.filter((q) => q !== query));
      if (userId) return;
      writeLocal([query, ...local.get().items.filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, MAX));
    },
    /** Called after a search the server recorded. */
    refresh() {
      if (userId) void client.invalidateQueries({ queryKey: key });
    },
    remove(query: string) {
      if (!userId) {
        writeLocal(local.get().items.filter((q) => q !== query));
        return;
      }
      setHidden((h) => [...h, query]);
      api.me.removeSearchHistory(query).catch(() => {
        setHidden((h) => h.filter((q) => q !== query));
        failed();
      });
    },
    clear() {
      if (!userId) {
        writeLocal([]);
        return;
      }
      const previous = client.getQueryData<string[]>(key);
      client.setQueryData(key, []);
      api.me.clearSearchHistory().catch(() => {
        client.setQueryData(key, previous);
        failed();
      });
    },
  };
}
