import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeHome, momentOf, offered, rotated, type EventCard, type HangoutCard, type HomeSection, type ImageRef } from '../src/index';

const photo = (representative = false) => ({ representative }) as ImageRef;
const event = (id: string, cover: ImageRef | null, extra: Partial<EventCard> = {}) => ({ id, cover, startsAt: null, venue: null, ...extra }) as EventCard;
const place = (id: string, cover: ImageRef | null) => ({ id, name: id, cover }) as HangoutCard;
const events = (id: string, items: EventCard[], layout: 'hero' | 'carousel' = 'carousel'): HomeSection => ({ id, kind: 'events', layout, title: id, subtitle: null, seeAll: null, items });
const places = (id: string, items: HangoutCard[]): HomeSection => ({ id, kind: 'hangouts', layout: 'carousel', title: id, subtitle: null, seeAll: null, items });

test('each thing appears once and stand-ins never reach the spotlight', () => {
  const jam = event('jam', photo(true), { startsAt: '2027-01-02T13:30:00Z', venue: { id: 'mall', slug: 'mall', name: 'Mall' } });
  const idea = event('idea', photo(), { venue: { id: 'park', slug: 'park', name: 'Park' } });
  const home = composeHome([
    events('featured', [jam], 'hero'),
    events('ideas', [idea]),
    events('this-weekend', [jam]),
    events('trending', [jam]),
    places('parks', [place('park', photo()), place('lake', photo()), place('garden', photo()), place('fort', photo()), place('standin', photo(true))]),
  ]);
  assert.deepEqual(home.spotlight.map((s) => s.key), ['idea', 'lake', 'garden', 'fort']);
  assert.deepEqual(home.soon.map((e) => e.id), ['jam']);
  // "park" is already on screen as the idea, so only the stand-in is left and it becomes a plain row.
  assert.deepEqual(home.blocks.map((b) => [b.type, b.type === 'rows' ? b.places.map((p) => p.id) : []]), [['rows', ['standin']]]);
});

test('sections with real photos become photo rails and the rest become tabs', () => {
  const real = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => place(id, photo()));
  const cafes = ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => place(id, photo(true)));
  const home = composeHome([places('popular', real), places('cafes', cafes), places('bars', cafes.map((p) => place(`bar-${p.id}`, null)))]);
  assert.equal(home.spotlight.length, 5);
  assert.deepEqual(home.blocks.map((b) => [b.type, b.id]), [['photos', 'popular'], ['tabs', 'tabs']]);
  const tabs = home.blocks[1];
  assert.deepEqual(tabs?.type === 'tabs' ? tabs.tabs.map((t) => [t.id, t.places.length]) : [], [['cafes', 4], ['bars', 4]]);
});

test('a city offers only what it has, keeping the selection', () => {
  const items = [{ id: 'comedy' }, { id: 'food-cafes' }, { id: 'nightlife' }];
  assert.deepEqual(offered(items, ['food-cafes'], ['nightlife']).map((i) => i.id), ['food-cafes', 'nightlife']);
  assert.equal(offered(items, undefined).length, 3, 'unknown content hides nothing');
});

test('each visit starts a popular list at a different place', () => {
  const list = Array.from({ length: 24 }, (_, i) => i);
  assert.equal(new Set(Array.from({ length: 16 }, (_, visit) => rotated(list, visit)[0])).size, 16);
  assert.deepEqual(rotated(list, 3).sort((a, b) => a - b), list, 'nothing is lost');
  assert.deepEqual(rotated(['only'], 5), ['only']);
});

test('the heading follows the time of day in the city', () => {
  const at = (iso: string) => momentOf('Asia/Kolkata', new Date(iso));
  assert.equal(at('2026-12-31T03:00:00Z'), 'morning'); // Thu 08:30
  assert.equal(at('2026-12-31T17:30:00Z'), 'tonight'); // Thu 23:00
  assert.equal(at('2027-01-01T12:00:00Z'), 'weekend'); // Fri 17:30
});
