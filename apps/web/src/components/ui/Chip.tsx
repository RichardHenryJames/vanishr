'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { haptic } from '@/components/motion/haptics';

interface ChipProps {
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  children: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** `toggle` for multi-select (interests), `single` when exactly one chip is active (filters). */
  mode?: 'toggle' | 'single';
}

/** Selectable pill (interest, category, filter). Fills lime on select with a pop and a light haptic. */
export function Chip({ selected, onSelectedChange, children, icon, disabled, className, mode = 'toggle' }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={mode === 'toggle' ? selected : undefined}
      aria-current={mode === 'single' && selected ? 'true' : undefined}
      disabled={disabled}
      onClick={() => {
        haptic('light');
        onSelectedChange(!selected);
      }}
      className={cn(
        'press relative inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-meta font-extrabold transition-colors duration-200 disabled:opacity-50',
        selected ? 'bg-accent text-on-accent' : 'bg-raised text-fg shadow-card hover:bg-sunken',
        className,
      )}
      style={{ ['--press' as string]: 0.94 }}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}
