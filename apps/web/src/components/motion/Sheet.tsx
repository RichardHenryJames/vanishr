'use client';

import { X } from 'lucide-react';
import { animate, m, useDragControls, useMotionValue, useMotionValueEvent, type PanInfo } from 'motion/react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { haptic } from './haptics';
import { spring } from './tokens';
import { prefersReducedMotion } from './useReducedMotion';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /**
   * Visible height as a fraction of the viewport for each stop, smallest first (peek, half, full). With one value the sheet fits
   * its content. Dragging settles on the nearest stop; dragging below the lowest one dismisses.
   */
  snapPoints?: number[];
  initialSnap?: number;
  /** Hide the visible title (it is still the accessible name). */
  hideTitle?: boolean;
  className?: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Bottom sheet on a native `<dialog>` (focus trap, Escape, inert page, top layer for free) with the UX-BAR behaviour layered on:
 * snap points, a backdrop whose blur and dim follow the drag, rubber-banding at the edges, swipe down to dismiss and a close
 * button for everyone who is not dragging. Drag starts only on the handle and header so the content can scroll.
 */
export function Sheet({ open, onClose, title, description, children, snapPoints = [1], initialSnap, hideTitle, className }: SheetProps) {
  const { t } = useT();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const controls = useDragControls();
  const y = useMotionValue(10_000);
  const [mounted, setMounted] = useState(open);
  const [height, setHeight] = useState(0);
  const snapIndex = useRef(initialSnap ?? snapPoints.length - 1);
  const closing = useRef(false);

  const stops = useCallback(
    (panelHeight: number) => {
      const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
      return snapPoints.map((f) => panelHeight - Math.min(panelHeight, f * vh));
    },
    [snapPoints],
  );

  useMotionValueEvent(y, 'change', (v) => {
    if (height > 0) dialog.current?.style.setProperty('--dim', String(clamp(1 - v / height, 0, 1)));
  });

  const moveTo = useCallback(
    (target: number, done?: () => void) => {
      if (prefersReducedMotion()) {
        y.set(target);
        done?.();
        return;
      }
      animate(y, target, { ...spring.gentle, onComplete: done });
    },
    [y],
  );

  const finishClose = useCallback(() => {
    closing.current = false;
    dialog.current?.close();
    setMounted(false);
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    haptic('light');
    moveTo(height || 600, finishClose);
  }, [finishClose, height, moveTo]);

  if (open && !mounted) setMounted(true);
  // Closing is animated: stay mounted until the panel has left the screen.
  useEffect(() => {
    if (!open && mounted && !closing.current) requestClose();
  }, [open, mounted, requestClose]);

  // Open: show the dialog, measure the panel, then spring to the initial stop.
  useLayoutEffect(() => {
    if (!mounted || !open) return;
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    const measured = panel.current?.offsetHeight ?? 0;
    setHeight(measured);
    y.set(measured || 10_000);
    snapIndex.current = initialSnap ?? snapPoints.length - 1;
  }, [mounted, open, initialSnap, snapPoints.length, y]);

  useEffect(() => {
    if (!mounted || !open || height === 0) return;
    moveTo(stops(height)[snapIndex.current] ?? 0);
    // Only when the panel has been measured; later drags move it themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height, mounted, open]);

  useEffect(() => {
    const el = panel.current;
    if (!el || !mounted) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [mounted]);

  const onDragEnd = (_: PointerEvent, info: PanInfo) => {
    const positions = stops(height);
    const projected = y.get() + info.velocity.y * 0.18;
    const dismissAt = (positions[0] ?? 0) + (height - (positions[0] ?? 0)) * 0.55;
    if (projected > dismissAt || info.velocity.y > 900) return requestClose();
    let best = 0;
    positions.forEach((p, i) => {
      if (Math.abs(p - projected) < Math.abs((positions[best] ?? 0) - projected)) best = i;
    });
    if (best !== snapIndex.current) haptic('light');
    snapIndex.current = best;
    moveTo(positions[best] ?? 0);
  };

  if (!mounted) return null;
  const positions = height ? stops(height) : [0];
  const multi = snapPoints.length > 1;
  const panelHeight = multi ? `min(${Math.round(Math.max(...snapPoints) * 100)}dvh, 92dvh)` : undefined;

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={titleId}
      aria-describedby={description ? `${titleId}-d` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) requestClose();
      }}
    >
      <m.div
        ref={panel}
        drag="y"
        dragControls={controls}
        dragListener={false}
        dragMomentum={false}
        dragElastic={{ top: 0.08, bottom: 0.25 }}
        dragConstraints={{ top: Math.min(...positions), bottom: height }}
        onDragEnd={onDragEnd}
        style={{ y, height: panelHeight }}
        className={cn('relative flex max-h-[92dvh] w-full max-w-[34rem] flex-col rounded-t-xl bg-raised text-fg shadow-raised', className)}
      >
        <div className="touch-none select-none px-5 pb-1 pt-2" onPointerDown={(e) => controls.start(e)} aria-label={t('a11y.dragHandle')}>
          <div className="mx-auto h-1.5 w-10 rounded-full bg-line-strong" aria-hidden="true" />
          <div className="flex min-h-11 items-center justify-between gap-3 pt-2">
            <h2 id={titleId} className={cn('text-section', hideTitle && 'sr-only')}>
              {title}
            </h2>
            <button type="button" onClick={requestClose} aria-label={t('a11y.closeSheet')} onPointerDown={(e) => e.stopPropagation()} className="flex h-11 w-11 items-center justify-center rounded-full text-fg-2 hover:bg-sunken">
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          {description ? (
            <p id={`${titleId}-d`} className="pb-1 text-secondary text-fg-2">
              {description}
            </p>
          ) : null}
        </div>
        <div className="safe-bottom min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">{children}</div>
      </m.div>
    </dialog>
  );
}
