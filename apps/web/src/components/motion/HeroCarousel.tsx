'use client';

import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { haptic } from './haptics';
import { HERO_INTERVAL_MS } from './tokens';
import { prefersReducedMotion, useReducedMotion } from './useReducedMotion';

export interface HeroCarouselProps<T> {
  items: T[];
  /** Accessible name of the carousel. */
  label: string;
  getKey: (item: T) => string;
  /** The picture layer. It is parallaxed at about 0.3x of the swipe, so fill it edge to edge (`absolute inset-0`). */
  renderMedia: (item: T, index: number) => ReactNode;
  /** Content over the bottom scrim: title, date, venue, price, Save and Going. */
  renderContent: (item: T, index: number, active: boolean) => ReactNode;
  className?: string;
  /** Aspect classes; defaults to 4/5 on phones and 16/9 from `md`. */
  aspectClassName?: string;
  autoAdvanceMs?: number;
}

/**
 * Home hero: a full-bleed snap pager with parallax imagery, a bottom scrim, elastic pagination dots, arrow buttons for pointer
 * devices and a 6 s auto-advance that stops for good on any interaction (touch, wheel, key, focus) and never starts under
 * reduced motion. ARIA carousel semantics: labelled region, one labelled group per slide, polite live updates once paused.
 * Scroll-linked effects write CSS variables straight to the DOM, so swiping never re-renders React.
 */
export function HeroCarousel<T>({ items, label, getKey, renderMedia, renderContent, className, aspectClassName = 'aspect-[4/5] md:aspect-[16/9]', autoAdvanceMs = HERO_INTERVAL_MS }: HeroCarouselProps<T>) {
  const { t } = useT();
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const slides = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(true);
  const stopped = useRef(false);
  const activeRef = useRef(0);
  const count = items.length;

  // Autoplay is opt-out, and a visitor who prefers reduced motion starts paused.
  useEffect(() => {
    if (count > 1 && !prefersReducedMotion() && !stopped.current) setPlaying(true);
  }, [count]);
  useEffect(() => {
    if (reduced) setPlaying(false);
  }, [reduced]);

  const applyProgress = useCallback((progress: number) => {
    slides.current.forEach((slide, i) => slide?.style.setProperty('--p', (progress - i).toFixed(3)));
    dots.current.forEach((dot, i) => {
      if (!dot) return;
      const near = Math.max(0, 1 - Math.abs(progress - i));
      dot.style.width = `${8 + 16 * near}px`;
      dot.style.opacity = String(0.5 + 0.5 * near);
    });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const progress = el.scrollLeft / Math.max(1, el.clientWidth);
        applyProgress(progress);
        const index = Math.min(count - 1, Math.max(0, Math.round(progress)));
        if (index !== activeRef.current) {
          activeRef.current = index;
          setActive(index);
          haptic('light');
        }
      });
    };
    applyProgress(el.scrollLeft / Math.max(1, el.clientWidth));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', onScroll);
    };
  }, [applyProgress, count]);

  // Keep the current slide aligned when the width changes (rotation, window resize).
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.scrollTo({ left: activeRef.current * el.clientWidth, behavior: 'auto' }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? true), { threshold: 0.4 });
    io.observe(node);
    return () => io.disconnect();
  }, []);

  const goTo = useCallback((index: number, smooth = true) => {
    const el = track.current;
    if (!el) return;
    const target = (index + count) % count;
    el.scrollTo({ left: target * el.clientWidth, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  }, [count]);

  useEffect(() => {
    if (!playing || !visible || count < 2) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') goTo(activeRef.current + 1);
    }, autoAdvanceMs);
    return () => clearInterval(id);
  }, [playing, visible, count, goTo, autoAdvanceMs]);

  const stop = () => {
    stopped.current = true;
    setPlaying(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      stop();
      goTo(activeRef.current + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stop();
      goTo(activeRef.current - 1);
    }
  };

  if (count === 0) return null;
  const arrow = 'absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-scrim text-on-dark backdrop-blur-md transition-colors hover:bg-fg [@media(pointer:fine)]:flex';
  return (
    <section ref={root} aria-roledescription="carousel" aria-label={label} className={cn('group/hero relative overflow-hidden bg-sunken md:rounded-xl', className)} onKeyDown={onKeyDown}>
      <div
        ref={track}
        className="hero-track"
        aria-live={playing ? 'off' : 'polite'}
        onPointerDown={stop}
        onTouchStart={stop}
        onWheel={stop}
        onFocus={stop}
      >
        {items.map((item, i) => (
          <div
            key={getKey(item)}
            ref={(el) => {
              slides.current[i] = el;
            }}
            role="group"
            aria-roledescription="slide"
            aria-label={t('a11y.slide', { n: i + 1, total: count })}
            className={cn('hero-slide', aspectClassName)}
          >
            <div className="hero-parallax">{renderMedia(item, i)}</div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-scrim via-scrim/60 to-transparent" aria-hidden="true" />
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-4 pb-11 text-on-dark md:p-8 md:pb-12">{renderContent(item, i, i === active)}</div>
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          <button type="button" aria-label={t('a11y.previousSlide')} onClick={() => { stop(); goTo(active - 1); }} className={cn(arrow, 'start-3 opacity-0 transition-opacity group-hover/hero:opacity-100 focus-visible:opacity-100')}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" aria-label={t('a11y.nextSlide')} onClick={() => { stop(); goTo(active + 1); }} className={cn(arrow, 'end-3 opacity-0 transition-opacity group-hover/hero:opacity-100 focus-visible:opacity-100')}>
            <ChevronRight size={22} aria-hidden="true" />
          </button>
          <div className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-2 px-4 md:bottom-4">
            <div className="flex items-center gap-1.5 rounded-full bg-scrim/50 px-2.5 py-2 backdrop-blur-md">
              {items.map((item, i) => (
                <button
                  key={getKey(item)}
                  ref={(el) => {
                    dots.current[i] = el;
                  }}
                  type="button"
                  aria-label={t('a11y.goToSlide', { n: i + 1 })}
                  aria-current={i === active ? 'true' : undefined}
                  onClick={() => {
                    stop();
                    goTo(i);
                  }}
                  className="relative h-2 overflow-hidden rounded-full bg-on-dark/50 before:absolute before:-inset-3 before:content-['']"
                  style={{ width: i === 0 ? 24 : 8 }}
                >
                  {playing && i === active ? (
                    <span key={`${active}-${playing}`} className="absolute inset-0 origin-left rounded-full bg-accent" style={{ animation: `hero-fill ${autoAdvanceMs}ms linear forwards` }} />
                  ) : (
                    <span className={cn('absolute inset-0 rounded-full transition-colors', i === active ? 'bg-on-dark' : 'bg-transparent')} />
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label={playing ? t('a11y.pause') : t('a11y.play')}
              aria-pressed={!playing}
              onClick={() => {
                stopped.current = playing;
                setPlaying((p) => !p);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-scrim/50 text-on-dark backdrop-blur-md before:absolute before:h-11 before:w-11 before:content-['']"
            >
              {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
