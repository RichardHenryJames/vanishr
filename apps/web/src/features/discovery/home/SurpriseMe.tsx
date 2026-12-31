'use client';

import { hasRealPhoto, type EventCard as EventData, type HangoutCard as HangoutData, type HomeFeed, type VenueSummary } from '@irl/shared';
import { Shuffle, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { HangoutCard, VenueCard } from '@/components/cards/PlaceCards';
import { Button } from '@/components/ui/Button';
import { useI18n } from '@/i18n/client';
import { EventPhotoCard, PlacePhotoCard } from './Spotlight';

type Pick = { id: string } & ({ kind: 'event'; item: EventData } | { kind: 'venue'; item: VenueSummary } | { kind: 'hangout'; item: HangoutData });

/** Every event and place in the feed once, shuffled, with the ones that have a real photo first. */
export function surpriseDeck(feed: HomeFeed, random: () => number = Math.random): Pick[] {
  const picks = new Map<string, Pick>();
  for (const section of feed.sections) {
    if (section.kind === 'events') for (const item of section.items) picks.set(item.id, { id: item.id, kind: 'event', item });
    else if (section.kind === 'venues') for (const item of section.items) picks.set(item.id, { id: item.id, kind: 'venue', item });
    else if (section.kind === 'hangouts') for (const item of section.items) picks.set(item.id, { id: item.id, kind: 'hangout', item });
  }
  const deck = [...picks.values()];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck.sort((a, b) => Number(hasRealPhoto(b.item.cover)) - Number(hasRealPhoto(a.item.cover)));
}

function Suggestion({ pick }: { pick: Pick }) {
  if (hasRealPhoto(pick.item.cover)) {
    return (
      <div className="aspect-[4/5]">
        {pick.kind === 'event' ? <EventPhotoCard event={pick.item} sizes="352px" large /> : <PlacePhotoCard place={pick.item} sizes="352px" large />}
      </div>
    );
  }
  return pick.kind === 'event' ? <EventCard event={pick.item} /> : pick.kind === 'hangout' ? <HangoutCard hangout={pick.item} /> : <VenueCard venue={pick.item} />;
}

/** One random idea from today's feed at a time, for people who can't decide. No extra requests. */
export function SurpriseMe({ feed, className }: { feed: HomeFeed; className: string }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [deck, setDeck] = useState<Pick[]>([]);
  const [index, setIndex] = useState(0);
  const pick = deck[index];

  const open = () => {
    const next = surpriseDeck(feed);
    if (next.length === 0) return;
    setDeck(next);
    setIndex(0);
    dialog.current?.showModal();
  };

  return (
    <>
      <button type="button" onClick={open} aria-haspopup="dialog" className={className}>
        <Shuffle size={16} aria-hidden="true" />
        {t('home.surprise')}
      </button>
      <dialog
        ref={dialog}
        aria-label={t('home.surpriseTitle')}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
        onClose={() => setDeck([])}
        className="m-auto max-h-[90dvh] w-[min(22rem,calc(100vw-2rem))] rounded-card bg-bg p-3 text-fg shadow-raised backdrop:bg-scrim"
      >
        <div className="mb-2 flex items-center justify-between gap-2 ps-1">
          <h2 className="text-subsection">{t('home.surpriseTitle')}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={t('common.close')} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-sunken">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {pick ? (
          <div key={pick.id} className="reveal">
            <Suggestion pick={pick} />
          </div>
        ) : null}
        {deck.length > 1 ? (
          <Button variant="secondary" className="mt-3 w-full" onClick={() => setIndex((i) => (i + 1) % deck.length)}>
            {t('home.surpriseAnother')}
          </Button>
        ) : null}
      </dialog>
    </>
  );
}
