'use client';

import type { PlanOption } from '@irl/shared';
import { Check, Trash2, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/Button';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';

export function OptionCover({ option, className }: { option: Pick<PlanOption, 'id' | 'event' | 'venue'>; className?: string }) {
  const info = useVenueTypeInfo(option.venue?.venueType ?? '');
  const image = option.event?.cover ?? option.venue?.cover ?? null;
  return (
    <Img
      image={image}
      sizes="72px"
      ratio={1}
      credit="tooltip"
      className={className}
      fallback={
        <PlaceArt
          seed={option.event?.id ?? option.venue?.id ?? option.id}
          icon={option.event?.category.icon ?? (option.venue ? info.icon : 'sparkles')}
          color={option.event?.category.color ?? (option.venue ? info.color : null)}
          venueType={option.venue && !option.event ? option.venue.venueType : undefined}
          className="absolute inset-0"
        />
      }
    />
  );
}

export function optionHref(option: PlanOption): string | null {
  if (option.event) return routes.event(option.event.citySlug, option.event.slug);
  if (option.venue) return routes.venue(option.venue.citySlug, option.venue.slug);
  return null;
}

interface OptionCardProps {
  option: PlanOption;
  /** Share of the group that picked this one, 0 to 1. */
  share: number;
  voting: boolean;
  leading: boolean;
  chosen: boolean;
  onToggle?: () => void;
  onRemove?: () => void;
}

/** One idea on the ballot: a bar that springs as votes arrive, voter faces flying in, and a tap target to say yes. */
export function OptionCard({ option, share, voting, leading, chosen, onToggle, onRemove }: OptionCardProps) {
  const { t, tn } = useI18n();
  const href = optionHref(option);
  const names = option.voters.map((v) => v.displayName).join(', ');
  return (
    <li className={cn('relative overflow-hidden rounded-card border-2 bg-raised shadow-card transition-colors duration-300', chosen ? 'border-accent' : option.votedByMe ? 'border-fg' : 'border-transparent')}>
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-0 start-0 transition-[width] duration-700 [transition-timing-function:var(--ease-bouncy)]', chosen ? 'bg-accent-soft' : leading ? 'bg-accent-soft' : 'bg-violet-soft')}
        style={{ width: `${Math.round(share * 100)}%` }}
      />
      <div className="relative flex items-center gap-3 p-3">
        <OptionCover option={option} className="w-16 shrink-0 rounded-control" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {chosen ? (
              <Badge tone="inverse" icon={<Trophy size={11} aria-hidden="true" />}>
                {t('social.plans.winner')}
              </Badge>
            ) : leading && voting ? (
              <Badge tone="accent">{t('social.plans.leading')}</Badge>
            ) : null}
          </div>
          <p className="line-clamp-2 text-body font-extrabold leading-snug">
            {href ? (
              <Link href={href} className="hover:underline">
                {option.title}
              </Link>
            ) : (
              option.title
            )}
          </p>
          {option.note ? <p className="line-clamp-2 text-caption text-fg-2">{option.note}</p> : null}
          <div className="mt-1 flex items-center gap-2 text-caption font-bold text-fg-2">
            {option.voters.length > 0 ? <AvatarStack users={option.voters} total={option.votes} max={5} size={22} animate /> : null}
            <span key={option.votes} className="pop inline-block tabular" aria-live="polite">
              {tn('social.plans.votes', option.votes)}
            </span>
            {names ? <span className="sr-only">{t('social.plans.voters', { names })}</span> : null}
          </div>
        </div>
        {onRemove ? (
          <IconButton label={t('social.plans.removeOption', { title: option.title })} onClick={onRemove}>
            <Trash2 size={16} aria-hidden="true" />
          </IconButton>
        ) : null}
        {onToggle ? (
          <button
            type="button"
            aria-pressed={option.votedByMe}
            aria-label={option.votedByMe ? t('social.plans.unvoteFor', { title: option.title }) : t('social.plans.voteFor', { title: option.title })}
            onClick={onToggle}
            className={cn('press flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 transition-colors', option.votedByMe ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-raised')}
            style={{ ['--press' as string]: 0.9 }}
          >
            {option.votedByMe ? <Check size={24} strokeWidth={3} aria-hidden="true" className="pop" /> : <span aria-hidden="true" className="h-3 w-3 rounded-full bg-line-strong" />}
          </button>
        ) : null}
      </div>
    </li>
  );
}
