'use client';

import { BadgeCheck, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';

export type BadgeTone = 'neutral' | 'violet' | 'accent' | 'success' | 'danger' | 'inverse';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-sunken text-fg-2',
  violet: 'bg-violet-soft text-fg',
  accent: 'bg-accent-soft text-fg',
  success: 'bg-accent-soft text-success',
  danger: 'bg-danger-soft text-danger',
  inverse: 'bg-scrim text-on-dark backdrop-blur-sm',
};

export function Badge({ tone = 'neutral', icon, className, children }: { tone?: BadgeTone; icon?: ReactNode; className?: string; children: ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-extrabold leading-tight', tones[tone], className)}>{icon}{children}</span>;
}

export type BadgeKind = 'sample' | 'suggestion' | 'verified' | 'free' | 'cancelled' | 'soon';

/** The labels the product promises: "Sample" for demo data, "Curated suggestion" for undated ideas, "Verified" for organizers. */
export function StatusBadge({ kind, className }: { kind: BadgeKind; className?: string }) {
  const { t } = useT();
  const props: Record<BadgeKind, { tone: BadgeTone; icon?: ReactNode }> = {
    sample: { tone: 'violet' },
    suggestion: { tone: 'accent', icon: <Sparkles size={12} aria-hidden="true" /> },
    verified: { tone: 'success', icon: <BadgeCheck size={13} aria-hidden="true" /> },
    free: { tone: 'accent' },
    cancelled: { tone: 'danger' },
    soon: { tone: 'neutral' },
  };
  const { tone, icon } = props[kind];
  return (
    <Badge tone={tone} icon={icon} className={className}>
      {t(`badge.${kind}`)}
    </Badge>
  );
}
