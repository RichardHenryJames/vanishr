import type { Dictionary } from './en';

export type { Dictionary };

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

type PluralSuffix = 'one' | 'other';
type Leaf = Leaves<Dictionary>;

/** Dotted path of a string that is not a plural form, e.g. `nav.home`. */
export type MessageKey = Exclude<Leaf, `${string}_${PluralSuffix}`>;
/** Base of a plural pair, e.g. `cards.going` for `cards.going_one` and `cards.going_other`. */
export type PluralKey = Leaf extends infer K ? (K extends `${infer B}_other` ? B : never) : never;
