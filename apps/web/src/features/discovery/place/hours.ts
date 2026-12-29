import type { Lang } from '@irl/shared';

/** OpenStreetMap day abbreviations, Monday first. */
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const LOCALES: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };

export interface HoursWords {
  open247: string;
  closed: string;
  holidays: string;
}

export interface HoursRow {
  days: string | null;
  time: string;
}

export interface FormattedHours {
  rows: HoursRow[];
  /** True when the data came from OpenStreetMap, which the page must say. */
  fromOsm: boolean;
}

// 2024-01-01 was a Monday.
const weekday = (index: number, locale: Lang, style: 'short' | 'long') =>
  new Intl.DateTimeFormat(LOCALES[locale], { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + index, 12)));

function clock(value: string, locale: Lang): string {
  const [h = 0, m = 0] = value.split(':').map(Number);
  return new Intl.DateTimeFormat(LOCALES[locale], { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1, h % 24, m)));
}

const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)';
const DAY_SPEC = new RegExp(`^(${DAY}(?:\\s*-\\s*${DAY})?(?:\\s*,\\s*${DAY}(?:\\s*-\\s*${DAY})?)*)\\s+(.+)$`);
const TIME = /^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\+?$/;

function days(spec: string, locale: Lang, words: HoursWords): string {
  return spec
    .split(',')
    .map((part) => {
      const [from = '', to] = part.split('-').map((d) => d.trim());
      const name = (d: string) => (d === 'PH' ? words.holidays : weekday(DAYS.indexOf(d as (typeof DAYS)[number]), locale, 'short'));
      return to ? `${name(from)} – ${name(to)}` : name(from);
    })
    .join(', ');
}

function times(spec: string, locale: Lang, words: HoursWords): string | null {
  const value = spec.trim();
  if (value === 'off' || value === 'closed') return words.closed;
  if (value === '24/7' || value === '00:00-24:00') return words.open247;
  const parts = value.split(',').map((p) => p.trim());
  if (!parts.every((p) => TIME.test(p))) return null;
  return parts
    .map((p) => {
      const [from = '', to = ''] = p.replace('+', '').split('-').map((t) => t.trim());
      return `${clock(from, locale)} – ${clock(to, locale)}${p.endsWith('+') ? '+' : ''}`;
    })
    .join(', ');
}

/**
 * The common subset of the OSM `opening_hours` syntax. Anything it does not understand is shown exactly as written, never guessed.
 */
export function parseOsmHours(raw: string, locale: Lang, words: HoursWords): HoursRow[] {
  const text = raw.trim();
  if (text === '24/7') return [{ days: null, time: words.open247 }];
  const rules = text
    .split(';')
    .map((r) => r.trim())
    .filter(Boolean);
  const rows: HoursRow[] = [];
  for (const rule of rules) {
    const match = DAY_SPEC.exec(rule);
    const time = times(match ? match[2]! : rule, locale, words);
    if (time === null) return [{ days: null, time: text }];
    rows.push({ days: match ? days(match[1]!, locale, words) : null, time });
  }
  return rows.length ? rows : [{ days: null, time: text }];
}

/** `VenueDetail.openingHours` is either weekday keys, or `{ raw, source }` for imported places. */
export function formatOpeningHours(hours: Record<string, string> | null, locale: Lang, words: HoursWords): FormattedHours | null {
  if (!hours) return null;
  if (hours.raw) return { rows: parseOsmHours(hours.raw, locale, words), fromOsm: Boolean(hours.source) };
  const rows = Object.entries(hours)
    .filter(([key]) => key !== 'source')
    .map(([key, value]) => {
      const index = WEEKDAYS.indexOf(key.toLowerCase().trim());
      return { days: index >= 0 ? weekday(index, locale, 'long') : key, time: value };
    });
  return rows.length ? { rows, fromOsm: Boolean(hours.source) } : null;
}
