'use client';

import type { UserSummary } from '@irl/shared';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { hashString } from '@/lib/color';

type AvatarUser = Pick<UserSummary, 'id' | 'displayName' | 'avatar'>;

const TONES = ['bg-violet-soft text-fg', 'bg-accent-soft text-fg', 'bg-sunken text-fg', 'bg-danger-soft text-fg'] as const;

/** First user-perceived character (a Devanagari conjunct or a combining mark stays whole). */
export function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const Segmenter = (Intl as { Segmenter?: new (l?: string, o?: { granularity: 'grapheme' }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  const first = Segmenter ? [...new Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed)][0]?.segment : Array.from(trimmed)[0];
  return (first ?? '?').toUpperCase();
}

export interface AvatarProps {
  user: AvatarUser;
  /** Pixel size of the circle. */
  size?: 18 | 22 | 24 | 28 | 32 | 40 | 48 | 56 | 72 | 96;
  /** `friend` draws the lime ring used for people you follow. */
  ring?: 'none' | 'friend';
  className?: string;
}

export function Avatar({ user, size = 40, ring = 'none', className }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const photo = user.avatar && !failed ? user.avatar : null;
  const tone = TONES[hashString(user.id) % TONES.length]!;
  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-extrabold', !photo && tone, ring === 'friend' && 'ring-2 ring-accent ring-offset-2 ring-offset-bg', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), backgroundColor: photo?.color ?? undefined }}
      role="img"
      aria-label={user.displayName}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- CDN renditions, see Img
        <img src={photo.urls.sm} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true">{initialOf(user.displayName)}</span>
      )}
    </span>
  );
}
