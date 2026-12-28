import type { Lang } from '@irl/shared';
import { en, type Catalog } from './en';
import { hi } from './hi';

export const catalogs: Record<Lang, Catalog> = { en, hi };

type Join<K extends string, P extends string> = `${K}.${P}`;
type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : Join<K, Paths<T[K]>>;
}[keyof T & string];

export type TKey = Paths<Catalog>;
type PluralKey<K extends string> = K extends `${infer B}_one` ? B : never;
export type TPluralKey = PluralKey<TKey>;

export type Params = Record<string, string | number>;

/** Flat key list of a catalogue, used by the parity test. */
export function flattenKeys(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => flattenKeys(v, prefix ? `${prefix}.${k}` : k));
}

function lookup(catalog: Catalog, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

export function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

export function translate(lang: Lang, key: TKey, params?: Params): string {
  return interpolate(lookup(catalogs[lang], key) ?? lookup(catalogs.en, key) ?? key, params);
}

/** CLDR plural category for the two languages we ship: English is one for 1; Hindi is one for 0 and 1. */
export function pluralCategory(lang: Lang, count: number): 'one' | 'other' {
  if (lang === 'hi') return count === 0 || count === 1 ? 'one' : 'other';
  return count === 1 ? 'one' : 'other';
}

export function translatePlural(lang: Lang, base: TPluralKey, count: number, params?: Params): string {
  const key = `${base}_${pluralCategory(lang, count)}` as TKey;
  return translate(lang, key, { count, ...params });
}

/** Locale tag for Intl formatting. */
export const localeTag = (lang: Lang) => (lang === 'hi' ? 'hi-IN' : 'en-IN');
