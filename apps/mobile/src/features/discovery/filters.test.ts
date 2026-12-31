import { exploreView, initialSegment, NO_FILTERS } from './filters';

describe('Explore on opening', () => {
  it('shows places first, unless the link asks for events or something dated or priced', () => {
    expect(initialSegment({})).toBe('places');
    expect(initialSegment({ segment: 'events' })).toBe('events');
    expect(initialSegment({ when: 'today' })).toBe('events');
    expect(initialSegment({ free: '1' })).toBe('events');
    expect(initialSegment({ segment: 'places', when: 'today' })).toBe('places');
  });
});

describe('Explore with nothing scheduled', () => {
  it('lists places instead, until the person asks for events', () => {
    expect(exploreView('events', NO_FILTERS, 0, false).view).toBe('places');
    expect(exploreView('events', { ...NO_FILTERS, category: 'music' }, 0, false).view).toBe('places');
    expect(exploreView('events', NO_FILTERS, 0, true).view).toBe('events');
  });

  it('stays on events while loading, when there are some, or when a filter explains the empty list', () => {
    expect(exploreView('events', NO_FILTERS, undefined, false).view).toBe('events');
    expect(exploreView('events', NO_FILTERS, 3, false).view).toBe('events');
    expect(exploreView('events', { ...NO_FILTERS, when: 'today' }, 0, false).view).toBe('events');
  });
});
