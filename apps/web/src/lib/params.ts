export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The first value of a query parameter, trimmed and bounded, or undefined. */
export function param(value: string | string[] | undefined, max = 120): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim().slice(0, max);
  return trimmed ? trimmed : undefined;
}

export function oneOf<const T extends readonly string[]>(value: string | undefined, allowed: T): T[number] | undefined {
  return value !== undefined && (allowed as readonly string[]).includes(value) ? (value as T[number]) : undefined;
}

export const isUuid = (value: string | undefined): value is string => !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const isDateKey = (value: string | undefined): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
