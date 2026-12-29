'use client';

import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { CountTicker } from './CountTicker';
import { haptic } from './haptics';

const PARTICLES = 8;

export interface BurstButtonProps {
  pressed: boolean;
  /** Called with the requested next state. Update optimistically in the parent and roll back on error (see `useOptimisticToggle`). */
  onPressedChange: (next: boolean) => void;
  /** Accessible name. Also shown when `showLabel`. */
  label: string;
  icon: LucideIcon;
  /** Shown while not pressed, so a check mark only ever means "done". */
  idleIcon?: LucideIcon;
  showLabel?: boolean;
  count?: number;
  /** `glass` sits on photos, `solid` on surfaces. */
  surface?: 'glass' | 'solid';
  size?: 'md' | 'lg';
  disabled?: boolean;
  /** Draw the icon's stroke on when it becomes pressed (for check marks). */
  drawOnPress?: boolean;
  className?: string;
  /** Prevents a surrounding link from also navigating (cards are links). */
  stopPropagation?: boolean;
}

/**
 * Save, Interested and Going control. Optimistic toggle with: an outline-to-filled icon that pops, a burst of particles, a counter
 * that ticks like an odometer, a haptic, and a calm equivalent for reduced motion (colour change only, via globals.css).
 */
export function BurstButton({ pressed, onPressedChange, label, icon, idleIcon, showLabel, count, surface = 'solid', size = 'md', disabled, drawOnPress, className, stopPropagation = true }: BurstButtonProps) {
  const Icon = !pressed && idleIcon ? idleIcon : icon;
  const [burst, setBurst] = useState(0);
  const [popKey, setPopKey] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const toggle = (event: React.MouseEvent) => {
    if (stopPropagation) {
      event.preventDefault();
      event.stopPropagation();
    }
    const next = !pressed;
    haptic(next ? 'success' : 'light');
    setPopKey((k) => k + 1);
    if (next) {
      setBurst((b) => b + 1);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setBurst(0), 600);
    }
    onPressedChange(next);
  };

  const dimension = size === 'lg' ? 'min-h-12 min-w-12 text-button' : 'min-h-11 min-w-11 text-meta';
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={showLabel ? undefined : label}
      disabled={disabled}
      onClick={toggle}
      className={cn(
        'press relative inline-flex items-center justify-center gap-1.5 rounded-full px-3 font-bold transition-colors duration-200 disabled:opacity-60',
        dimension,
        pressed
          ? 'bg-accent text-on-accent'
          : surface === 'glass'
            ? 'bg-scrim text-on-dark backdrop-blur-md hover:bg-fg/80'
            : 'bg-raised text-fg shadow-card hover:bg-sunken',
        className,
      )}
      style={{ ['--press' as string]: 0.94 }}
    >
      <span key={popKey} className={cn('relative inline-flex', popKey > 0 && pressed && 'pop', pressed && drawOnPress && 'draw-check')}>
        <Icon size={size === 'lg' ? 22 : 20} strokeWidth={2.2} fill={pressed && !drawOnPress ? 'currentColor' : 'none'} aria-hidden="true" />
        {burst > 0 && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0">
            {Array.from({ length: PARTICLES }, (_, i) => {
              const angle = (i / PARTICLES) * Math.PI * 2;
              const distance = 22 + (i % 2) * 8;
              return (
                <span
                  key={`${burst}-${i}`}
                  className="burst-particle"
                  style={{ ['--bx' as string]: `${Math.cos(angle) * distance}px`, ['--by' as string]: `${Math.sin(angle) * distance}px`, ['--burst-color' as string]: i % 2 ? 'var(--irl-accent)' : 'var(--irl-violet)' }}
                />
              );
            })}
          </span>
        )}
      </span>
      {showLabel ? <span>{label}</span> : null}
      {typeof count === 'number' ? <CountTicker value={count} className="min-w-[1ch]" /> : null}
    </button>
  );
}
