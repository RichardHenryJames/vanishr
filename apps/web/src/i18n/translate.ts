import type { Lang } from '@irl/shared';
import type { Dictionary, MessageKey, PluralKey } from './messages';

export type Params = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: Params) => string;
export type TranslatePlural = (key: PluralKey, count: number, params?: Params) => string;

type Node = { [key: string]: string | Node };

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in (node as Node)) node = (node as Node)[part];
    else return undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** Builds `t` and `tn` for a dictionary. A missing key returns the key itself, which the completeness test prevents. */
export function createTranslator(dictionary: Partial<Dictionary> | Node, locale: Lang, fallback?: Partial<Dictionary> | Node) {
  const rules = new Intl.PluralRules(locale === 'hi' ? 'hi-IN' : 'en-IN');
  const t: Translate = (key, params) => interpolate(lookup(dictionary, key) ?? (fallback ? lookup(fallback, key) : undefined) ?? key, params);
  const tn: TranslatePlural = (key, count, params) => {
    const form = rules.select(count);
    const specific = lookup(dictionary, `${key}_${form}`) ?? (fallback ? lookup(fallback, `${key}_${form}`) : undefined);
    const text = specific ?? lookup(dictionary, `${key}_other`) ?? (fallback ? lookup(fallback, `${key}_other`) : undefined) ?? key;
    return interpolate(text, { count, ...params });
  };
  return { t, tn };
}

/** Keeps only the listed top-level namespaces; used to send a small dictionary to the browser. */
export function pickNamespaces<T extends object>(dictionary: T, namespaces: readonly string[]): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const ns of namespaces) if (ns in dictionary) out[ns] = (dictionary as Record<string, unknown>)[ns];
  return out as Partial<T>;
}
