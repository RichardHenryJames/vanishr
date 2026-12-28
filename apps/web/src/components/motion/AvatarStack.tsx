'use client';

import type { UserSummary } from '@irl/shared';
import { Avatar, type AvatarProps } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';

export interface AvatarStackProps {
  users: UserSummary[];
  /** Total people, including the ones not listed. Drives the "+N" bubble. */
  total?: number;
  max?: number;
  size?: AvatarProps['size'];
  /** Lime ring on every avatar (people the viewer follows). */
  ring?: AvatarProps['ring'];
  className?: string;
  /** Springs the avatars in one after the other. */
  animate?: boolean;
}

/** Overlapping avatars with a "+N" overflow bubble. Decorative next to a text count; give the count text to screen readers. */
export function AvatarStack({ users, total, max = 3, size = 28, ring = 'none', className, animate }: AvatarStackProps) {
  const shown = users.slice(0, max);
  const extra = Math.max(0, (total ?? users.length) - shown.length);
  if (shown.length === 0 && extra === 0) return null;
  const overlap = Math.round(size * 0.32);
  return (
    <span className={cn('inline-flex items-center', className)} aria-hidden="true">
      {shown.map((user, i) => (
        <span key={user.id} className={cn('rounded-full ring-2 ring-bg', animate && 'reveal')} style={{ marginInlineStart: i === 0 ? 0 : -overlap, animationDelay: animate ? `${i * 40}ms` : undefined, zIndex: shown.length - i }}>
          <Avatar user={user} size={size} ring={ring} />
        </span>
      ))}
      {extra > 0 ? (
        <span
          className="inline-flex items-center justify-center rounded-full bg-sunken text-caption font-extrabold text-fg ring-2 ring-bg"
          style={{ height: size, minWidth: size, marginInlineStart: shown.length ? -overlap : 0, paddingInline: 4 }}
        >
          +{extra > 99 ? '99' : extra}
        </span>
      ) : null}
    </span>
  );
}
