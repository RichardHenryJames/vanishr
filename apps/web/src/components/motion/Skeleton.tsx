'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface SkeletonProps {
  className?: string;
  style?: CSSProperties;
  /** Width / height, for blocks that should keep a fixed shape (cards, covers). */
  ratio?: number;
}

/** A shimmering placeholder shaped like the content it stands in for. Decorative: the region announces loading, not each block. */
export function Skeleton({ className, style, ratio }: SkeletonProps) {
  return <div aria-hidden="true" className={cn('skeleton', className)} style={{ aspectRatio: ratio, ...style }} />;
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-3.5" style={{ width: i === lines - 1 ? '62%' : '100%' }} />
      ))}
    </div>
  );
}

/**
 * Skeleton to content: both layers share one grid cell, so the box never changes size; the content fades in over the skeleton,
 * which is removed once the fade has finished. Screen readers get one polite "loading" status for the whole region.
 */
export function CrossFade({ ready, skeleton, children, label, className }: { ready: boolean; skeleton: ReactNode; children: ReactNode; label: string; className?: string }) {
  const [gone, setGone] = useState(ready);
  useEffect(() => {
    if (!ready) {
      setGone(false);
      return;
    }
    const id = setTimeout(() => setGone(true), 240);
    return () => clearTimeout(id);
  }, [ready]);
  return (
    <div className={cn('grid', className)} aria-busy={!ready}>
      {!ready && (
        <span role="status" className="sr-only">
          {label}
        </span>
      )}
      {!gone && (
        <div className={cn('transition-opacity duration-200 [grid-area:1/1]', ready ? 'opacity-0' : 'opacity-100')} aria-hidden="true">
          {skeleton}
        </div>
      )}
      {ready && <div className={cn('[grid-area:1/1]', !gone && 'fade-in')}>{children}</div>}
    </div>
  );
}
