import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildIcs, foldLine, type CalendarEvent } from './event/ics';
import { filtersHref, parseFilters, patchFilters, toEventQuery, zonedStartOfDay } from './filters';
import { seeAllHref } from './home/links';
import { parseMarkdown, plainText, resolveLink } from './legal/markdown';
import { bboxParam, clusterPoints } from './map/cluster';
import { parseOsmHours } from './place/hours';
import { pushRecent } from './search/recent';
import { suggestionHref } from './search/suggest';

describe('discovery filters', () => {
  it('drops unknown values and orders the URL', () => {
    const filters = parseFilters({ when: 'someday', price: '42', sort: 'date', category: 'nope', q: ' jazz ' }, ['music']);
    expect(filters).toEqual({ q: 'jazz', sort: 'date' });
    expect(filtersHref('/explore', { sort: 'date', category: 'music', q: 'a b' })).toBe('/explore?q=a+b&category=music&sort=date');
  });

  it('keeps a date range and a quick date mutually exclusive, and swaps reversed ranges', () => {
    expect(parseFilters({ from: '2026-03-10', to: '2026-03-01', when: 'today' })).toEqual({ from: '2026-03-01', to: '2026-03-10' });
    expect(patchFilters({ when: 'today' }, { from: '2026-03-01' })).toEqual({ from: '2026-03-01' });
    expect(patchFilters({ from: '2026-03-01', to: '2026-03-02' }, { when: 'week' })).toEqual({ when: 'week' });
  });

  it('turns local dates into the city day boundaries and needs a position for distance', () => {
    expect(zonedStartOfDay('2026-03-01', 'Asia/Kolkata')).toBe('2026-02-28T18:30:00.000Z');
    const query = toEventQuery({ from: '2026-03-01', to: '2026-03-01', km: '5', sort: 'distance', price: 'free' }, { city: 'blr', timezone: 'Asia/Kolkata' });
    expect(query).toEqual({ city: 'blr', limit: undefined, from: '2026-02-28T18:30:00.000Z', to: '2026-03-01T18:30:00.000Z', free: true });
  });
});

describe('calendar files', () => {
  const event = {
    id: 'e1', title: 'Jazz, poetry; and more', description: null, startsAt: null, endsAt: null, timezone: 'Asia/Kolkata',
    address: 'MG Road', locationName: 'Hall', venue: null, location: null, status: 'published',
  } as unknown as CalendarEvent;

  it('has no file without a start time', () => {
    expect(buildIcs(event, 'https://x.test/e')).toBeNull();
  });

  it('escapes text, assumes two hours and folds long lines without splitting characters', () => {
    const ics = buildIcs({ ...event, startsAt: '2026-03-01T12:00:00Z' }, 'https://x.test/e', new Date('2026-01-01T00:00:00Z'))!;
    expect(ics).toContain('SUMMARY:Jazz\\, poetry\\; and more');
    expect(ics).toContain('DTEND:20260301T140000Z');
    const folded = foldLine(`DESCRIPTION:${'आ'.repeat(60)}`);
    expect(folded.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(`DESCRIPTION:${'आ'.repeat(60)}`);
  });
});

describe('OSM opening hours', () => {
  const words = { open247: 'Open 24 hours', closed: 'Closed', holidays: 'Holidays' };

  it('reads day ranges and keeps anything it cannot read exactly as written', () => {
    expect(parseOsmHours('Mo-Fr 09:00-18:00; Su off', 'en', words)).toEqual([
      { days: 'Mon – Fri', time: '9:00 am – 6:00 pm' },
      { days: 'Sun', time: 'Closed' },
    ]);
    expect(parseOsmHours('sunrise-sunset', 'en', words)).toEqual([{ days: null, time: 'sunrise-sunset' }]);
  });
});

describe('map clustering', () => {
  const points = [{ id: 'a', lat: 12.97, lng: 77.59 }, { id: 'b', lat: 12.975, lng: 77.6 }];

  it('groups nearby pins when zoomed out and separates them when zoomed in', () => {
    expect(clusterPoints(points, 8).map((c) => c.items.length)).toEqual([2]);
    expect(clusterPoints(points, 16).map((c) => c.key)).toEqual(['a', 'b']);
    expect(bboxParam({ west: -200, south: -95, east: 77, north: 13 })).toBe('-180.00000,-90.00000,77.00000,13.00000');
  });
});

describe('links from the API', () => {
  it('maps see-all and suggestion paths to pages that exist', () => {
    expect(seeAllHref('/hangouts?city=blr&type=cafe,park')).toBe('/blr/places?type=cafe,park');
    expect(seeAllHref('/blr/venues')).toBe('/blr/places');
    expect(seeAllHref('//evil.example')).toBeNull();
    expect(seeAllHref('/nowhere')).toBeNull();
    expect(suggestionHref({ path: '/blr/events?category=music', label: 'Music' })).toBe('/blr/events?category=music');
    expect(suggestionHref({ path: '/organizers/x', label: 'A & B' })).toBe('/search?q=A%20%26%20B');
  });

  it('keeps recent searches unique and short', () => {
    expect(pushRecent(['Jazz', 'art'], ' jazz ')).toEqual(['jazz', 'art']);
    expect(pushRecent(['art'], 'a')).toEqual(['art']);
  });
});

describe('legal documents', () => {
  const root = path.resolve(__dirname, '../../content/legal');
  const pages = ['privacy', 'terms', 'community-guidelines', 'child-safety', 'delete-account', 'support'];
  const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

  it('are in step with docs/irl/legal and cover the same sections in Hindi', () => {
    for (const page of pages) {
      const en = read(path.join(root, `${page}.md`));
      expect(en, `${page}: run npm run legal:sync`).toBe(read(path.resolve(__dirname, '../../../../../docs/irl/legal', `${page}.md`)));
      const count = (source: string) => parseMarkdown(source).filter((b) => b.type === 'heading').length;
      expect(count(read(path.join(root, 'hi', `${page}.md`))), page).toBe(count(en));
    }
  });

  it('only links to real pages, https and mail', () => {
    expect(resolveLink('privacy.md')).toBe('/privacy');
    expect(resolveLink('internal-notes.md')).toBeNull();
    expect(resolveLink('javascript:alert(1)')).toBeNull();
    const [table] = parseMarkdown('| A | B |\n|---|---|\n| [x](javascript:alert) | **help@irl.example** |');
    expect(table?.type === 'table' && table.rows[0]!.map(plainText)).toEqual(['x', 'help@irl.example']);
  });
});
