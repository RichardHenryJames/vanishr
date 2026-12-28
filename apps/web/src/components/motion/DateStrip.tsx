'use client';

import type { UserSummary } from '@irl/shared';
import { useEffect, useRef } from 'react';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { dayParts, todayKey } from '@/lib/dates';
import { prefersReducedMotion } from './useReducedMotion';
import { AvatarStack } from './AvatarStack';
import { CountTicker } from './CountTicker';
import { haptic } from './haptics';

export interface DateStripDay {
  /** Local date, YYYY-MM-DD. */
  date: string;
  /** Everyone going that day (all visibilities). */
  count: number;
  /** People to show in the badge (friends first). */
  people?: UserSummary[];
  /** Viewer already said they are going that day. */
  mine?: boolean;
}

export interface DateStripProps {
  days: DateStripDay[];
  selected: string;
  onSelect: (date: string) => void;
  timezone: string;
  /** Accessible name of the group, e.g. "Days you can pick". */
  label: string;
  className?: string;
}

/**
 * Snapping strip of date chips. Today is outlined, weekends are tinted, each chip carries an avatar-stack badge and a count that
 * ticks in, and the selected chip is lime. A radio group with roving focus: arrow keys move and select, Home and End jump.
 */
export function DateStrip({ days, selected, onSelect, timezone, label, className }: DateStripProps) {
  const { locale, t, tn } = useI18n();
  const track = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const today = todayKey(timezone);

  // Center the selected chip horizontally without moving the page vertically.
  useEffect(() => {
    const el = track.current;
    const chip = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!el || !chip) return;
    const left = chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
    el.scrollTo({ left, behavior: first.current || prefersReducedMotion() ? 'auto' : 'smooth' });
    first.current = false;
  }, [selected]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const index = days.findIndex((d) => d.date === selected);
    let next = index;
    if (event.key === 'ArrowRight') next = Math.min(days.length - 1, index + 1);
    else if (event.key === 'ArrowLeft') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = days.length - 1;
    else return;
    event.preventDefault();
    const target = days[next];
    if (target && target.date !== selected) {
      onSelect(target.date);
      requestAnimationFrame(() => track.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
    }
  };

  return (
    <div ref={track} role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={cn('no-scrollbar -mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-2 pt-1 md:mx-0 md:px-0', className)}>
      {days.map((day) => {
        const parts = dayParts(day.date, locale);
        const isSelected = day.date === selected;
        const isToday = day.date === today;
        return (
          <button
            key={day.date}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => {
              if (!isSelected) haptic('light');
              onSelect(day.date);
            }}
            className={cn(
              'press relative flex min-h-[88px] w-[68px] shrink-0 snap-center flex-col items-center justify-between rounded-card px-2 py-2.5 text-center transition-colors duration-200',
              isSelected ? 'bg-accent text-on-accent shadow-card' : parts.weekend ? 'bg-violet-soft text-fg' : 'bg-raised text-fg shadow-card',
              isToday && !isSelected && 'ring-2 ring-fg/25',
            )}
            style={{ ['--press' as string]: 0.94 }}
          >
            <span className="text-caption font-extrabold uppercase tracking-wide opacity-80">{isToday ? t('time.today') : parts.weekday}</span>
            <span className="text-section font-extrabold leading-none">{parts.day}</span>
            <span className="flex h-6 items-center justify-center gap-1 text-caption font-bold">
              {day.count > 0 ? (
                <>
                  {day.people && day.people.length > 0 ? <AvatarStack users={day.people} total={day.people.length} max={2} size={18} /> : null}
                  <CountTicker value={day.count} />
                </>
              ) : (
                <span className="opacity-50" aria-hidden="true">·</span>
              )}
            </span>
            {day.mine ? <span aria-hidden="true" className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-fg" /> : null}
            <span className="sr-only">
              {parts.weekdayLong} {parts.day} {parts.month}
              {day.count > 0 ? `, ${tn('cards.going', day.count)}` : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}
