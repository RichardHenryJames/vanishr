import type { EventCard, HomeBlock, HomeLayout, HomeSection } from '@irl/shared';
import { homeRows, surpriseDeck } from './rows';

const layout = (over: Partial<HomeLayout>): HomeLayout => ({ spotlight: [], categories: [], soon: [], blocks: [], ...over });
const events = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `e${i}` }) as EventCard);

describe('home rows', () => {
  it('puts ads after the first and sixth blocks, never first or right after the spotlight', () => {
    const blocks = Array.from({ length: 7 }, (_, i) => ({ type: 'rows', id: `b${i}`, title: '', seeAll: null, places: [] }) as HomeBlock);
    const rows = homeRows(layout({ spotlight: [{ key: 'e0', kind: 'event', event: events(1)[0]! }], blocks }));
    expect(rows.map((r) => r.type)).toEqual(['spotlight', 'soon', 'block', 'ad', 'block', 'block', 'block', 'block', 'block', 'ad', 'block']);
  });

  it('offers to start a plan while "Coming up" is short', () => {
    const soon = (n: number) => homeRows(layout({ soon: events(n), categories: [] })).find((r) => r.type === 'soon');
    expect(soon(3)).toMatchObject({ startPlan: true });
    expect(soon(4)).toMatchObject({ startPlan: false });
  });

  it('says so when there is nothing to show, but keeps the categories', () => {
    const categories = [{ id: 'music', name: 'Music', color: '#8D75FF', icon: 'music' }];
    expect(homeRows(layout({ categories })).map((r) => r.type)).toEqual(['empty', 'categories']);
  });
});

describe('surprise deck', () => {
  it('takes every event and place once, the ones with a real photo first', () => {
    const photo = { representative: false };
    const sections = [
      { kind: 'events', items: [{ id: 'e1', cover: null }, { id: 'e2', cover: photo }] },
      { kind: 'hangouts', items: [{ id: 'v1', cover: { representative: true } }] },
      { kind: 'venues', items: [{ id: 'v1', cover: null }, { id: 'v2', cover: photo }] },
      { kind: 'plans', items: [{ id: 'p1' }] },
    ] as unknown as HomeSection[];
    const ids = surpriseDeck(sections, () => 0).map((p) => p.id);
    expect(ids.slice(0, 2).sort()).toEqual(['e2', 'v2']);
    expect(ids.slice(2).sort()).toEqual(['e1', 'v1']);
  });
});
