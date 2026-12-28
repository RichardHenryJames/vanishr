'use client';

import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';

export interface ToastOptions {
  title: string;
  tone?: 'info' | 'success' | 'error';
  /** e.g. Retry after an optimistic update was rolled back. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds; 0 keeps it until dismissed. Default 5000 (8000 with an action). */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<((options: ToastOptions) => number) | null>(null);
let counter = 0;

const icons = { info: Info, success: CheckCircle2, error: AlertCircle } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((i) => i.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    (options: ToastOptions) => {
      const id = ++counter;
      setItems((list) => [...list.slice(-2), { ...options, id }]);
      const duration = options.duration ?? (options.action ? 8000 : 5000);
      if (duration > 0) timers.current.set(id, setTimeout(() => dismiss(id), duration));
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const live = timers.current;
    return () => live.forEach((t) => clearTimeout(t));
  }, []);

  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: number) => void }) {
  const { t } = useT();
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom)+12px)] md:bottom-6"
      role="region"
      aria-label={t('nav.notifications')}
    >
      {items.map((item) => {
        const Icon = icons[item.tone ?? 'info'];
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className="toast-in pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-card bg-inverse py-2.5 pe-2 ps-4 text-inverse-fg shadow-raised"
          >
            <Icon size={20} className={cn('shrink-0', item.tone === 'error' ? 'text-danger' : item.tone === 'success' ? 'text-accent' : '')} aria-hidden="true" />
            <p className="min-w-0 flex-1 text-secondary font-semibold">{item.title}</p>
            {item.action ? (
              <button
                type="button"
                onClick={() => {
                  item.action?.onClick();
                  onDismiss(item.id);
                }}
                className="min-h-11 rounded-control px-3 text-meta font-extrabold text-accent hover:bg-fg/10"
              >
                {item.action.label}
              </button>
            ) : null}
            <button type="button" onClick={() => onDismiss(item.id)} aria-label={t('common.dismiss')} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-fg/10">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function useToast(): (options: ToastOptions) => number {
  const push = useContext(ToastContext);
  if (!push) throw new Error('useToast must be used inside ToastProvider');
  return push;
}
