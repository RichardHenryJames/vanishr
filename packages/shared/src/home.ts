// How the home feed is laid out, shared by the web and mobile apps.
import type { CategoryChip, EventCard, HangoutCard, HomeSection, ImageRef, VenueSummary } from './types';

export type PlaceItem = HangoutCard | VenueSummary;

/** A card in the photo spotlight at the top. */
export type Spot = { key: string; kind: 'event'; event: EventCard } | { key: string; kind: 'place'; place: PlaceItem };

export interface ListTab {
  id: string;
  title: string;
  seeAll: string | null;
  places: PlaceItem[];
}

type OtherSection = Extract<HomeSection, { kind: 'going' | 'plans' | 'communities' | 'collections' }>;

export type HomeBlock =
  | { type: 'ideas'; id: string; title: string; seeAll: string | null; events: EventCard[] }
  | { type: 'photos'; id: string; title: string; seeAll: string | null; places: PlaceItem[] }
  | { type: 'tabs'; id: 'tabs'; tabs: ListTab[] }
  | { type: 'rows'; id: string; title: string; seeAll: string | null; places: PlaceItem[] }
  | { type: 'section'; id: string; section: OtherSection };

export interface HomeLayout {
  spotlight: Spot[];
  categories: CategoryChip[];
  /** Dated events, soonest first. */
  soon: EventCard[];
  blocks: HomeBlock[];
}

/** A photo of this very place or event. Stand-ins ("representative") do not count, so they never get a big card. */
export const hasRealPhoto = (image: ImageRef | null | undefined): boolean => !!image && !image.representative;

/** The same items starting elsewhere, so a popular list does not open the same way on every visit (`visit` is 0-15). */
export function rotated<T>(items: T[], visit: number): T[] {
  const at = items.length < 2 ? 0 : (visit * 7) % items.length;
  return at ? [...items.slice(at), ...items.slice(0, at)] : items;
}

const SPOTLIGHT = 5;
const SOON = 4;
const TAB_ROWS = 4;

/** Different names first, so a chain with several branches does not fill the list. */
function varied(places: PlaceItem[]): PlaceItem[] {
  const seen = new Set<string>();
  const first: PlaceItem[] = [];
  const repeats: PlaceItem[] = [];
  for (const p of places) {
    if (seen.has(p.name)) repeats.push(p);
    else first.push(p);
    seen.add(p.name);
  }
  return [...first, ...repeats];
}

/** The server's sections, laid out for reading: each thing once, photos where they are real, short lists where they are not. */
export function composeHome(sections: HomeSection[]): HomeLayout {
  const used = new Set<string>();
  const venueKey = (e: EventCard) => (e.venue ? `v:${e.venue.id}` : null);
  // A curated suggestion is the place itself, so it also claims the venue; a dated event at a mall does not hide the mall.
  const isFree = (e: EventCard) => !used.has(`e:${e.id}`) && !(!e.startsAt && venueKey(e) !== null && used.has(venueKey(e)!));
  const claim = (e: EventCard) => {
    used.add(`e:${e.id}`);
    const venue = venueKey(e);
    if (!e.startsAt && venue) used.add(venue);
  };

  const events = [...new Map(sections.flatMap((s) => (s.kind === 'events' ? s.items : [])).map((e) => [e.id, e])).values()];
  const hero = new Set(sections.flatMap((s) => (s.kind === 'events' && s.layout === 'hero' ? s.items.map((e) => e.id) : [])));
  const rank = (e: EventCard) => (hero.has(e.id) ? 0 : e.startsAt ? 2 : 1);

  const spotlight: Spot[] = [];
  for (const event of [...events].sort((a, b) => rank(a) - rank(b))) {
    if (spotlight.length >= SPOTLIGHT) break;
    if (!hasRealPhoto(event.cover) || !isFree(event)) continue;
    claim(event);
    spotlight.push({ key: event.id, kind: 'event', event });
  }
  for (const section of sections) {
    if (section.kind !== 'hangouts' && section.kind !== 'venues') continue;
    for (const place of section.items) {
      if (spotlight.length >= SPOTLIGHT) break;
      if (!hasRealPhoto(place.cover) || used.has(`v:${place.id}`)) continue;
      used.add(`v:${place.id}`);
      spotlight.push({ key: place.id, kind: 'place', place });
    }
  }

  const soon = events
    .filter((e) => e.startsAt && isFree(e))
    .sort((a, b) => a.startsAt!.localeCompare(b.startsAt!))
    .slice(0, SOON);
  soon.forEach(claim);

  const categories: CategoryChip[] = [];
  const blocks: HomeBlock[] = [];
  const tabs: ListTab[] = [];
  let tabsAt = -1;

  for (const section of sections) {
    switch (section.kind) {
      case 'categories':
        categories.push(...section.items);
        break;
      case 'events': {
        if (section.layout === 'hero') break;
        const rest = section.items.filter((e) => hasRealPhoto(e.cover) && isFree(e));
        if (rest.length < 2) break;
        rest.forEach(claim);
        blocks.push({ type: 'ideas', id: section.id, title: section.title, seeAll: section.seeAll, events: rest });
        break;
      }
      case 'hangouts':
      case 'venues': {
        const free = (section.items as PlaceItem[]).filter((p) => !used.has(`v:${p.id}`));
        const real = free.filter((p) => hasRealPhoto(p.cover));
        const block = { id: section.id, title: section.title, seeAll: section.seeAll };
        if (real.length >= 3) {
          real.forEach((p) => used.add(`v:${p.id}`));
          blocks.push({ type: 'photos', ...block, places: varied(real) });
        } else if (free.length >= 3) {
          const places = varied([...real, ...free.filter((p) => !hasRealPhoto(p.cover))]).slice(0, TAB_ROWS);
          places.forEach((p) => used.add(`v:${p.id}`));
          if (tabsAt < 0) tabsAt = blocks.length;
          tabs.push({ ...block, places });
        } else if (free.length > 0) {
          free.forEach((p) => used.add(`v:${p.id}`));
          blocks.push({ type: 'rows', ...block, places: free });
        }
        break;
      }
      default:
        if (section.items.length > 0) blocks.push({ type: 'section', id: section.id, section });
    }
  }
  if (tabs.length > 0) blocks.splice(tabsAt, 0, { type: 'tabs', id: 'tabs', tabs });

  return { spotlight, categories, soon, blocks };
}

export type Moment = 'morning' | 'afternoon' | 'evening' | 'tonight' | 'weekend';

/** What "now" means in the city, for the home heading. Friday evening to Sunday reads as the weekend. */
export function momentOf(timezone: string, now: Date = new Date()): Moment {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  if (weekday === 'Sat' || weekday === 'Sun' || (weekday === 'Fri' && hour >= 17)) return 'weekend';
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'tonight';
}
