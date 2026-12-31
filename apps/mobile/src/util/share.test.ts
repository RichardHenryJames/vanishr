import type { PlanOption } from '@irl/shared';
import { eventShareFacts, planShareFacts, publicUrl, shareMessage } from './share';

jest.mock('@/linking/webBase', () => ({ webBase: () => '' }));

const event = { startsAt: '2027-01-02T14:00:00Z', timezone: 'Asia/Dubai', confidence: 'confirmed' as const, venue: { id: 'v', slug: 'blue-room', name: 'Blue Room' }, locationName: null };

describe('sharing', () => {
  it('always links to an https page, even in a build that knows no web address', () => {
    expect(publicUrl('/p/abc')).toMatch(/^https:\/\/[a-z0-9.-]+\/p\/abc$/);
  });

  it('writes an event as title, time in its city, place, then the link', () => {
    const message = shareMessage('Jazz night', 'https://web.test/e', eventShareFacts(event, 'en', 'Dubai'));
    expect(message.split('\n')).toEqual(['Jazz night', expect.stringMatching(/^🗓️ Sat, 2 Jan · 6:00\s*pm$/i), '📍 Blue Room, Dubai', 'https://web.test/e']);
  });

  it('gives an undated idea no date line', () => {
    const facts = eventShareFacts({ ...event, startsAt: null, confidence: 'suggestion', venue: null }, 'en', 'Dubai');
    expect(shareMessage('Creek walk', 'https://web.test/e', facts)).toBe('Creek walk\n📍 Dubai\nhttps://web.test/e');
  });

  it("takes a plan's venue from the chosen option", () => {
    const option = (id: string, name: string) => ({ id, event: null, venue: { name } }) as unknown as PlanOption;
    const plan = { startsAt: null, timeZone: 'Asia/Dubai', timeLabel: 'Saturday evening', chosenOptionId: 'b', options: [option('a', 'Roof'), option('b', 'Blue Room')] };
    expect(planShareFacts(plan, 'en', 'Dubai')).toEqual({ when: 'Saturday evening', place: 'Blue Room, Dubai' });
  });
});
