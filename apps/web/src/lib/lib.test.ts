// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveLocale } from '@/i18n/config';
import { en } from '@/i18n/messages/en';
import { hi } from '@/i18n/messages/hi';
import { createTranslator } from '@/i18n/translate';
import { appleAppSiteAssociation, assetLinks } from './app-links';
import { buildDays, dayInSentence, dayPhrase, todayKey } from './dates';
import { FALLBACK_META, orderCities, pickCity } from './meta';
import { nearestCity } from './nearest-city';
import { parseSitemapName, sitemapIndexXml, urlsetXml } from './sitemap';

function flatten(node: object, prefix = ''): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [[`${prefix}${key}`, value] as [string, string]] : flatten(value as object, `${prefix}${key}.`)));
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  it('has the same keys and placeholders in English and Hindi, none empty', () => {
    const english = new Map(flatten(en));
    const hindi = new Map(flatten(hi));
    expect([...hindi.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, value] of english) {
      expect(hindi.get(key)?.trim(), key).toBeTruthy();
      // A singular form may spell the number out ("one person"), so only compare the other placeholders there.
      const drop = (list: (string | undefined)[]) => (key.endsWith('_one') ? list.filter((p) => p !== 'count') : list);
      expect(drop(placeholders(hindi.get(key)!)), key).toEqual(drop(placeholders(value)));
    }
  });

  it('picks plural forms and falls back to the key', () => {
    const { tn, t } = createTranslator(en, 'en');
    expect(tn('cards.going', 1)).not.toBe(tn('cards.going', 2));
    expect(t('nope.missing' as never)).toBe('nope.missing');
  });

  it('prefers the cookie over Accept-Language', () => {
    expect(resolveLocale('hi', 'en-GB')).toBe('hi');
    expect(resolveLocale(undefined, 'hi-IN,hi;q=0.9,en;q=0.8')).toBe('hi');
    expect(resolveLocale('xx', 'fr')).toBe('en');
  });
});

describe('city context', () => {
  const cities = [
    { ...FALLBACK_META.cities[0]!, slug: 'soon', status: 'coming_soon' as const },
    FALLBACK_META.cities[0]!,
    { ...FALLBACK_META.cities[1]!, status: 'hidden' as const },
    FALLBACK_META.cities[2]!,
  ];

  it('uses a live city only and never shows hidden ones', () => {
    expect(pickCity({ cities }, 'del').slug).toBe('del');
    expect(pickCity({ cities }, 'soon').slug).toBe('blr');
    expect(pickCity({ cities }, null).slug).toBe('blr');
    expect(orderCities(cities).map((c) => c.slug)).toEqual(['blr', 'del', 'soon']);
  });

  it('finds the city you are in, and none when you are far from all of them', () => {
    expect(nearestCity(FALLBACK_META.cities, { lat: 12.93, lng: 77.62 })?.slug).toBe('blr');
    expect(nearestCity(FALLBACK_META.cities, { lat: 51.5, lng: -0.12 })).toBeNull();
    expect(nearestCity(cities, { lat: FALLBACK_META.cities[1]!.center.lat, lng: FALLBACK_META.cities[1]!.center.lng })).toBeNull();
  });

  it('lists the eight metros when the API is down', () => {
    expect(FALLBACK_META.cities).toHaveLength(8);
  });
});

describe('dates are local to the venue city', () => {
  // 20:00 UTC on 31 Dec is already 1 January in India.
  const now = new Date('2026-12-31T20:00:00Z');

  it('builds days across a year boundary', () => {
    expect(todayKey('Asia/Kolkata', now)).toBe('2027-01-01');
    expect(todayKey('America/New_York', now)).toBe('2026-12-31');
    expect(buildDays('Asia/Kolkata', 3, now)).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
  });

  it('says today and tomorrow', () => {
    const words = { today: 'Today', tomorrow: 'Tomorrow' };
    expect(dayPhrase('2027-01-01', 'Asia/Kolkata', 'en', words, now)).toBe('Today');
    expect(dayPhrase('2027-01-02', 'Asia/Kolkata', 'en', words, now)).toBe('Tomorrow');
    expect(dayPhrase('2027-01-09', 'Asia/Kolkata', 'en', words, now)).toContain('Saturday');
  });

  it('adds "on" only before a calendar date inside a sentence', () => {
    const words = { today: 'today', tomorrow: 'tomorrow', onDay: (date: string) => `on ${date}` };
    expect(dayInSentence('2027-01-01', 'Asia/Kolkata', 'en', words, now).on).toBe('today');
    expect(dayInSentence('2027-01-09', 'Asia/Kolkata', 'en', words, now).on).toMatch(/^on Saturday/);
  });
});

describe('app link files', () => {
  const cert = Array.from({ length: 32 }, () => 'ab').join(':');

  it('are absent rather than fake when not configured', () => {
    expect(assetLinks('app.x', null)).toBeNull();
    expect(assetLinks('app.x', 'not-a-fingerprint')).toBeNull();
    expect(appleAppSiteAssociation(null, 'app.x')).toBeNull();
    expect(appleAppSiteAssociation('short', 'app.x')).toBeNull();
  });

  it('use the configured values', () => {
    expect(assetLinks('app.x', ` ${cert} ,junk`)![0]!.target.sha256_cert_fingerprints).toEqual([cert.toUpperCase()]);
    expect(appleAppSiteAssociation('ABCDE12345', 'app.x')!.applinks.details[0]!.appIDs).toEqual(['ABCDE12345.app.x']);
  });
});

describe('sitemaps', () => {
  it('only serves names for pages that exist', () => {
    expect(parseSitemapName('static.xml')).toEqual({ type: 'static' });
    expect(parseSitemapName('landing-1.xml')).toEqual({ type: 'landing' });
    expect(parseSitemapName('cities-1.xml')).toEqual({ type: 'cities', page: 1 });
    expect(parseSitemapName('events-2.xml')).toEqual({ type: 'events', page: 2 });
    for (const bad of ['landing-2.xml', 'events-0.xml', 'events-99.xml', 'users-1.xml', 'events-1']) expect(parseSitemapName(bad), bad).toBeNull();
  });

  it('escapes XML and drops URLs that leave the site', () => {
    const xml = urlsetXml('https://irl.example', [{ path: '/a?x=1&y=<', lastModified: '2026-01-02T00:00:00Z' }, { path: '//evil.example/x' }, { path: 'https://evil.example' }]);
    expect(xml).toContain('<loc>https://irl.example/a?x=1&amp;y=%3C</loc>');
    expect(xml).toContain('<lastmod>2026-01-02T00:00:00.000Z</lastmod>');
    expect(xml).not.toContain('evil');
    expect(sitemapIndexXml('https://irl.example', ['static'])).toContain('https://irl.example/sitemaps/static.xml');
  });
});
