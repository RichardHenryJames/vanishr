'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { prefersReducedMotion } from './useReducedMotion';

export interface RailProps {
  /** Accessible name of the scrolling region, e.g. the section title. */
  label: string;
  children: ReactNode;
  className?: string;
  /** Classes for each item's wrapper; set the card width here so the next card peeks (e.g. `w-[78%] max-w-80 sm:w-72`). */
  itemClassName?: string;
  /** Pixel gap between cards. */
  gap?: number;
  /** Staggers the first eight cards in once. */
  stagger?: boolean;
  /** Pull the track to the screen edge inside a padded page (negative margin that cancels the page gutter). */
  bleed?: boolean;
}

/**
 * Horizontal slider on CSS scroll-snap: cards snap to the start edge with the next card peeking, edge fades appear only on the
 * side that has more content, arrow buttons (pointer devices) and the arrow keys scroll by a page. Native scrolling keeps it on
 * the compositor thread, so it stays smooth on a mid-range phone.
 */
export function Rail({ label, children, className, itemClassName, gap = 12, stagger = true, bleed = true }: RailProps) {
  const { t } = useT();
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', onScroll);
      ro.disconnect();
    };
  }, [measure]);

  const page = (direction: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.target !== track.current) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      page(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      page(-1);
    }
  };

  const arrow = 'absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-raised text-fg shadow-raised transition-opacity duration-200 hover:bg-sunken [@media(pointer:fine)]:flex';
  return (
    <div className={cn('group/rail relative', bleed ? '-mx-4 [--rail-inset:1rem] md:-mx-6 md:[--rail-inset:1.5rem] lg:-mx-8 lg:[--rail-inset:2rem]' : '[--rail-inset:0px]', className)}>
      <ul
        ref={track}
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className={cn('rail-track', stagger && 'stagger', edges.start && 'rail-fade-start', edges.end && 'rail-fade-end')}
        style={{ ['--rail-gap' as string]: `${gap}px` }}
      >
        {Children.toArray(children).map((child, i) => (
          <li key={i} className={itemClassName}>
            {child}
          </li>
        ))}
      </ul>
      <button type="button" aria-label={t('a11y.scrollBack')} onClick={() => page(-1)} tabIndex={-1} className={cn(arrow, 'start-1 opacity-0 group-hover/rail:opacity-100', !edges.start && 'pointer-events-none !opacity-0')}>
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <button type="button" aria-label={t('a11y.scrollForward')} onClick={() => page(1)} tabIndex={-1} className={cn(arrow, 'end-1 opacity-0 group-hover/rail:opacity-100', !edges.end && 'pointer-events-none !opacity-0')}>
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </div>
  );
}
