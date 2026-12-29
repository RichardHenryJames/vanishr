'use client';

import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SegmentItem<T extends string> {
  id: T;
  label: ReactNode;
  /** Accessible name when `label` is an icon. */
  ariaLabel?: string;
}

function useSlidingIndicator(active: string) {
  const container = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const measure = useCallback(() => {
    const el = container.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (el) setBox((prev) => (prev && prev.left === el.offsetLeft && prev.width === el.offsetWidth ? prev : { left: el.offsetLeft, width: el.offsetWidth }));
  }, []);
  useLayoutEffect(() => {
    measure();
    const el = container.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [active, measure]);
  return { container, box };
}

interface SegmentedProps<T extends string> {
  items: SegmentItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Accessible name of the group. */
  label: string;
  /** `pill` is lime on a sunken track; `underline` is the tab-bar style. */
  tone?: 'pill' | 'underline';
  className?: string;
  fullWidth?: boolean;
}

/** One choice out of a few (language, theme, visibility, notification filter). The active pill slides between options with spring.snappy. */
export function Segmented<T extends string>({ items, value, onChange, label, tone = 'pill', className, fullWidth }: SegmentedProps<T>) {
  const { container, box } = useSlidingIndicator(value);
  const onKeyDown = (event: KeyboardEvent) => {
    const index = items.findIndex((i) => i.id === value);
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = items[(index + step + items.length) % items.length];
    if (next) {
      onChange(next.id);
      requestAnimationFrame(() => container.current?.querySelector<HTMLElement>('[data-active="true"]')?.focus());
    }
  };
  return (
    <div
      ref={container}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('relative inline-flex rounded-control p-1', tone === 'pill' ? 'bg-sunken' : 'rounded-none border-b border-line p-0', fullWidth && 'flex w-full', className)}
    >
      {box ? (
        <span
          aria-hidden="true"
          className={cn('pointer-events-none absolute transition-[transform,width] duration-[360ms] [transition-timing-function:var(--ease-snappy)]', tone === 'pill' ? 'inset-y-1 rounded-[10px] bg-accent shadow-card' : 'bottom-0 h-0.5 rounded-full bg-fg')}
          style={{ width: box.width, transform: `translateX(${box.left}px)`, left: 0 }}
        />
      ) : null}
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={item.ariaLabel}
            data-active={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative z-10 inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-4 text-meta font-extrabold transition-colors duration-200',
              tone === 'pill' ? 'rounded-[10px]' : 'rounded-none',
              fullWidth && 'flex-1',
              active ? (tone === 'pill' ? 'text-on-accent' : 'text-fg') : 'text-fg-2 hover:text-fg',
              !box && active && (tone === 'pill' ? 'bg-accent' : 'border-b-2 border-fg'),
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export interface TabItem<T extends string> extends SegmentItem<T> {
  panel: ReactNode;
}

/** Tabs with panels (`role=tab` / `role=tabpanel`, arrow-key navigation) and the same sliding indicator. */
export function Tabs<T extends string>({ items, value, onChange, label, className }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label: string; className?: string }) {
  const base = useId();
  const { container, box } = useSlidingIndicator(value);
  const onKeyDown = (event: KeyboardEvent) => {
    const index = items.findIndex((i) => i.id === value);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = items[(index + step + items.length) % items.length];
    if (next) {
      onChange(next.id);
      requestAnimationFrame(() => container.current?.querySelector<HTMLElement>('[data-active="true"]')?.focus());
    }
  };
  const current = items.find((i) => i.id === value);
  return (
    <div className={className}>
      <div ref={container} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="relative flex overflow-x-auto border-b border-line [scrollbar-width:none]">
        {box ? <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-fg transition-[transform,width] duration-[360ms] [transition-timing-function:var(--ease-snappy)]" style={{ width: box.width, transform: `translateX(${box.left}px)` }} /> : null}
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`${base}-t-${item.id}`}
              aria-selected={active}
              aria-controls={`${base}-p-${item.id}`}
              data-active={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={cn('min-h-11 shrink-0 whitespace-nowrap px-4 text-meta font-extrabold transition-colors', active ? 'text-fg' : 'text-fg-2 hover:text-fg', !box && active && 'border-b-2 border-fg')}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {current ? (
        <div role="tabpanel" id={`${base}-p-${current.id}`} aria-labelledby={`${base}-t-${current.id}`} tabIndex={0} className="fade-in pt-4">
          {current.panel}
        </div>
      ) : null}
    </div>
  );
}
