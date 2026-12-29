'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { prefersReducedMotion } from '@/components/motion/useReducedMotion';
import { cn } from '@/lib/cn';

export interface PreviewItem {
  id: string;
  node: ReactNode;
}

interface PreviewPagerProps {
  items: PreviewItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  label: string;
  className?: string;
}

/**
 * The cards under a map: a snapping pager that follows the selected pin, and selects the pin of the card you swipe to.
 */
export function PreviewPager({ items, selectedId, onSelect, label, className }: PreviewPagerProps) {
  const track = useRef<HTMLUListElement>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());
  const driving = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const select = useRef(onSelect);
  const selected = useRef(selectedId);

  useEffect(() => {
    select.current = onSelect;
    selected.current = selectedId;
  }, [onSelect, selectedId]);

  useEffect(() => {
    const el = track.current;
    const card = selectedId ? cards.current.get(selectedId) : null;
    if (!el || !card) return;
    const left = card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2;
    if (Math.abs(el.scrollLeft - left) < 8) return;
    driving.current = true;
    el.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [selectedId, items]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => {
        if (driving.current) {
          driving.current = false;
          return;
        }
        const middle = el.scrollLeft + el.clientWidth / 2;
        let best: string | null = null;
        let distance = Infinity;
        for (const [id, card] of cards.current) {
          const d = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
          if (d < distance) [best, distance] = [id, d];
        }
        if (best && best !== selected.current) select.current(best);
      }, 140);
    };
    const takeOver = () => {
      driving.current = false;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('pointerdown', takeOver, { passive: true });
    el.addEventListener('wheel', takeOver, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('pointerdown', takeOver);
      el.removeEventListener('wheel', takeOver);
      if (settle.current) clearTimeout(settle.current);
    };
  }, []);

  return (
    <ul ref={track} aria-label={label} tabIndex={0} className={cn('no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7.5%] pb-2 pt-1', className)}>
      {items.map((item) => (
        <li
          key={item.id}
          ref={(el) => {
            if (el) cards.current.set(item.id, el);
            else cards.current.delete(item.id);
          }}
          onFocusCapture={() => select.current(item.id)}
          className={cn('w-[85%] max-w-sm shrink-0 snap-center rounded-card transition-shadow duration-200', item.id === selectedId && 'ring-2 ring-accent')}
        >
          {item.node}
        </li>
      ))}
    </ul>
  );
}
