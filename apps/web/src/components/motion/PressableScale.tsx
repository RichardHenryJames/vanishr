import { createElement, type ComponentPropsWithoutRef, type CSSProperties, type ElementType } from 'react';
import { cn } from '@/lib/cn';
import { pressScale } from './tokens';

type Props<T extends ElementType> = {
  as?: T;
  /** `card` = 0.97 for cards and large targets, `small` = 0.94 for small controls, or a number. */
  scale?: keyof typeof pressScale | number;
  className?: string;
  style?: CSSProperties;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'scale' | 'className' | 'style'>;

/**
 * Press-in feedback: scales down on press (spring.snappy feel) and springs back with overshoot (spring.bouncy), in CSS so it
 * answers within one frame, costs no JavaScript and is switched off by `prefers-reduced-motion` in globals.css.
 */
export function PressableScale<T extends ElementType = 'div'>({ as, scale = 'card', className, style, ...rest }: Props<T>) {
  const value = typeof scale === 'number' ? scale : pressScale[scale];
  return createElement(as ?? 'div', { ...rest, className: cn('press', className), style: { ['--press' as string]: value, ...style } });
}
