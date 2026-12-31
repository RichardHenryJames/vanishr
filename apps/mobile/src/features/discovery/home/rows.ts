import { hasRealPhoto, type CategoryChip, type EventCard, type HomeBlock, type HomeLayout, type HomeSection, type PlaceItem, type Spot } from '@irl/shared';

export type HomeRow =
  | { key: string; type: 'spotlight'; spots: Spot[] }
  | { key: string; type: 'categories'; items: CategoryChip[] }
  | { key: string; type: 'soon'; events: EventCard[]; startPlan: boolean }
  | { key: string; type: 'block'; block: HomeBlock }
  | { key: string; type: 'ad' }
  | { key: string; type: 'empty' };

/**
 * The composed home feed as list rows. "Coming up" offers to start a plan while it is short. Ads follow the first and sixth
 * blocks, so never first and never right after the spotlight.
 */
export function homeRows({ spotlight, categories, soon, blocks }: HomeLayout): HomeRow[] {
  const empty = !spotlight.length && !soon.length && !blocks.length;
  const rows: HomeRow[] = [];
  if (empty) rows.push({ key: 'empty', type: 'empty' });
  if (spotlight.length) rows.push({ key: 'spotlight', type: 'spotlight', spots: spotlight });
  if (categories.length) rows.push({ key: 'categories', type: 'categories', items: categories });
  if (!empty) rows.push({ key: 'soon', type: 'soon', events: soon, startPlan: soon.length < 4 });
  blocks.forEach((block, i) => {
    rows.push({ key: `block-${block.id}`, type: 'block', block });
    if (i === 0 || i === 5) rows.push({ key: `ad-${i}`, type: 'ad' });
  });
  return rows;
}

export type SurprisePick = { id: string } & ({ kind: 'event'; event: EventCard } | { kind: 'place'; place: PlaceItem });

/** Every event and place in the feed once, shuffled, the ones with a real photo first. */
export function surpriseDeck(sections: HomeSection[], random: () => number = Math.random): SurprisePick[] {
  const picks = new Map<string, SurprisePick>();
  for (const s of sections) {
    if (s.kind === 'events') for (const event of s.items) picks.set(event.id, { id: event.id, kind: 'event', event });
    if (s.kind === 'hangouts' || s.kind === 'venues') {
      for (const place of s.items) if (!picks.has(place.id)) picks.set(place.id, { id: place.id, kind: 'place', place });
    }
  }
  const deck = [...picks.values()];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const photo = (p: SurprisePick) => Number(hasRealPhoto(p.kind === 'event' ? p.event.cover : p.place.cover));
  return deck.sort((a, b) => photo(b) - photo(a));
}
