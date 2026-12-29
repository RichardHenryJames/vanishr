'use client';

import { useEffect, useRef } from 'react';
import { haptic } from '@/components/motion/haptics';
import { prefersReducedMotion } from '@/components/motion/useReducedMotion';

const COLORS = ['var(--irl-accent)', 'var(--irl-violet)', 'var(--irl-success)', 'var(--irl-warning)', 'var(--irl-danger)'];

/**
 * A single burst of paper over the whole screen, drawn with the Web Animations API (no library). Skipped entirely for reduced
 * motion: the "It's decided" card carries the moment on its own.
 */
export function Confetti({ count = 90 }: { count?: number }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    haptic('success');
    const host = layer.current;
    if (!host || prefersReducedMotion() || typeof host.animate !== 'function') return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const pieces: HTMLSpanElement[] = [];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      const size = 6 + Math.random() * 8;
      piece.style.cssText = `position:absolute;left:50%;top:40%;width:${size}px;height:${size * 0.45}px;border-radius:2px;background:${COLORS[i % COLORS.length]}`;
      host.appendChild(piece);
      pieces.push(piece);
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.25 + Math.random() * 0.75;
      const x = Math.cos(angle) * speed * Math.min(width, 700) * 0.6;
      const lift = Math.sin(angle) * speed * height * 0.35 - height * 0.12;
      piece.animate(
        [
          { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
          { transform: `translate(${x * 0.8}px, ${lift}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${x}px, ${height * 0.65}px) rotate(${Math.random() * 1080}deg)`, opacity: 0 },
        ],
        { duration: 1600 + Math.random() * 900, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'forwards' },
      );
    }
    const done = setTimeout(() => pieces.forEach((p) => p.remove()), 2600);
    return () => {
      clearTimeout(done);
      pieces.forEach((p) => p.remove());
    };
  }, [count]);
  return <div ref={layer} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" />;
}
